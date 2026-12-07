const EstateProfile = require('../models/EstateProfile');
const Product = require('../models/Product');
const User = require('../models/User');
const Vendor = require('../models/Vendor');
const PlatformSettings = require('../models/PlatformSettings');
const { computeCaseSummary, DEFAULT_INTERNATIONAL_CASE_DISCOUNT_PCT } = require('../utils/casePricing');
const mongoose = require('mongoose');

const { getCache, setCache, clearCache } = require('../utils/cache');

// ─── Helper: build slug from estate name ─────────────────────────────────────
const slugify = (text) =>
  text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// ─── PUBLIC: List all published estates ──────────────────────────────────────
// GET /api/estates
exports.listEstates = async (req, res) => {
  try {
    const cacheKey = 'estates_published';
    const cachedData = getCache(cacheKey);
    if (cachedData) {
      return res.json(cachedData);
    }

    const estates = await EstateProfile.find({ isPublished: true })
      .select('slug estateName region country tagline heroImageUrl logoUrl followers awards')
      .lean();
    
    setCache(cacheKey, estates, 300); // cache for 5 minutes
    res.json(estates);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

/**
 * Lists all published vendor estate profiles enriched with vendor details and product counts for admin views.
 * GET /api/estates/admin/published
 */
exports.listPublishedEstatesForAdmin = async (req, res) => {
  try {
    const estates = await EstateProfile.find({ isPublished: true })
      .select('slug estateName region country tagline heroImageUrl logoUrl vendorId createdAt updatedAt')
      .populate('vendorId', 'name email')
      .sort({ createdAt: 1 })
      .lean();

    const vendorUserIds = estates
      .map((estate) => estate.vendorId?._id)
      .filter(Boolean);

    const [vendors, productCountRows] = vendorUserIds.length > 0
      ? await Promise.all([
          Vendor.find({ userId: { $in: vendorUserIds } })
            .select('userId businessInfo vendorType status exportProfile.approvalStatus')
            .lean(),
          Product.aggregate([
            {
              $match: {
                vendorId: { $in: vendorUserIds },
                isCatalogDuplicate: { $ne: true },
              },
            },
            { $group: { _id: '$vendorId', count: { $sum: 1 } } },
          ]),
        ])
      : [[], []];

    const vendorByUserId = new Map(vendors.map((v) => [String(v.userId), v]));
    const countByUserId = new Map(productCountRows.map((row) => [String(row._id), row.count]));

    const enriched = estates.map((estate) => {
      const vendorUserId = estate.vendorId?._id ? String(estate.vendorId._id) : null;
      const vendor = vendorUserId ? vendorByUserId.get(vendorUserId) : null;
      const exportStatus = vendor?.exportProfile?.approvalStatus || 'not_applied';
      return {
        _id: estate._id,
        id: estate.slug,
        slug: estate.slug,
        estateName: estate.estateName,
        name: estate.estateName,
        legalName: vendor?.businessInfo?.legalName || vendor?.businessInfo?.tradingName || estate.estateName,
        tradingName: vendor?.businessInfo?.tradingName || '',
        region: estate.region || '',
        country: estate.country || '',
        tagline: estate.tagline || '',
        heroImageUrl: estate.heroImageUrl || '',
        logoUrl: estate.logoUrl || '',
        vendorUserId,
        vendorDocId: vendor?._id ? String(vendor._id) : null,
        email: estate.vendorId?.email || '',
        vendorType: vendor?.vendorType || 'local',
        status: vendor?.status || 'approved',
        exportStatus,
        exportReady: exportStatus === 'approved',
        productsCount: vendorUserId ? (countByUserId.get(vendorUserId) || 0) : 0,
        createdAt: estate.createdAt,
        updatedAt: estate.updatedAt,
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ─── PUBLIC: Get single estate by slug or ID ─────────────────────────────────
// GET /api/estates/:slug
exports.getEstate = async (req, res) => {
  try {
    const slugOrId = req.params.slug;
    let query;

    // Handle legacy slug alias for Maison Dobbé Cognac
    if (slugOrId === 'stellenbosch-hills-wine-estate' || slugOrId === 'maison-dobbe') {
      query = {
        $or: [
          { slug: 'maison-dobbe' },
          { slug: 'stellenbosch-hills-wine-estate' },
          { _id: '6a86fc88f65fd21c2f682458' }
        ],
        isPublished: true,
      };
    } else if (mongoose.Types.ObjectId.isValid(slugOrId)) {
      query = {
        $or: [{ slug: slugOrId }, { _id: slugOrId }],
        isPublished: true,
      };
    } else {
      query = { slug: slugOrId, isPublished: true };
    }

    const estate = await EstateProfile.findOne(query)
      .populate('vendorId', 'name email')
      .lean();
    if (!estate) return res.status(404).json({ message: 'Estate not found' });

    // Return all active products from this estate vendor (wines, grappe, spirits, etc.)
    const rawProducts = await Product.find({
      vendorId: estate.vendorId._id
    }).lean();

    const [vendor, settingsDoc] = await Promise.all([
      Vendor.findOne({ userId: estate.vendorId._id }).lean(),
      PlatformSettings.findOne().select('internationalCaseDiscountPct').lean().catch(() => null)
    ]);
    const intlCaseDiscountPct = settingsDoc && settingsDoc.internationalCaseDiscountPct !== undefined
      ? Number(settingsDoc.internationalCaseDiscountPct)
      : DEFAULT_INTERNATIONAL_CASE_DISCOUNT_PCT;

    const vendorType = vendor?.vendorType || (
      estate.country && !['south africa', 'za', 'rsa'].includes(estate.country.toLowerCase().trim())
        ? 'international'
        : 'local'
    );
    const dispatchOrigin = vendorType === 'international'
      ? (estate.country || vendor?.shippingProfile?.pickupAddress?.country || 'International')
      : 'South Africa';
    const storeName = vendor?.businessInfo?.tradingName || vendor?.businessInfo?.legalName || estate.estateName;

    const products = rawProducts.map((p) => {
      const caseSummary = computeCaseSummary(p, vendorType, intlCaseDiscountPct);
      return {
        ...p,
        storeId: vendor?.userId || estate.vendorId._id,
        storeName,
        vendorType,
        dispatchOrigin,
        estateSlug: estate.slug,
        estateName: estate.estateName,
        vendorUrl: `/estate/${estate.slug}`,
        regularCasePrice: caseSummary.regularCasePrice,
        effectiveCasePrice: caseSummary.effectiveCasePrice,
        caseDiscountAmount: caseSummary.caseDiscountAmount,
        caseDiscountPct: caseSummary.caseDiscountPct
      };
    });

    res.json({ estate, products });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ─── VENDOR: Get own estate profile ──────────────────────────────────────────
// GET /api/estates/my-profile
exports.getMyProfile = async (req, res) => {
  try {
    const estate = await EstateProfile.findOne({ vendorId: req.user._id }).lean();
    res.json(estate || null);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ─── VENDOR: Create or Update estate profile ─────────────────────────────────
// POST /api/estates/my-profile
exports.upsertMyProfile = async (req, res) => {
  try {
    const data = req.body;

    // Auto-generate slug from estate name if not already set
    const existing = await EstateProfile.findOne({ vendorId: req.user._id });
    let slug = existing?.slug;
    if (!slug && data.estateName) {
      slug = slugify(data.estateName);
      // Ensure slug is unique by appending a suffix if needed
      let counter = 1;
      let candidate = slug;
      while (await EstateProfile.findOne({ slug: candidate, vendorId: { $ne: req.user._id } })) {
        candidate = `${slug}-${counter++}`;
      }
      slug = candidate;
    }

    const profile = await EstateProfile.findOneAndUpdate(
      { vendorId: req.user._id },
      { ...data, vendorId: req.user._id, slug },
      { returnDocument: 'after', upsert: true, runValidators: true }
    );

    clearCache('estates_published');
    res.json({ message: 'Estate profile saved', estate: profile });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ─── VENDOR: Publish / Unpublish ─────────────────────────────────────────────
// PATCH /api/estates/my-profile/publish
exports.togglePublish = async (req, res) => {
  try {
    const estate = await EstateProfile.findOne({ vendorId: req.user._id });
    if (!estate) return res.status(404).json({ message: 'No estate profile found. Create one first.' });

    estate.isPublished = !estate.isPublished;
    await estate.save();
    clearCache('estates_published');

    res.json({ message: estate.isPublished ? 'Estate published!' : 'Estate unpublished', isPublished: estate.isPublished });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ─── CUSTOMER: Follow / Unfollow ─────────────────────────────────────────────
// POST /api/estates/:id/follow
exports.toggleFollow = async (req, res) => {
  try {
    const estate = await EstateProfile.findById(req.params.id);
    if (!estate) return res.status(404).json({ message: 'Estate not found' });

    const userId = req.user._id;
    const alreadyFollowing = estate.followers.some(f => f.toString() === userId.toString());

    if (alreadyFollowing) {
      estate.followers = estate.followers.filter(f => f.toString() !== userId.toString());
    } else {
      estate.followers.push(userId);
    }

    await estate.save();
    res.json({ following: !alreadyFollowing, followerCount: estate.followers.length });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};
