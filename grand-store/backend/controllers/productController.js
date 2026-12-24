const mongoose = require('mongoose');
const Product = require('../models/Product');
const Vendor = require('../models/Vendor');
const EstateProfile = require('../models/EstateProfile');
const PlatformSettings = require('../models/PlatformSettings');
const { computeCaseSummary, DEFAULT_INTERNATIONAL_CASE_DISCOUNT_PCT } = require('../utils/casePricing');
const { normalizeProduct } = require('../utils/productNormalization');
const { slugify } = require('../utils/slugify');
const { generateTastingNotePdf } = require('../utils/tastingNotePdfGenerator');
const { inferSupplier, stripSupplierFields } = require('../utils/supplierHelper');

const INTERNAL_PRODUCT_ROLES = ['admin', 'super_admin', 'product_manager'];
const canManageInternalProducts = (user) => INTERNAL_PRODUCT_ROLES.includes(user?.role);

const parseJsonValue = (value, fallback) => {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const mergeIdentity = (derivedIdentity, identity) => {
  const supplied = parseJsonValue(identity, {});
  return Object.fromEntries(Object.entries({ ...derivedIdentity, ...supplied }).map(([key, value]) => [
    key,
    String(value || '').trim()
  ]));
};

const cleanImageList = (images) => [...new Set(images
  .map((value) => String(value || '').trim())
  .filter(Boolean))].slice(0, 5);

const resolveOfferFields = (body, regularPrice, existing = null) => {
  const rawOffer = body?.offer_price !== undefined ? body.offer_price : body?.offerPrice;
  const rawActive = body?.offer_active !== undefined ? body.offer_active : body?.offerActive;
  const regNum = Number(regularPrice || 0);

  if (rawOffer === undefined) {
    if (rawActive === undefined && existing) {
      return {
        offer_price: existing.offer_price ?? null,
        offer_active: Boolean(existing.offer_active),
      };
    }
    const existingOffer = Number(existing?.offer_price || 0);
    const activeBool = String(rawActive) === 'true' || rawActive === true;
    return {
      offer_price: existing?.offer_price ?? null,
      offer_active: Boolean(activeBool && existingOffer > 0 && (regNum <= 0 || existingOffer < regNum)),
    };
  }

  const trimmed = String(rawOffer ?? '').trim();
  const parsedOffer = trimmed === '' ? null : Number(trimmed);
  const validOffer =
    parsedOffer !== null &&
    Number.isFinite(parsedOffer) &&
    parsedOffer > 0 &&
    (regNum <= 0 || parsedOffer < regNum);

  if (!validOffer) {
    return { offer_price: null, offer_active: false };
  }
  const explicitDisabled = rawActive === false || String(rawActive) === 'false';
  return {
    offer_price: Number(parsedOffer.toFixed(2)),
    offer_active: !explicitDisabled,
  };
};

const getInternationalCaseDiscountPct = async () => {
  const doc = await PlatformSettings.findOne().select('internationalCaseDiscountPct').lean().catch(() => null);
  return doc && doc.internationalCaseDiscountPct !== undefined
    ? Number(doc.internationalCaseDiscountPct)
    : DEFAULT_INTERNATIONAL_CASE_DISCOUNT_PCT;
};

const attachStoreMeta = (product, vendor, estate = null, intlCaseDiscountPct = DEFAULT_INTERNATIONAL_CASE_DISCOUNT_PCT) => {
  if (!product) return product;
  // Never leak internal supplier tracking fields on public product payloads
  const safeProduct = stripSupplierFields(product);
  if (!safeProduct.vendorId) {
    const caseSummary = computeCaseSummary(safeProduct, 'local', intlCaseDiscountPct);
    return {
      ...safeProduct,
      storeId: 'admin',
      storeName: 'The Grand Store',
      vendorType: 'local',
      dispatchOrigin: 'South Africa',
      estateSlug: null,
      estateName: null,
      vendorUrl: '/store/admin',
      regularCasePrice: caseSummary.regularCasePrice,
      effectiveCasePrice: caseSummary.effectiveCasePrice,
      caseDiscountAmount: 0,
      caseDiscountPct: 0,
    };
  }
  if (!vendor && !estate) return safeProduct;
  const vendorType = vendor?.vendorType || (
    safeProduct.country && !['south africa', 'za', 'rsa'].includes(String(safeProduct.country).trim().toLowerCase())
      ? 'international'
      : 'local'
  );
  const dispatchOrigin = vendorType === 'international'
    ? (safeProduct.country || vendor?.shippingProfile?.pickupAddress?.country || 'International')
    : 'South Africa';
  const estateSlug = estate?.slug || null;
  const storeName = vendor?.businessInfo?.tradingName || vendor?.businessInfo?.legalName || estate?.estateName || 'Unknown Store';
  const caseSummary = computeCaseSummary(safeProduct, vendorType, intlCaseDiscountPct);
  return {
    ...safeProduct,
    storeId: vendor?.userId || safeProduct.vendorId,
    storeName,
    vendorType,
    dispatchOrigin,
    estateSlug,
    estateName: estate?.estateName || null,
    vendorUrl: estateSlug ? `/estate/${estateSlug}` : `/store/${vendor?.userId || safeProduct.vendorId}`,
    regularCasePrice: caseSummary.regularCasePrice,
    effectiveCasePrice: caseSummary.effectiveCasePrice,
    caseDiscountAmount: caseSummary.caseDiscountAmount,
    caseDiscountPct: caseSummary.caseDiscountPct,
  };
};

const getOrderedImages = ({ imageOrder, uploadedImages = [], existingImages = [], suppliedImages = [] }) => {
  const order = parseJsonValue(imageOrder, null);
  const allowedExistingImages = new Set(cleanImageList(existingImages));

  if (Array.isArray(order)) {
    const orderedImages = order.map((entry) => {
      if (entry?.kind === 'upload') {
        const uploadIndex = Number(entry.index);
        return Number.isInteger(uploadIndex) ? uploadedImages[uploadIndex] : '';
      }
      if (entry?.kind === 'existing') {
        const url = String(entry.url || '').trim();
        return allowedExistingImages.has(url) ? url : '';
      }
      return '';
    });
    return cleanImageList(orderedImages);
  }

  if (uploadedImages.length) return cleanImageList(uploadedImages);
  if (suppliedImages.length) return cleanImageList(suppliedImages);
  return cleanImageList(existingImages);
};

const { getCache, setCache, clearCache } = require('../utils/cache');

// @desc    Fetch all products
// @route   GET /api/products
// @access  Public
const getProducts = async (req, res) => {
  try {
    const cacheKey = `products_${JSON.stringify(req.query)}`;
    const cachedData = getCache(cacheKey);
    if (cachedData) {
      return res.json(cachedData);
    }

    const query = { isCatalogDuplicate: { $ne: true } };
    if (req.query.type) {
      query.type = req.query.type;
    }
    if (req.query.category) {
      query.category = { $regex: new RegExp(`^${req.query.category}$`, 'i') };
    }
    if (req.query.country) {
      const c = req.query.country.toLowerCase().trim();
      if (['usa', 'united states', 'us'].includes(c)) {
        query.country = { $in: [/^usa$/i, /^united states$/i, /^us$/i] };
      } else {
        query.country = { $regex: new RegExp(`^${req.query.country}$`, 'i') };
      }
    }
    const products = await Product.find(query).sort({ createdAt: -1 }).lean();
    
    const vendorIds = [...new Set(products.filter(p => p.vendorId).map(p => p.vendorId.toString()))];
    const [vendors, estates, intlCaseDiscountPct] = await Promise.all([
      Vendor.find({ userId: { $in: vendorIds } }).lean(),
      EstateProfile.find({ vendorId: { $in: vendorIds }, isPublished: true })
        .select('vendorId slug estateName')
        .lean(),
      getInternationalCaseDiscountPct()
    ]);

    const estateByVendor = new Map(estates.map(e => [e.vendorId.toString(), e]));

    const productsWithStore = products.reduce((acc, product) => {
      if (!product.vendorId) {
        // Internal product (like Accessories) managed by Admin
        acc.push(attachStoreMeta(product, null, null, intlCaseDiscountPct));
        return acc;
      }

      const vendorKey = product.vendorId.toString();
      const vendor = vendors.find(v => v.userId.toString() === vendorKey);
      const estate = estateByVendor.get(vendorKey) || null;
      if (vendor && vendor.status === 'approved' && vendor.paymentStatus === 'paid') {
        acc.push(attachStoreMeta(product, vendor, estate, intlCaseDiscountPct));
      }
      // If vendor is not approved or not paid, skip this product
      return acc;
    }, []);

    setCache(cacheKey, productsWithStore, 300); // cache for 5 minutes

    res.json(productsWithStore);
  } catch (error) {
    console.error('Error fetching products:', error);
    res.status(500).json({ message: 'Server error fetching products' });
  }
};

// @desc    Fetch single product
// @route   GET /api/products/:id
// @access  Public
const getProductById = async (req, res) => {
  try {
    let product = await Product.findOne({
      $or: [
        { id: req.params.id },
        { slug: req.params.id }
      ]
    }).lean();
    if (!product && req.params.id && /^[0-9a-fA-F]{24}$/.test(req.params.id.toString())) {
      product = await Product.findById(req.params.id).lean();
    }
    if (product) {
      const [intlCaseDiscountPct, vendor, estate] = await Promise.all([
        getInternationalCaseDiscountPct(),
        product.vendorId ? Vendor.findOne({ userId: product.vendorId }).lean() : null,
        product.vendorId ? EstateProfile.findOne({ vendorId: product.vendorId, isPublished: true }).select('vendorId slug estateName').lean() : null
      ]);
      res.json(attachStoreMeta(product, vendor, estate, intlCaseDiscountPct));
    } else {
      res.status(404).json({ message: 'Product not found' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching product' });
  }
};

// @desc    Fetch single product by slug (Isolated for SEO)
// @route   GET /api/products/slugs/:slug
// @access  Public
const getProductBySlug = async (req, res) => {
  try {
    const product = await Product.findOne({ slug: req.params.slug }).lean();
    if (product) {
      const [intlCaseDiscountPct, vendor, estate] = await Promise.all([
        getInternationalCaseDiscountPct(),
        product.vendorId ? Vendor.findOne({ userId: product.vendorId }).lean() : null,
        product.vendorId ? EstateProfile.findOne({ vendorId: product.vendorId, isPublished: true }).select('vendorId slug estateName').lean() : null
      ]);
      res.json(attachStoreMeta(product, vendor, estate, intlCaseDiscountPct));
    } else {
      res.status(404).json({ message: 'Product not found' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching product by slug' });
  }
};
// @desc    Create a new product (Vendor or Admin)
// @route   POST /api/products
// @access  Private (Vendor/Admin)
const createProduct = async (req, res) => {
  try {
    if (req.user.role !== 'vendor_active' && !canManageInternalProducts(req.user)) {
      return res.status(403).json({ message: 'Only approved vendors or admins can add products' });
    }

    const {
      name, type, category, country, subcategory, brand, size, identity, imageOrder,
      description, price, options, tags, tastingNotes, stock, flavorProfile, foodPairing
    } = req.body;
    let { image, gallery } = req.body; // Allows passing image links from frontend for admins

    // Cloudinary storage returns persistent HTTPS URLs in each uploaded file's path.
    let factSheetPdf = null;
    let uploadedImages = [];
    
    // If files are uploaded (multipart/form-data)
    if (req.files) {
      if (req.files.images && req.files.images.length > 0) {
        uploadedImages = req.files.images.map((file) => file.path);
      }
      if (req.files.factSheetPdf && req.files.factSheetPdf[0]) {
        factSheetPdf = req.files.factSheetPdf[0].path;
      }
    }

    const suppliedGallery = parseJsonValue(gallery, gallery ? [gallery] : []);
    const finalImages = getOrderedImages({
      imageOrder,
      uploadedImages,
      suppliedImages: [image, ...(Array.isArray(suppliedGallery) ? suppliedGallery : [])]
    });
    image = finalImages[0] || '';
    gallery = finalImages.slice(1);
    if (!image) {
      return res.status(400).json({ message: 'At least one product image is required.' });
    }

    const requestedCategory = String(category || type || '').trim();
    if (requestedCategory.toLowerCase() === 'wine' && !factSheetPdf && !canManageInternalProducts(req.user)) {
      return res.status(400).json({ message: 'Fact Sheet PDF is required for Wine products' });
    }

    if (requestedCategory.toLowerCase() === 'wine' && (!country || !subcategory || !brand || !size)) {
      return res.status(400).json({
        message: 'Wine products require country, subcategory, brand and bottle size.'
      });
    }

    const normalizedProduct = normalizeProduct({
      name,
      type: requestedCategory,
      category: requestedCategory,
      country,
      subcategory,
      brand,
      size,
      description,
      tags: parseJsonValue(tags, []),
      tastingNotes: parseJsonValue(tastingNotes, []),
      flavorProfile: parseJsonValue(flavorProfile, []),
      foodPairing: parseJsonValue(foodPairing, [])
    });

    const isSuperCoinEligible = req.body.isSuperCoinEligible !== undefined 
      ? (String(req.body.isSuperCoinEligible) === 'true' || req.body.isSuperCoinEligible === true)
      : true;
    const maxSuperCoinDiscountPct = req.body.maxSuperCoinDiscountPct !== undefined && req.body.maxSuperCoinDiscountPct !== ''
      ? Math.max(0, Math.min(100, Number(req.body.maxSuperCoinDiscountPct) || 0))
      : 10;
    const isReferralEligible = req.body.isReferralEligible !== undefined
      ? (String(req.body.isReferralEligible) === 'true' || req.body.isReferralEligible === true)
      : true;
    const referralDiscountPct = req.body.referralDiscountPct !== undefined && req.body.referralDiscountPct !== ''
      ? Math.max(0, Math.min(100, Number(req.body.referralDiscountPct) || 0))
      : 5;

    const rawShipping = parseJsonValue(req.body.shipping, {});
    const shipping = {
      box_type: rawShipping.box_type || req.body.box_type || 'Standard Box',
      weight_kg: Number(rawShipping.weight_kg !== undefined ? rawShipping.weight_kg : (req.body.weight_kg !== undefined ? req.body.weight_kg : 1.85)),
      length_cm: Number(rawShipping.length_cm !== undefined ? rawShipping.length_cm : (req.body.length_cm !== undefined ? req.body.length_cm : 12.0)),
      width_cm: Number(rawShipping.width_cm !== undefined ? rawShipping.width_cm : (req.body.width_cm !== undefined ? req.body.width_cm : 12.0)),
      height_cm: Number(rawShipping.height_cm !== undefined ? rawShipping.height_cm : (req.body.height_cm !== undefined ? req.body.height_cm : 34.0)),
      is_fragile: rawShipping.is_fragile !== undefined 
        ? (String(rawShipping.is_fragile) === 'true' || rawShipping.is_fragile === true)
        : (req.body.is_fragile !== undefined ? (String(req.body.is_fragile) === 'true' || req.body.is_fragile === true) : true),
      parcel_value: Number(rawShipping.parcel_value || req.body.parcel_value || price || 0),
      hs_code: rawShipping.hs_code || req.body.hs_code || '2208.30',
      aramexServiceType: rawShipping.aramexServiceType || req.body.aramexServiceType || 'ONP'
    };

    let barcodeImage = req.body.barcodeImage || req.body.barcodeImageUrl || '';
    if (req.files && req.files.barcodeImage && req.files.barcodeImage[0]) {
      barcodeImage = req.files.barcodeImage[0].path;
    }
    const barcode = req.body.barcode || (req.body.identity ? parseJsonValue(req.body.identity, {}).barcode : '') || '';
    const cartonBarcode = req.body.cartonBarcode || (req.body.identity ? parseJsonValue(req.body.identity, {}).cartonBarcode : '') || '';

    const mergedIdentity = mergeIdentity(normalizedProduct.identity, identity);
    if (barcode) mergedIdentity.barcode = barcode;
    if (cartonBarcode) mergedIdentity.cartonBarcode = cartonBarcode;
    if (barcodeImage) mergedIdentity.barcodeImage = barcodeImage;

    const offerFields = resolveOfferFields(req.body, price);

    const newProduct = new Product({
      id: `prod_${Date.now()}`,
      name: normalizedProduct.name,
      type: normalizedProduct.type,
      category: normalizedProduct.category,
      country: normalizedProduct.country,
      subcategory: normalizedProduct.subcategory,
      brand: normalizedProduct.brand,
      size: normalizedProduct.size,
      identity: mergedIdentity,
      barcode,
      barcodeImage,
      cartonBarcode,
      description: normalizedProduct.description,
      price,
      offer_price: offerFields.offer_price,
      offer_active: offerFields.offer_active,
      image,
      gallery,
      factSheetPdf,
      options: parseJsonValue(options, []),
      tags: normalizedProduct.tags,
      tastingNotes: normalizedProduct.tastingNotes,
      flavorProfile: normalizedProduct.flavorProfile,
      foodPairing: normalizedProduct.foodPairing,
      stock: Number(stock) || 0,
      costing: parseJsonValue(req.body.costing, undefined),
      slug: req.body.slug ? slugify(req.body.slug) : slugify(normalizedProduct.name),
      seoTitle: req.body.seoTitle ? String(req.body.seoTitle).trim() : undefined,
      metaDescription: req.body.metaDescription ? String(req.body.metaDescription).trim() : undefined,
      vendorId: canManageInternalProducts(req.user) ? null : req.user._id,
      approvalStatus: 'approved',
      shipping,
      bottlesPerCase: Number(req.body.bottlesPerCase) || 6,
      caseConfiguration: req.body.caseConfiguration || '',
      casePrice: req.body.casePrice ? Number(req.body.casePrice) : undefined,
      caseWeight: req.body.caseWeight ? Number(req.body.caseWeight) : undefined,
      caseDimensions: parseJsonValue(req.body.caseDimensions, { length_cm: 32, width_cm: 26, height_cm: 35 }),
      supplyType: req.body.supplyType || 'both',
      channelSettings: parseJsonValue(req.body.channelSettings, {
        retail: { enabled: true, minOrderQuantity: 1, maxOrderQuantity: 24 },
        trade: { enabled: false, exportApprovalStatus: 'not_applied' }
      }),
      isSuperCoinEligible,
      maxSuperCoinDiscountPct,
      isReferralEligible,
      referralDiscountPct,
      ...(canManageInternalProducts(req.user) ? {
        supplierName: req.body.supplierName ? String(req.body.supplierName).trim() : '',
        supplierUrl: req.body.supplierUrl ? String(req.body.supplierUrl).trim() : '',
        supplierSku: req.body.supplierSku ? String(req.body.supplierSku).trim() : '',
        supplierNotes: req.body.supplierNotes ? String(req.body.supplierNotes).trim() : '',
      } : {})
    });

    const savedProduct = await newProduct.save();
    clearCache('products_');
    res.status(201).json(savedProduct);
  } catch (error) {
    console.error('Error creating product:', error);
    res.status(500).json({ message: 'Server error creating product' });
  }
};
// @desc    Fetch products for a specific vendor
// @route   GET /api/products/vendor/me
// @access  Private (Vendor/Admin)
const getVendorProducts = async (req, res) => {
  try {
    if (req.user.role !== 'vendor_active' && !canManageInternalProducts(req.user)) {
      return res.status(403).json({ message: 'Product management access is required' });
    }
    const isInternalAdmin = canManageInternalProducts(req.user);
    const filter = isInternalAdmin
      ? (req.query.scope === 'internal' ? { vendorId: null, isCatalogDuplicate: { $ne: true } } : { isCatalogDuplicate: { $ne: true } })
      : { vendorId: req.user._id, isCatalogDuplicate: { $ne: true } };
    const products = await Product.find(filter).sort({ createdAt: -1 }).lean();

    if (isInternalAdmin) {
      const vendorIds = [...new Set(products.filter((p) => p.vendorId).map((p) => p.vendorId.toString()))];
      const vendors = vendorIds.length
        ? await Vendor.find({ userId: { $in: vendorIds } }).select('userId businessInfo').lean()
        : [];
      const vendorMap = new Map(vendors.map((v) => [v.userId.toString(), v]));
      const enriched = products.map((p) => {
        const { supplierName, supplierUrl } = inferSupplier(p, vendorMap);
        return {
          ...p,
          supplierName,
          supplierUrl,
        };
      });
      return res.json(enriched);
    }

    res.json(products.map((p) => stripSupplierFields(p)));
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching vendor products' });
  }
};

// @desc    Update a product (Vendor or Admin)
// @route   PUT /api/products/:id
// @access  Private (Vendor/Admin)
const updateProduct = async (req, res) => {
  try {
    let product = await Product.findOne({
      $or: [
        { id: req.params.id },
        { slug: req.params.id }
      ]
    });
    if (!product && req.params.id && /^[0-9a-fA-F]{24}$/.test(req.params.id.toString())) {
      product = await Product.findById(req.params.id);
    }

    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    const ownsVendorProduct = product.vendorId?.toString() === req.user._id.toString();
    const managesInternalProduct = canManageInternalProducts(req.user) && !product.vendorId;
    if (!ownsVendorProduct && !managesInternalProduct) {
      return res.status(403).json({ message: 'Not authorized to edit this product' });
    }

    const {
      name, type, category, country, subcategory, brand, size, identity, imageOrder,
      description, price, options, tags, tastingNotes, stock,
      image: imageLink, gallery: galleryLinks, flavorProfile, foodPairing
    } = req.body;

    const normalizedProduct = normalizeProduct({
      ...product.toObject(),
      name: name || product.name,
      type: category || type || product.category || product.type,
      category: category || type || product.category || product.type,
      country: country !== undefined ? country : product.country,
      subcategory: subcategory !== undefined ? subcategory : product.subcategory,
      brand: brand !== undefined ? brand : product.brand,
      size: size !== undefined ? size : product.size,
      description: description !== undefined ? description : product.description,
      tags: parseJsonValue(tags, product.tags),
      tastingNotes: parseJsonValue(tastingNotes, product.tastingNotes),
      flavorProfile: parseJsonValue(flavorProfile, product.flavorProfile),
      foodPairing: parseJsonValue(foodPairing, product.foodPairing)
    });

    product.name = normalizedProduct.name;
    product.type = normalizedProduct.type;
    product.category = normalizedProduct.category;
    product.country = normalizedProduct.country;
    product.subcategory = normalizedProduct.subcategory;
    product.brand = normalizedProduct.brand;
    product.size = normalizedProduct.size;
    product.identity = mergeIdentity(normalizedProduct.identity, identity);
    product.description = normalizedProduct.description;
    product.price = price || product.price;
    const offerFields = resolveOfferFields(req.body, product.price, product);
    product.offer_price = offerFields.offer_price;
    product.offer_active = offerFields.offer_active;
    product.options = parseJsonValue(options, product.options);
    product.tags = normalizedProduct.tags;
    product.tastingNotes = normalizedProduct.tastingNotes;
    product.flavorProfile = normalizedProduct.flavorProfile;
    product.foodPairing = normalizedProduct.foodPairing;
    product.stock = stock !== undefined ? Number(stock) : product.stock;
    if (req.body.costing !== undefined) {
      product.costing = parseJsonValue(req.body.costing, product.costing);
    }
    if (req.body.slug !== undefined) {
      product.slug = req.body.slug ? slugify(req.body.slug) : undefined;
    }
    if (req.body.seoTitle !== undefined) {
      product.seoTitle = req.body.seoTitle ? String(req.body.seoTitle).trim() : undefined;
    }
    if (req.body.metaDescription !== undefined) {
      product.metaDescription = req.body.metaDescription ? String(req.body.metaDescription).trim() : undefined;
    }
    if (req.body.isSuperCoinEligible !== undefined) {
      product.isSuperCoinEligible = String(req.body.isSuperCoinEligible) === 'true' || req.body.isSuperCoinEligible === true;
    }
    if (req.body.maxSuperCoinDiscountPct !== undefined && req.body.maxSuperCoinDiscountPct !== '') {
      product.maxSuperCoinDiscountPct = Math.max(0, Math.min(100, Number(req.body.maxSuperCoinDiscountPct) || 0));
    }
    if (req.body.isReferralEligible !== undefined) {
      product.isReferralEligible = String(req.body.isReferralEligible) === 'true' || req.body.isReferralEligible === true;
    }
    if (req.body.referralDiscountPct !== undefined && req.body.referralDiscountPct !== '') {
      product.referralDiscountPct = Math.max(0, Math.min(100, Number(req.body.referralDiscountPct) || 0));
    }
    if (req.body.bottlesPerCase !== undefined) {
      product.bottlesPerCase = Number(req.body.bottlesPerCase) || 6;
    }
    if (req.body.caseConfiguration !== undefined) {
      product.caseConfiguration = String(req.body.caseConfiguration);
    }
    if (req.body.casePrice !== undefined) {
      product.casePrice = req.body.casePrice ? Number(req.body.casePrice) : undefined;
    }
    if (req.body.caseWeight !== undefined) {
      product.caseWeight = req.body.caseWeight ? Number(req.body.caseWeight) : undefined;
    }
    if (req.body.caseDimensions !== undefined) {
      product.caseDimensions = parseJsonValue(req.body.caseDimensions, product.caseDimensions);
    }
    if (req.body.supplyType !== undefined) {
      product.supplyType = req.body.supplyType;
    }
    if (req.body.channelSettings !== undefined) {
      product.channelSettings = parseJsonValue(req.body.channelSettings, product.channelSettings);
    }
    if (canManageInternalProducts(req.user)) {
      if (req.body.supplierName !== undefined) product.supplierName = String(req.body.supplierName || '').trim();
      if (req.body.supplierUrl !== undefined) product.supplierUrl = String(req.body.supplierUrl || '').trim();
      if (req.body.supplierSku !== undefined) product.supplierSku = String(req.body.supplierSku || '').trim();
      if (req.body.supplierNotes !== undefined) product.supplierNotes = String(req.body.supplierNotes || '').trim();
    }

    if (req.body.shipping !== undefined || req.body.weight_kg !== undefined || req.body.length_cm !== undefined || req.body.box_type !== undefined) {
      const rawShipping = parseJsonValue(req.body.shipping, {});
      product.shipping = {
        box_type: rawShipping.box_type || req.body.box_type || product.shipping?.box_type || 'Standard Box',
        weight_kg: Number(rawShipping.weight_kg !== undefined ? rawShipping.weight_kg : (req.body.weight_kg !== undefined ? req.body.weight_kg : (product.shipping?.weight_kg || 1.85))),
        length_cm: Number(rawShipping.length_cm !== undefined ? rawShipping.length_cm : (req.body.length_cm !== undefined ? req.body.length_cm : (product.shipping?.length_cm || 12.0))),
        width_cm: Number(rawShipping.width_cm !== undefined ? rawShipping.width_cm : (req.body.width_cm !== undefined ? req.body.width_cm : (product.shipping?.width_cm || 12.0))),
        height_cm: Number(rawShipping.height_cm !== undefined ? rawShipping.height_cm : (req.body.height_cm !== undefined ? req.body.height_cm : (product.shipping?.height_cm || 34.0))),
        is_fragile: rawShipping.is_fragile !== undefined 
          ? (String(rawShipping.is_fragile) === 'true' || rawShipping.is_fragile === true) 
          : (req.body.is_fragile !== undefined ? (String(req.body.is_fragile) === 'true' || req.body.is_fragile === true) : (product.shipping?.is_fragile ?? true)),
        parcel_value: Number(rawShipping.parcel_value || req.body.parcel_value || product.shipping?.parcel_value || price || product.price || 0),
        hs_code: rawShipping.hs_code || req.body.hs_code || product.shipping?.hs_code || '2208.30',
        aramexServiceType: rawShipping.aramexServiceType || req.body.aramexServiceType || product.shipping?.aramexServiceType || 'ONP'
      };
    }

    let uploadedImages = [];
    if (req.files) {
      if (req.files.images && req.files.images.length > 0) {
        uploadedImages = req.files.images.map((file) => file.path);
      }
      if (req.files.factSheetPdf && req.files.factSheetPdf[0]) {
        product.factSheetPdf = req.files.factSheetPdf[0].path;
      }
    }

    const currentImages = cleanImageList([product.image, ...(product.gallery || [])]);
    const suppliedGallery = parseJsonValue(galleryLinks, galleryLinks ? [galleryLinks] : []);
    const finalImages = getOrderedImages({
      imageOrder,
      uploadedImages,
      existingImages: currentImages,
      suppliedImages: [imageLink, ...(Array.isArray(suppliedGallery) ? suppliedGallery : [])]
    });
    if (!finalImages.length) {
      return res.status(400).json({ message: 'At least one product image is required.' });
    }
    product.image = finalImages[0];
    product.gallery = finalImages.slice(1);

    // Barcodes & Cloudinary Barcode Image
    if (req.files && req.files.barcodeImage && req.files.barcodeImage[0]) {
      product.barcodeImage = req.files.barcodeImage[0].path;
      if (!product.identity) product.identity = {};
      product.identity.barcodeImage = req.files.barcodeImage[0].path;
    } else if (req.body.barcodeImage !== undefined) {
      product.barcodeImage = req.body.barcodeImage;
      if (!product.identity) product.identity = {};
      product.identity.barcodeImage = req.body.barcodeImage;
    }
    if (req.body.barcode !== undefined) {
      product.barcode = req.body.barcode;
      if (!product.identity) product.identity = {};
      product.identity.barcode = req.body.barcode;
    }
    if (req.body.cartonBarcode !== undefined) {
      product.cartonBarcode = req.body.cartonBarcode;
      if (!product.identity) product.identity = {};
      product.identity.cartonBarcode = req.body.cartonBarcode;
    }

    const updatedProduct = await product.save();
    clearCache('products_');
    res.json(updatedProduct);
  } catch (error) {
    console.error('Error updating product:', error);
    res.status(500).json({ message: 'Server error updating product' });
  }
};

// @desc    Upload barcode image to Cloudinary for a product
// @route   POST /api/products/:id/barcode-image
// @access  Private (Vendor or Admin)
const uploadBarcodeImage = async (req, res) => {
  try {
    let product = await Product.findOne({
      $or: [
        { id: req.params.id },
        { slug: req.params.id }
      ]
    });
    if (!product && req.params.id && /^[0-9a-fA-F]{24}$/.test(req.params.id.toString())) {
      product = await Product.findById(req.params.id);
    }

    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    const ownsVendorProduct = product.vendorId?.toString() === req.user._id.toString();
    const managesInternalProduct = canManageInternalProducts(req.user) && !product.vendorId;
    if (!ownsVendorProduct && !managesInternalProduct) {
      return res.status(403).json({ message: 'Not authorized to edit this product' });
    }

    const uploadedBarcodeImageUrl = req.file?.path || req.body?.barcodeImage || '';
    if (!uploadedBarcodeImageUrl) {
      return res.status(400).json({ message: 'No barcode image file uploaded' });
    }

    product.barcodeImage = uploadedBarcodeImageUrl;
    if (!product.identity) product.identity = {};
    product.identity.barcodeImage = uploadedBarcodeImageUrl;

    if (req.body.barcode) {
      product.barcode = req.body.barcode;
      product.identity.barcode = req.body.barcode;
    }
    if (req.body.cartonBarcode) {
      product.cartonBarcode = req.body.cartonBarcode;
      product.identity.cartonBarcode = req.body.cartonBarcode;
    }

    await product.save();
    clearCache('products_');

    res.json({
      message: 'Barcode image uploaded successfully to Cloudinary',
      barcodeImage: product.barcodeImage,
      product
    });
  } catch (error) {
    console.error('Error uploading barcode image:', error);
    res.status(500).json({ message: 'Failed to upload barcode image' });
  }
};

// @desc    Delete a product (Vendor or Admin)
// @route   DELETE /api/products/:id
// @access  Private (Vendor/Admin)
const deleteProduct = async (req, res) => {
  try {
    let product = await Product.findOne({
      $or: [
        { id: req.params.id },
        { slug: req.params.id }
      ]
    });
    if (!product && req.params.id && /^[0-9a-fA-F]{24}$/.test(req.params.id.toString())) {
      product = await Product.findById(req.params.id);
    }

    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    const isSuperAdminOrAdmin = ['admin', 'super_admin'].includes(req.user?.role);
    const ownsVendorProduct = product.vendorId?.toString() === req.user._id.toString();
    const managesInternalProduct = canManageInternalProducts(req.user) && !product.vendorId;
    if (!isSuperAdminOrAdmin && !ownsVendorProduct && !managesInternalProduct) {
      return res.status(403).json({ message: 'Not authorized to delete this product' });
    }

    await Product.deleteOne({ _id: product._id });
    clearCache('products_');
    res.json({ message: 'Product removed' });
  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({ message: 'Server error deleting product' });
  }
};

// =========================================================================
// Mosi Oa Tunya Dynamic Pricing System (Admin Control Only)
// =========================================================================
const getMosiPricing = async (req, res) => {
  try {
    const products = await Product.find({
      $or: [
        { brand: { $regex: /Mosi.*Oa.*Tunya/i } },
        { name: { $regex: /MOT /i } },
        { category: 'Cigars' }
      ]
    }).sort({ name: 1 });
    res.json(products);
  } catch (error) {
    console.error('Error fetching Mosi pricing:', error);
    res.status(500).json({ message: 'Error fetching Mosi pricing' });
  }
};

const updateMosiPricing = async (req, res) => {
  try {
    const { id } = req.params;
    const { singlePrice, box10Price, box25Price, tradePrice, dynamicMarginPct, stock, hidePriceOnFrontend } = req.body;

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ message: 'Mosi product not found' });
    }

    if (!product.cigarPricing) {
      product.cigarPricing = {};
    }

    if (singlePrice !== undefined) {
      product.cigarPricing.singlePrice = Number(singlePrice);
      product.price = String(singlePrice);
    }
    if (box10Price !== undefined) {
      product.cigarPricing.box10Price = Number(box10Price);
    }
    if (box25Price !== undefined) {
      product.cigarPricing.box25Price = Number(box25Price);
    }
    if (tradePrice !== undefined) {
      product.cigarPricing.tradePrice = Number(tradePrice);
    }
    if (dynamicMarginPct !== undefined) {
      product.cigarPricing.dynamicMarginPct = Number(dynamicMarginPct);
    }
    if (stock !== undefined) {
      product.stock = Number(stock);
    }
    if (hidePriceOnFrontend !== undefined) {
      product.hidePriceOnFrontend = Boolean(hidePriceOnFrontend);
    }
    product.cigarPricing.lastDynamicUpdate = new Date();

    await product.save();
    clearCache('products_');
    res.json({ message: 'Mosi pricing updated successfully', product });
  } catch (error) {
    console.error('Error updating Mosi pricing:', error);
    res.status(500).json({ message: 'Error updating Mosi pricing' });
  }
};

const bulkUpdateMosiPricing = async (req, res) => {
  try {
    const { percentageChange, rounding, items } = req.body;

    if (Array.isArray(items) && items.length > 0) {
      for (const item of items) {
        if (!item._id) continue;
        const updateFields = {};
        if (item.singlePrice !== undefined) {
          updateFields['cigarPricing.singlePrice'] = Number(item.singlePrice);
          updateFields['price'] = String(item.singlePrice);
        }
        if (item.box10Price !== undefined) updateFields['cigarPricing.box10Price'] = Number(item.box10Price);
        if (item.box25Price !== undefined) updateFields['cigarPricing.box25Price'] = Number(item.box25Price);
        if (item.tradePrice !== undefined) updateFields['cigarPricing.tradePrice'] = Number(item.tradePrice);
        if (item.dynamicMarginPct !== undefined) updateFields['cigarPricing.dynamicMarginPct'] = Number(item.dynamicMarginPct);
        if (item.stock !== undefined) updateFields['stock'] = Number(item.stock);
        if (item.hidePriceOnFrontend !== undefined) updateFields['hidePriceOnFrontend'] = Boolean(item.hidePriceOnFrontend);
        updateFields['cigarPricing.lastDynamicUpdate'] = new Date();

        await Product.findByIdAndUpdate(item._id, { $set: updateFields });
      }
      clearCache('products_');
      const updated = await Product.find({
        $or: [
          { brand: { $regex: /Mosi.*Oa.*Tunya/i } },
          { name: { $regex: /MOT /i } }
        ]
      }).sort({ name: 1 });
      return res.json({ message: 'Bulk pricing updated successfully', products: updated });
    }

    if (percentageChange !== undefined) {
      const pctMultiplier = 1 + (Number(percentageChange) / 100);
      const mosiProducts = await Product.find({
        $or: [
          { brand: { $regex: /Mosi.*Oa.*Tunya/i } },
          { name: { $regex: /MOT /i } }
        ]
      });

      for (const p of mosiProducts) {
        const curSingle = p.cigarPricing?.singlePrice || Number(p.price) || 300;
        const curBox10 = p.cigarPricing?.box10Price || (curSingle * 10 * 0.95);
        const curBox25 = p.cigarPricing?.box25Price || (curSingle * 25 * 0.90);
        const curTrade = p.cigarPricing?.tradePrice || (curSingle * 0.70);

        let newSingle = Math.round(curSingle * pctMultiplier);
        let newBox10 = Math.round(curBox10 * pctMultiplier);
        let newBox25 = Math.round(curBox25 * pctMultiplier);
        let newTrade = Math.round(curTrade * pctMultiplier);

        if (rounding === '99') {
          newSingle = Math.floor(newSingle / 10) * 10 + 9;
        }

        if (!p.cigarPricing) p.cigarPricing = {};
        p.cigarPricing.singlePrice = newSingle;
        p.cigarPricing.box10Price = newBox10;
        p.cigarPricing.box25Price = newBox25;
        p.cigarPricing.tradePrice = newTrade;
        p.cigarPricing.lastDynamicUpdate = new Date();
        p.price = String(newSingle);
        p.hidePriceOnFrontend = true; // Always ensure prices stay hidden on cigar store
        await p.save();
      }

      clearCache('products_');
      const updated = await Product.find({
        $or: [
          { brand: { $regex: /Mosi.*Oa.*Tunya/i } },
          { name: { $regex: /MOT /i } }
        ]
      }).sort({ name: 1 });
      return res.json({ message: `Successfully updated Mosi prices by ${percentageChange}%`, products: updated });
    }

    res.status(400).json({ message: 'Invalid payload: provide percentageChange or items array' });
  } catch (error) {
    console.error('Error in bulk Mosi pricing update:', error);
    res.status(500).json({ message: 'Error in bulk pricing update' });
  }
};

const getTastingNotePdf = async (req, res) => {
  try {
    const { identifier } = req.params;
    let product = null;

    if (mongoose.Types.ObjectId.isValid(identifier)) {
      product = await Product.findById(identifier).lean();
    }
    if (!product) {
      product = await Product.findOne({ slug: identifier }).lean();
    }
    if (!product) {
      product = await Product.findOne({ id: identifier }).lean();
    }
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    if (product.factSheetPdf) {
      const pdfUrl = String(product.factSheetPdf).trim();
      return res.redirect(pdfUrl);
    }

    const pdfBuffer = await generateTastingNotePdf(product);
    const cleanFileName = `Tasting-Note-${(product.slug || product.name || 'wine').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${cleanFileName}"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Error generating tasting note PDF:', error);
    res.status(500).json({ message: 'Error generating tasting note PDF' });
  }
};

module.exports = {
  getProducts,
  getProductById,
  getProductBySlug,
  createProduct,
  getVendorProducts,
  updateProduct,
  deleteProduct,
  uploadBarcodeImage,
  getMosiPricing,
  updateMosiPricing,
  bulkUpdateMosiPricing,
  getTastingNotePdf,
};
