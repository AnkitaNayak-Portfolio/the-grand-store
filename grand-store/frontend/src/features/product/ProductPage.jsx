import { useProducts } from "../../context/ProductContext";
import React, { useState, useEffect } from "react";
import SEO from "../../components/SEO";
import { Link, Navigate, useParams, useNavigate } from "react-router-dom";
import {
  ChevronRight,
  ChevronLeft,
  Minus,
  Plus,
  Heart,
  Link2,
  ArrowRight,
  X,
  Truck,
  ShieldCheck,
  Package,
  Clock,
  Globe,
  Sparkles,
  Mail,
  FileText,
} from "lucide-react";
import { useWishlist } from "../../wishlistContext";
import { useGeoLocation } from "../../context/LocationContext";
import ProductCard from "../../components/ProductCard";
import TrustBadges from "../../components/social/TrustBadges";
import ReviewSection from "../../components/social/ReviewSection";
import ProductQnA from "../../components/social/ProductQnA";
import ExpertReviewCard from "../../components/social/ExpertReviewCard";
import Price from "../../components/ui/Price";
import { getProductIdentity } from "../../utils/productTaxonomy";
import { isCigarProduct, getCigarQuotationMailto } from "../../utils/cigarUtils";
import api from "../../api";
import ConfirmCheckoutModal from "../../components/modals/ConfirmCheckoutModal";
import { openTastingNotePdf } from "../../utils/tastingNotePdf";
import LongDogAwards from "../../components/LongDogAwards";

const KNOWN_ESTATE_VENDORS = [
  { match: 'cantina del conte', name: 'Cantina del Conte', slug: 'cantina-del-conte', vendorType: 'international' },
  { match: 'dogliotti', name: 'Dogliotti 1870', slug: 'dogliotti-1870', vendorType: 'international' },
  { match: 'giuliani', name: 'Giuliani Vini', slug: 'giulianivini', vendorType: 'international' },
  { match: 'bruno andreu', name: 'Bruno Andreu', slug: 'bruno-andreu', vendorType: 'international' },
  { match: 'maison dobb', name: 'Maison Dobbé Cognac', slug: 'maison-dobbe', vendorType: 'international' },
  { match: 'dobbe', name: 'Maison Dobbé Cognac', slug: 'maison-dobbe', vendorType: 'international' },
  { match: 'dobbé', name: 'Maison Dobbé Cognac', slug: 'maison-dobbe', vendorType: 'international' },
  { match: 'tesselaarsdal', name: 'Tesselaarsdal Wines', slug: 'tesselaarsdal-wines', vendorType: 'local' },
  { match: 'long dog', name: 'Long Dog Wines', slug: 'long-dog-wines', vendorType: 'local' },
];

const WINE_VENDOR_KEYWORDS = [
  'cantina del conte',
  'dogliotti',
  'tesselaarsdal',
  'bruno andreu',
  'giuliani',
  'long dog',
];

const resolveVendorLinkInfo = (product) => {
  if (!product) return null;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  if (product.estateSlug) {
    const path = `/estate/${product.estateSlug}`;
    return {
      isEstate: true,
      name: product.estateName || product.storeName || product.brand || 'Partner Wine Estate',
      path,
      fullUrl: `${origin}${path}`,
    };
  }

  if (product.vendorUrl && String(product.vendorUrl).startsWith('/estate/')) {
    const path = String(product.vendorUrl);
    return {
      isEstate: true,
      name: product.estateName || product.storeName || product.brand || 'Partner Wine Estate',
      path,
      fullUrl: `${origin}${path}`,
    };
  }

  const haystack = `${product.storeName || ''} ${product.brand || ''} ${product.name || ''} ${product.fullName || ''}`.toLowerCase();
  const matchedEstate = KNOWN_ESTATE_VENDORS.find((v) => haystack.includes(v.match));
  if (matchedEstate) {
    const path = `/estate/${matchedEstate.slug}`;
    return {
      isEstate: true,
      name: product.storeName && product.storeName !== 'The Grand Store' ? product.storeName : matchedEstate.name,
      path,
      fullUrl: `${origin}${path}`,
    };
  }

  if (product.vendorId || (product.storeId && product.storeId !== 'admin')) {
    const storeId = product.storeId || product.vendorId;
    const path = product.vendorUrl || `/store/${storeId}`;
    return {
      isEstate: false,
      name: product.storeName || product.brand || 'Partner Vendor',
      path,
      fullUrl: `${origin}${path}`,
    };
  }

  const path = '/store/admin';
  return {
    isEstate: false,
    name: product.storeName || 'The Grand Store',
    path,
    fullUrl: `${origin}${path}`,
  };
};

const preparedVendorImages = {
  '/uploads/images-1787292711461.png': '/assets/products/vendor/whisky-tona-full.png',
};

const resolveImageUrl = (src) => {
  if (!src) return '';
  const normalizedSrc = String(src).replace(/\\/g, '/');
  
  const prepared = Object.entries(preparedVendorImages)
    .find(([uploadPath]) => normalizedSrc.includes(uploadPath))?.[1];
  if (prepared) return prepared;
  
  if (normalizedSrc.startsWith('http://') || normalizedSrc.startsWith('https://')) {
    return normalizedSrc;
  }
  
  if (normalizedSrc.includes('uploads/')) {
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5015';
    const cleanPath = normalizedSrc.substring(normalizedSrc.indexOf('uploads/'));
    return `${apiUrl.replace(/\/$/, '')}/${cleanPath}`;
  }
  
  return normalizedSrc;
};

const getProductCategory = (p) => {
  if (!p) return "Collection";
  const cat = p.category || p.type || "Wine & spirits";
  const sub = (p.subcategory || "").toLowerCase();
  const name = (p.name || "").toLowerCase();
  if (
    sub === "baijiu" ||
    sub.includes("baijiu") ||
    name.includes("baijiu") ||
    (cat.toLowerCase() === "spirits" && name.includes("moutai"))
  ) {
    return "Baijiu";
  }
  if (cat.toLowerCase() === "baijiu & sake") {
    if (sub.includes("sake") || name.includes("sake")) return "Sake";
    return "Baijiu";
  }
  return cat;
};

export default function ProductPage({ onAdd, onWish, compareItems, onNotify }) {
  const navigate = useNavigate();
  const { products, loading: productsLoading } = useProducts();
  const { slug } = useParams();
  const { currency, country_name, country_code } = useGeoLocation();

  const [directProduct, setDirectProduct] = useState(null);
  const [directLoading, setDirectLoading] = useState(false);
  const [fetchAttempted, setFetchAttempted] = useState(false);

  const matchedProduct = products.find(
    (item) =>
      item.slug === slug ||
      item.id === slug ||
      item.id === Number(slug) ||
      item._id === slug
  );

  const product = matchedProduct || directProduct;
  const { isWishlisted } = useWishlist();
  const wishlisted = product ? isWishlisted(product) : false;
  const [selectedImage, setSelectedImage] = useState(resolveImageUrl(product?.image ?? ""));
  const [quantity, setQuantity] = useState(1);
  const [selectedOption, setSelectedOption] = useState(
    product?.options?.[0] ?? "Pack of 1",
  );

  useEffect(() => {
    if (matchedProduct) return;
    if (!slug) return;

    let cancelled = false;
    const fetchDirect = async () => {
      setDirectLoading(true);
      try {
        const res = await api.get(`/products/slugs/${encodeURIComponent(slug)}`);
        const item = res.data?.data || res.data;
        if (!cancelled && item && (item.name || item._id)) {
          setDirectProduct(item);
        }
      } catch (err) {
        try {
          const resId = await api.get(`/products/${encodeURIComponent(slug)}`);
          const item = resId.data?.data || resId.data;
          if (!cancelled && item && (item.name || item._id)) {
            setDirectProduct(item);
          }
        } catch (e) {}
      } finally {
        if (!cancelled) {
          setDirectLoading(false);
          setFetchAttempted(true);
        }
      }
    };

    fetchDirect();
    return () => {
      cancelled = true;
    };
  }, [slug, matchedProduct]);

  // For zooming/gallery
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState("50% 50%");
  const [showCertificate, setShowCertificate] = useState(false);
  const [purchaseUnit, setPurchaseUnit] = useState('bottle'); // 'bottle' | 'case6' | 'case12' (Dynamic Case of Bottle Selector)

  const [reviews, setReviews] = useState([]);
  const [reviewSummary, setReviewSummary] = useState({ averageRating: 0, reviewCount: 0 });
  const [expertReview, setExpertReview] = useState(null);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [intlCaseDiscountPct, setIntlCaseDiscountPct] = useState(3);

  useEffect(() => {
    let active = true;
    api.get('/settings/public')
      .then((res) => {
        if (active && res.data && res.data.internationalCaseDiscountPct !== undefined) {
          setIntlCaseDiscountPct(Math.min(90, Math.max(0, Number(res.data.internationalCaseDiscountPct) || 0)));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!product) return;
    setSelectedImage(resolveImageUrl(product.image));
    setQuantity(1);
    setPurchaseUnit('bottle');
    setSelectedOption(product.options?.[0] ?? "Pack of 1");
    setIsZoomed(false);
    setZoomOrigin("50% 50%");

    document.title = `${product.fullName || product.name} — The Grand Store`;
    window.scrollTo({ top: 0, behavior: "auto" });
    return () => {
      document.title = "The Grand Store — Luxury Wines & Spirits";
    };
  }, [product]);

  useEffect(() => {
    if (!product) return undefined;

    let cancelled = false;
    const publicProductId = product.id || product._id;
    const databaseProductId = product._id || product.id;

    setReviews([]);
    setReviewSummary({ averageRating: 0, reviewCount: 0 });
    setExpertReview(null);

    const loadSocialProof = async () => {
      const [reviewResult, expertResult] = await Promise.allSettled([
        api.get(`/social-proof/reviews/product/${encodeURIComponent(publicProductId)}`),
        api.get(`/social-proof/expert-reviews/${encodeURIComponent(databaseProductId)}`),
      ]);

      if (cancelled) return;

      if (reviewResult.status === 'fulfilled' && reviewResult.value.data?.success) {
        const payload = reviewResult.value.data;
        setReviews(Array.isArray(payload.data) ? payload.data : []);
        setReviewSummary({
          averageRating: Number(payload.averageRating) || 0,
          reviewCount: Number(payload.count) || 0,
        });
      } else if (reviewResult.status === 'rejected') {
        console.error('Failed to load product reviews:', reviewResult.reason);
      }

      if (expertResult.status === 'fulfilled' && expertResult.value.data?.success) {
        const expertReviews = expertResult.value.data.data;
        setExpertReview(Array.isArray(expertReviews) ? expertReviews[0] || null : null);
      } else if (expertResult.status === 'rejected') {
        console.error('Failed to load expert review:', expertResult.reason);
      }
    };

    loadSocialProof();
    return () => {
      cancelled = true;
    };
  }, [product?.id, product?._id]);

  if (productsLoading || directLoading || (!product && !fetchAttempted)) {
    return (
      <div className="min-h-screen bg-[#0d0907] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-2 border-amber-500/30 border-t-amber-500 rounded-full animate-spin" />
          <p className="text-sm tracking-widest uppercase text-amber-200/60 font-serif">Loading Vintage...</p>
        </div>
      </div>
    );
  }

  if (!product) return <Navigate to="/shop" replace />;

  const gallery = [...new Set(
    [product.image, ...(product.gallery || [])].filter(Boolean).map(resolveImageUrl)
  )].slice(0, 5);
  const selectedImageIndex = Math.max(0, gallery.indexOf(selectedImage));
  const selectAdjacentImage = (direction) => {
    if (gallery.length < 2) return;
    const nextIndex = (selectedImageIndex + direction + gallery.length) % gallery.length;
    setSelectedImage(gallery[nextIndex]);
  };
  const relatedProducts = products
    .filter((item) => item.id !== product.id)
    .slice(0, 4);
  const detailEntries = product.details ? Object.entries(product.details) : [];
  const identity = getProductIdentity(product);
  const shippingInfo = product.shipping || {};
  const pkgWeight = shippingInfo.weight_kg || product.weight_kg;
  const pkgLength = shippingInfo.length_cm || product.length_cm;
  const pkgWidth = shippingInfo.width_cm || product.width_cm;
  const pkgHeight = shippingInfo.height_cm || product.height_cm;
  const pkgBox = shippingInfo.box_type || product.box_type;

  const isWineOrChampagne = /champagne|wine|sparkling|prosecco|cava/i.test(
    `${product.category || ''} ${product.type || ''} ${product.name || ''}`
  );
  const isWine = isWineOrChampagne;
  const isSpirits = /whisky|whiskey|cognac|brandy|vodka|gin|rum|tequila/i.test(
    `${product.category || ''} ${product.type || ''} ${product.name || ''}`
  );
  const isCigar = isCigarProduct(product);
  const vendorLinkInfo = resolveVendorLinkInfo(product);

  const isLongDogProduct = Boolean(
    (product?.brand && /long\s*dog/i.test(product.brand)) ||
    (product?.name && /long\s*dog/i.test(product.name)) ||
    (product?.storeName && /long\s*dog/i.test(product.storeName)) ||
    product?.vendorId === '6af46e02e813edbc5d47f014' ||
    product?.storeId === '6af46e02e813edbc5d47f014' ||
    product?.estateSlug === 'long-dog-wines'
  );

  const isWineVendorProduct = (() => {
    if (!product) return false;
    const haystack = `${product.storeName || ''} ${product.brand || ''} ${product.name || ''} ${product.fullName || ''} ${product.estateName || ''}`.toLowerCase();
    return WINE_VENDOR_KEYWORDS.some((kw) => haystack.includes(kw)) || Boolean(product.estateSlug && isWineOrChampagne);
  })();

  const getTastingNotePdfUrl = () => {
    if (!product) return '#';
    if (product.factSheetPdf) {
      const raw = String(product.factSheetPdf).trim();
      const lower = raw.toLowerCase();
      if (!lower.includes('presentation') && !lower.includes('brochure') && !lower.includes('cantina-del-conte-tasting-notes')) {
        return raw;
      }
    }
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5015';
    const cleanApiUrl = apiUrl.replace(/\/$/, '');
    const targetId = product._id || product.id || product.slug;
    return `${cleanApiUrl}/api/products/tasting-note-pdf/${encodeURIComponent(targetId)}`;
  };

  // Case of Bottle Analysis (Section 4 of International Vendor Specification)
  // Only applies to bottle beverages (Wine, Spirits, Champagne), NOT for everyone (e.g. cigars, accessories)
  const isBottleProduct = !isCigar && (
    Boolean(identity.bottleSize || product.bottleSize || product.size) ||
    /wine|champagne|whisky|whiskey|cognac|brandy|vodka|gin|rum|tequila|liqueur|baijiu|sake|spirits/i.test(
      `${product.category || ''} ${product.type || ''} ${product.name || ''}`
    )
  );

  const defaultProductCaseBottles = Math.max(
    1,
    Number(product.bottlesPerCase || product.channelSettings?.trade?.bottlesPerCase || 6)
  );
  const bottleSize = identity.bottleSize || product.bottleSize || product.size || "750ml";
  const regBottlePrice = Number(product.price) || 0;
  const offBottlePrice = Number(product.offer_price) || 0;
  const hasBottleOffer =
    Boolean(product.offer_active) && offBottlePrice > 0 && regBottlePrice > 0 && offBottlePrice < regBottlePrice;
  const singleBottlePrice = Math.round(hasBottleOffer ? offBottlePrice : regBottlePrice);

  const vendorHaystack = `${product.storeName || ''} ${product.brand || ''} ${product.name || ''} ${product.fullName || ''}`.toLowerCase();
  const matchedEstateVendor = KNOWN_ESTATE_VENDORS.find((v) => vendorHaystack.includes(v.match));
  const isInternationalVendor = product.vendorType
    ? String(product.vendorType).trim().toLowerCase() === 'international'
    : matchedEstateVendor?.vendorType === 'international';

  const customCasePrice = Number(product.casePrice);
  const buildCaseOption = (count) => {
    const regularPrice = Math.round(singleBottlePrice * count);
    const isDefaultSize = count === defaultProductCaseBottles;
    let effectivePrice = regularPrice;

    if (isInternationalVendor) {
      if (isDefaultSize && Number.isFinite(customCasePrice) && customCasePrice > 0 && customCasePrice < regularPrice) {
        effectivePrice = customCasePrice;
      } else if (intlCaseDiscountPct > 0) {
        effectivePrice = Math.round(regularPrice * (1 - intlCaseDiscountPct / 100));
      }
    } else if (isDefaultSize && Number.isFinite(customCasePrice) && customCasePrice > 0) {
      effectivePrice = customCasePrice;
    }

    const discountAmount = isInternationalVendor ? Math.max(0, regularPrice - effectivePrice) : 0;
    const discountPct = isInternationalVendor && regularPrice > 0 && discountAmount > 0
      ? Number(((discountAmount / regularPrice) * 100).toFixed(1))
      : 0;

    return {
      bottles: count,
      configText: isDefaultSize && product.caseConfiguration ? product.caseConfiguration : `${count} × ${bottleSize} Case`,
      regularPrice,
      effectivePrice,
      discountAmount,
      discountPct,
      effectiveBottlePrice: Number((effectivePrice / count).toFixed(2)),
    };
  };

  const case6Option = buildCaseOption(6);
  const case12Option = buildCaseOption(12);
  const isCaseSelected = isBottleProduct && (purchaseUnit === 'case6' || purchaseUnit === 'case12');
  const selectedCase = purchaseUnit === 'case12' ? case12Option : case6Option;

  const bottlesPerCase = isCaseSelected ? selectedCase.bottles : defaultProductCaseBottles;
  const caseConfigText = isCaseSelected
    ? selectedCase.configText
    : (product.caseConfiguration || `${defaultProductCaseBottles} × ${bottleSize} Case`);
  const regularCasePrice = selectedCase.regularPrice;
  const singleCasePrice = selectedCase.effectivePrice;
  const caseDiscountAmount = selectedCase.discountAmount;
  const caseDiscountPct = selectedCase.discountPct;

  const activeUnitPrice = isCaseSelected ? singleCasePrice : singleBottlePrice;
  const caseEffectiveBottlePrice = selectedCase.effectiveBottlePrice;
  const activeBottlesPerSelection = isCaseSelected ? selectedCase.bottles : 1;

  const hasStockLimit = product.stock !== undefined && product.stock !== null;
  const requiredBottlesForQty = quantity * activeBottlesPerSelection;
  const isOutOfStock = product.stock === 0;
  const isInsufficientStockForSelection = hasStockLimit && Number(product.stock) > 0 && Number(product.stock) < requiredBottlesForQty;
  const canIncrementQty = !isOutOfStock && (!hasStockLimit || (quantity + 1) * activeBottlesPerSelection <= Number(product.stock));
  const canPurchaseSelection = !isOutOfStock && !isInsufficientStockForSelection;

  const selectPurchaseUnit = (nextUnit) => {
    setPurchaseUnit(nextUnit);
    if (hasStockLimit && Number(product.stock) > 0) {
      const nextBps = nextUnit === 'case12' ? 12 : nextUnit === 'case6' ? 6 : 1;
      const maxUnits = Math.max(1, Math.floor(Number(product.stock) / nextBps));
      setQuantity((q) => Math.min(q, maxUnits));
    }
  };

  const matchesDefaultCaseMeta = bottlesPerCase === defaultProductCaseBottles;

  // Dynamic Case Weight & Dimensions for Shipping Logistics Card
  const dynamicPkgWeight = isCaseSelected
    ? (matchesDefaultCaseMeta && product.caseWeight ? `${product.caseWeight} kg` : `${((pkgWeight ? Number(pkgWeight) : 1.5) * bottlesPerCase + 0.4).toFixed(2)} kg`)
    : (pkgWeight ? `${pkgWeight} kg` : '1.85 kg');

  const dynamicPkgBox = isCaseSelected
    ? `Certified Case Shipper (${bottlesPerCase} Bottles)`
    : (pkgBox || 'Standard Luxury Box');

  const dynamicPkgDims = isCaseSelected
    ? (matchesDefaultCaseMeta && product.caseDimensions?.length_cm
        ? `${product.caseDimensions.length_cm} × ${product.caseDimensions.width_cm} × ${product.caseDimensions.height_cm} cm`
        : (bottlesPerCase >= 12 ? '38 × 30 × 35 cm' : '32 × 26 × 35 cm'))
    : (pkgLength && pkgWidth && pkgHeight ? `${pkgLength} × ${pkgWidth} × ${pkgHeight} cm` : '12 × 12 × 34 cm');

  const activeCheckoutOption = isCaseSelected
    ? `Case of ${bottlesPerCase} (${caseConfigText})`
    : (selectedOption || product.options?.[0] || '750ml');

  const activeCheckoutProduct = isCaseSelected
    ? {
        ...product,
        price: singleCasePrice,
        unitPrice: singleCasePrice,
        isCase: true,
        bottlesPerCase,
        caseConfiguration: caseConfigText,
        weight_kg: parseFloat(dynamicPkgWeight),
        shipping: {
          ...(product.shipping || {}),
          box_type: dynamicPkgBox,
          weight_kg: parseFloat(dynamicPkgWeight),
          length_cm: (matchesDefaultCaseMeta && product.caseDimensions?.length_cm) || (bottlesPerCase >= 12 ? 38 : 32),
          width_cm: (matchesDefaultCaseMeta && product.caseDimensions?.width_cm) || (bottlesPerCase >= 12 ? 30 : 26),
          height_cm: (matchesDefaultCaseMeta && product.caseDimensions?.height_cm) || 35
        }
      }
    : {
        ...product,
        price: singleBottlePrice,
        unitPrice: singleBottlePrice,
      };

  const identityItems = [
    { label: "Type", value: identity.type },
    { label: "Style", value: identity.style },
    { label: "Production", value: identity.production },
    { label: "Origin", value: identity.origin },
    { label: "Age", value: identity.age },
    { label: "Bottle Size", value: identity.bottleSize || bottleSize },
    { label: "ABV", value: identity.abv },
    ...(isBottleProduct ? [
      { label: "Case Configuration", value: caseConfigText },
      { label: "Bottles Per Case", value: `${bottlesPerCase} bottles` },
    ] : []),
    { label: "Gross Weight", value: dynamicPkgWeight },
    { label: "Package Dims", value: dynamicPkgDims },
    { label: "Packaging", value: dynamicPkgBox },
  ];

  const categoryLabel = getProductCategory(product);
  const hasDistinctStyle = identity.style &&
    identity.style.trim().toLowerCase() !== categoryLabel.trim().toLowerCase();
  const taxonomySecondary = hasDistinctStyle
    ? { label: "Style", value: identity.style }
    : { label: "Origin", value: identity.origin || product.country };

  // Dynamic Product Delivery & Provenance metadata
  const fulfillmentSource = product.vendorName
    ? product.vendorName
    : product.brand
      ? `The Grand Store Vault (${product.brand} Allocation)`
      : "The Grand Store Private Cellar";

  const provenanceOrigin = identity.origin
    || product.identity?.origin
    || product.country
    || product.origin
    || "Direct Bonded Cellars";

  const packagingNote = isWineOrChampagne
    ? "Climate-stable thermal packaging with shock-proof bottle protection."
    : isCigar
      ? "Humidity-sealed protective pack maintaining optimal 69% RH freshness."
      : isSpirits
        ? "Reinforced collector-grade protective buffer for glass & luxury gift boxes."
        : "Specialized shock-absorbing luxury bottle packaging.";

  const productUrl = typeof window === "undefined" ? "" : window.location.href;
  const encodedUrl = encodeURIComponent(productUrl);
  const encodedTitle = encodeURIComponent(product.fullName || product.name);

  const handleZoomMove = (event) => {
    // Keep function to avoid undefined reference if used in JSX, but we will remove it from JSX
  };

  const shareProduct = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      if (onNotify) onNotify("Product link copied");
    } catch {
      if (onNotify) onNotify("Share link ready in your address bar");
    }
  };

  // Format price
  const formattedPrice = Number(product.price).toFixed(2);

  // Define Product & Breadcrumb Schema for SEO (@graph format)
  const productCanonicalUrl = `https://grandstoreglobal.com/product/${product.slug || product._id}`;
  const categoryCanonicalUrl = `https://grandstoreglobal.com/shop?category=${encodeURIComponent(categoryLabel)}`;

  const productSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${productCanonicalUrl}#product`,
        name: product.fullName || product.name,
        image: resolveImageUrl(product.image),
        description:
          product.description || `Buy ${product.name} at The Grand Store.`,
        sku: product.sku || product._id,
        brand: {
          "@type": "Brand",
          name: product.brand || "The Grand Store",
        },
        offers: {
          "@type": "Offer",
          url: productCanonicalUrl,
          priceCurrency: currency || "ZAR",
          price: product.price,
          priceValidUntil: new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0],
          availability:
            product.stock === 0
              ? "https://schema.org/OutOfStock"
              : "https://schema.org/InStock",
          itemCondition: "https://schema.org/NewCondition",
          seller: {
            "@type": "Organization",
            name: "The Grand Store",
          },
        },
        ...(reviewSummary?.reviewCount > 0
          ? {
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: Number(reviewSummary.averageRating).toFixed(1),
                reviewCount: reviewSummary.reviewCount,
                bestRating: "5",
                worstRating: "1",
              },
            }
          : {}),
        additionalProperty: identityItems
          .filter((item) => item.value)
          .map((item) => ({
            "@type": "PropertyValue",
            name: item.label,
            value: item.value,
          })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: "https://grandstoreglobal.com",
          },
          {
            "@type": "ListItem",
            position: 2,
            name: categoryLabel,
            item: categoryCanonicalUrl,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: product.fullName || product.name,
            item: productCanonicalUrl,
          },
        ],
      },
    ],
  };

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#0a0907] px-4 pb-10 pt-5 text-[#eee8dd] sm:px-6 sm:pb-12 sm:pt-8 md:px-8 lg:px-12 font-sans">
      <SEO
        title={product.fullName || product.name}
        description={
          product.description?.substring(0, 160) ||
          `Buy ${product.name} at The Grand Store.`
        }
        image={resolveImageUrl(product.image)}
        url={`/product/${product.slug || product._id}`}
        type="product"
        schema={productSchema}
      />
      {/* Top Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="mx-auto mb-4 flex max-w-7xl items-center gap-3 overflow-x-auto whitespace-nowrap pb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#918a7f] sm:mb-3 sm:text-sm">
        <Link to="/" className="hover:text-gold-gradient transition-colors cursor-pointer shrink-0">
          Home
        </Link>
        <span className="shrink-0 text-white/30">/</span>
        <Link
          to={`/shop?category=${encodeURIComponent(categoryLabel)}`}
          className="max-w-[34vw] truncate hover:text-gold-gradient transition-colors cursor-pointer sm:max-w-none shrink-0"
        >
          {categoryLabel}
        </Link>
        {product.brand && (
          <>
            <span className="shrink-0 text-white/30">/</span>
            <Link
              to={`/shop?brand=${encodeURIComponent(product.brand)}`}
              className="max-w-[34vw] truncate hover:text-gold-gradient transition-colors cursor-pointer sm:max-w-none shrink-0"
            >
              {product.brand}
            </Link>
          </>
        )}
        <span className="shrink-0 text-white/30">/</span>
        <span className="inline-block max-w-[42vw] truncate align-middle font-bold text-[#eee8dd] sm:max-w-[30vw]">
          {product.name}
        </span>
      </nav>

      {/* Main Detail Section (Split Layout) */}
      <section className="mx-auto mb-12 grid max-w-7xl grid-cols-1 gap-6 sm:gap-8 lg:mb-16 lg:grid-cols-2 lg:gap-12">
        {/* Left: Floating Image */}
        <div className="flex min-w-0 flex-col items-center">
          <div className="group relative flex h-[clamp(320px,112vw,480px)] w-full max-w-lg items-center justify-center overflow-hidden sm:h-auto sm:aspect-[4/5]">
            {/* Image Drop Shadow for floating effect */}
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-3/4 h-8 bg-black/80 blur-2xl rounded-[100%] pointer-events-none"></div>

            <img
              src={selectedImage}
              alt={product.fullName || product.name}
              className="relative z-10 max-w-full max-h-full object-contain"
            />

            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => selectAdjacentImage(-1)}
                  className="absolute left-2 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:border-[#c9a35b] hover:text-[#c9a35b] sm:left-4"
                  aria-label="Previous product image"
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  type="button"
                  onClick={() => selectAdjacentImage(1)}
                  className="absolute right-2 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:border-[#c9a35b] hover:text-[#c9a35b] sm:right-4"
                  aria-label="Next product image"
                >
                  <ChevronRight size={22} />
                </button>
                <span className="absolute bottom-3 right-3 z-20 rounded-full bg-black/75 px-3 py-1 text-[10px] font-bold tracking-widest text-white/70">
                  {selectedImageIndex + 1}/{gallery.length}
                </span>
              </>
            )}
          </div>

          {/* Thumbnails underneath */}
          {gallery.length > 1 && (
            <div className="mt-4 flex w-full max-w-lg snap-x gap-3 overflow-x-auto pb-2 sm:mt-8 sm:justify-center sm:gap-4">
              {gallery.map((img) => (
                <button
                  key={img}
                  className={`flex h-16 w-16 shrink-0 snap-start items-center justify-center rounded-lg border p-1 transition-all md:h-20 md:w-20 ${selectedImage === img ? "border-[#c9a35b] bg-white/5" : "border-transparent hover:border-white/10"}`}
                  onClick={() => setSelectedImage(img)}
                >
                  <img
                    src={img}
                    alt="Thumbnail"
                    className="max-w-full max-h-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}

          {/* Desktop Description to fill space */}
          <div className="hidden lg:block w-full max-w-lg mt-12 self-center text-left">
            <div className="border-t border-[#c9a35b]/20 pt-8">
              <h3 className="text-xl font-serif text-[#eee8dd] mb-6">About this {categoryLabel.toLowerCase()}</h3>
              <div className="space-y-6 break-words text-base leading-relaxed text-[#aaa195]">
                <p>{product.description}</p>
                {product.tastingNotes && product.tastingNotes.length > 0 && (
                  <div className="mt-6 border-t border-white/5 pt-6">
                    <strong className="block text-[#d8b76d] mb-3 font-serif text-lg tracking-wide">
                      Tasting Notes
                    </strong>
                    <ul className="list-disc pl-5 space-y-2 marker:text-[#c9a35b]">
                      {product.tastingNotes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Product Info */}
        <div className="flex min-w-0 flex-col justify-center">
          <TrustBadges
            badges={product.badges || ["GRAND_STORE_CHOICE"]}
            className="mb-4"
          />

          <div className="mb-4 flex flex-wrap gap-2" aria-label="Product classification">
            <Link
              to={`/shop?category=${encodeURIComponent(categoryLabel)}`}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-3 py-2 text-xs uppercase tracking-[0.1em] text-[#918a7f] transition-all hover:border-[#c9a35b]/40 hover:text-[#eee8dd]"
            >
              Category
              <strong className="font-semibold text-[#eee8dd]">{categoryLabel}</strong>
            </Link>
            {taxonomySecondary.value && (
              <Link
                to={`/shop?subcategory=${encodeURIComponent(taxonomySecondary.value)}`}
                className="inline-flex items-center gap-2 rounded-full border border-[#c9a35b]/25 bg-[#c9a35b]/[0.06] px-3 py-2 text-xs uppercase tracking-[0.1em] text-[#918a7f] transition-all hover:border-[#c9a35b]/60 hover:text-[#e1bd70]"
              >
                {taxonomySecondary.label}
                <strong className="font-semibold text-[#e1bd70]">{taxonomySecondary.value}</strong>
              </Link>
            )}
          </div>

          <h1 className="mb-4 break-words font-serif text-[clamp(2rem,10vw,3rem)] leading-[1.08] text-[#eee8dd] md:text-5xl lg:text-[54px]">
            {product.fullName || product.name}
          </h1>

          <div className="mb-5 text-xs font-semibold uppercase tracking-[0.12em] text-[#918a7f] sm:text-sm">
            SKU: {String(product.id).substring(0, 10).toUpperCase()}
          </div>

          <div className="mb-7 overflow-hidden border-y border-[#c9a35b]/25 bg-gradient-to-r from-[#14120e] to-[#0d0c0a] sm:mb-8 lg:grid lg:grid-cols-[minmax(0,1fr)_230px]">
            <div className="min-w-0 px-5 py-5 sm:px-6 sm:py-6">
              {isCigar ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="m-0 flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.14em] text-[#aaa195]">
                      <span className="h-4 w-0.5 bg-[#c9a35b]" aria-hidden="true" />
                      Pricing & Availability
                    </p>
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#c9a35b]/40 bg-[#c9a35b]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.09em] text-[#e1bd70]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#e1bd70]" aria-hidden="true" />
                      Official Quotation
                    </span>
                  </div>

                  <div className="mt-4 min-w-0">
                    <div className="font-serif text-[clamp(1.5rem,5vw,2.2rem)] font-semibold leading-tight text-[#e1bd70]">
                      Price Available on Quotation
                    </div>
                  </div>

                  <p className="mt-4 border-t border-white/[0.08] pt-3 text-xs leading-relaxed text-[#837b70]">
                    Direct humidor allocation <span className="mx-2 text-[#c9a35b]/60">•</span> Request official pricing and packaging options below
                  </p>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="m-0 flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.14em] text-[#aaa195]">
                      <span className="h-4 w-0.5 bg-[#c9a35b]" aria-hidden="true" />
                      Price
                    </p>
                    <span
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.09em] ${
                        product.stock > 0 || product.stock === undefined
                          ? "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-400"
                          : "border-red-400/25 bg-red-400/[0.07] text-red-400"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                      {product.stock > 0 || product.stock === undefined ? "In stock" : "Out of stock"}
                    </span>
                  </div>

                  <div className="mt-4 min-w-0 flex flex-wrap items-baseline gap-3">
                    <div className="text-[clamp(2rem,10vw,3rem)] font-semibold leading-none text-[#e1bd70]">
                      <Price amount={activeUnitPrice * quantity} presentation="product" />
                    </div>
                    {!isCaseSelected && hasBottleOffer && (
                      <del className="text-base sm:text-lg font-mono text-white/40">
                        <Price amount={regBottlePrice * quantity} presentation="badge" />
                      </del>
                    )}
                    {isCaseSelected && caseDiscountAmount > 0 && (
                      <del className="text-base sm:text-lg font-mono text-white/40">
                        <Price amount={regularCasePrice * quantity} presentation="badge" />
                      </del>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 px-2.5 py-1 text-xs font-mono text-[var(--color-gold)] font-medium">
                      Incl. 15% VAT
                    </span>
                    {isCaseSelected && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 text-xs font-mono text-emerald-400 font-medium">
                        📦 Case of {bottlesPerCase}{caseDiscountPct > 0 ? ` · Save ${caseDiscountPct}%` : ''}
                      </span>
                    )}
                  </div>

                  {isBottleProduct && (
                    <div className="mt-2 text-xs font-mono text-[#c9a35b]">
                      {isCaseSelected ? (
                        <span>
                          <Price amount={caseEffectiveBottlePrice} presentation="badge" /> per bottle <span className="text-white/40">•</span> {caseConfigText}
                          {caseDiscountAmount > 0 && (
                            <>
                              {' '}<span className="text-white/40">•</span>{' '}
                              <span className="text-emerald-400">
                                Save <Price amount={caseDiscountAmount * quantity} presentation="badge" />
                              </span>
                            </>
                          )}
                        </span>
                      ) : (
                        <span>
                          Single bottle price <span className="text-white/40">•</span>{' '}
                          {case6Option.discountPct > 0
                            ? `${isWine ? 'Case of 6' : 'Case of 6 & Case of 12'} available below (${case6Option.discountPct}% off)`
                            : `${isWine ? 'Case of 6' : 'Case of 6 & Case of 12'} available below`}
                        </span>
                      )}
                    </div>
                  )}

                  <p className="mt-4 border-t border-white/[0.08] pt-3 text-xs leading-relaxed text-[#837b70]">
                    15% South African VAT Included <span className="mx-2 text-[#c9a35b]/60">•</span> Delivery calculated at checkout
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowCertificate(true)}
              className="group flex w-full min-w-0 items-center justify-start gap-3 border-t border-[#c9a35b]/20 bg-[#c9a35b]/[0.045] px-5 py-3.5 text-left transition-colors hover:bg-[#c9a35b]/[0.09] sm:px-6 lg:flex-col lg:justify-center lg:border-l lg:border-t-0 lg:px-5 lg:py-5 lg:text-center"
              title="Click to view our 100% Satisfaction Guarantee"
              aria-label="View the Grandstore 100% satisfaction guarantee"
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center sm:h-14 sm:w-14 lg:h-16 lg:w-16" aria-hidden="true">
                <img
                  src="/grandstore-badge.png"
                  alt=""
                  className="!h-full !w-full max-w-none object-contain transition-transform duration-300 group-hover:scale-105"
                />
              </span>
              <span className="min-w-0 flex-1 lg:flex-none">
                <strong className="block break-words text-xs uppercase tracking-[0.08em] text-[#e1bd70]">
                  Grandstore guarantee
                </strong>
                <span className="mt-1.5 block break-words text-[11px] leading-relaxed text-[#918a7f]">
                  Shop with our 100% satisfaction promise
                </span>
              </span>
              <span className="shrink-0 text-lg text-[#c9a35b] transition-transform group-hover:translate-x-1 lg:hidden" aria-hidden="true">
                →
              </span>
            </button>
          </div>

          {/* Vendor / Join Wine Farm Estate Direct URL */}
          {vendorLinkInfo && (
            <Link
              to={vendorLinkInfo.path}
              className="group mb-7 flex items-center justify-between gap-4 border border-[#c9a35b]/30 bg-gradient-to-r from-[#15120d] to-[#0d0c09] px-5 py-3.5 transition-all hover:border-[#c9a35b]/70 hover:bg-[#1a1610] sm:mb-8"
              title={`Visit ${vendorLinkInfo.name}`}
            >
              <div className="min-w-0 flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#c9a35b]/35 bg-[#c9a35b]/10 text-[#e1bd70]">
                  <Link2 size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#918a7f]">
                    {vendorLinkInfo.isEstate ? 'Join Wine Farm · Estate Vendor' : 'Official Storefront'}
                  </p>
                  <p className="mt-0.5 truncate font-serif text-sm font-semibold text-[#eee8dd] transition-colors group-hover:text-[#e1bd70]">
                    {vendorLinkInfo.name}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[#c9a35b]/85 transition-colors group-hover:text-[#e1bd70]">
                    {vendorLinkInfo.fullUrl}
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#c9a35b]/35 bg-[#c9a35b]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#e1bd70] transition-all group-hover:bg-[#c9a35b] group-hover:text-[#0b0a08]">
                <span className="hidden sm:inline">{vendorLinkInfo.isEstate ? 'Visit Estate' : 'Visit Store'}</span>
                <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          )}

          {/* Bottle identity — the key facts customers need at a glance. */}
          <div className="mb-8 border border-[#c9a35b]/25 bg-[#11100d] p-5 sm:p-6">
            <div className="mb-5 flex flex-col items-start gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#918a7f]">
                  At a glance
                </p>
                <h2 className="mt-2 font-serif text-xl text-[#eee8dd]">{isCigar ? "Cigar identity" : "Bottle identity"}</h2>
              </div>
              <span className="rounded-full border border-[#c9a35b]/35 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.1em] text-[#e1bd70]">
                {product.brand || "The Grand Store"}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-3">
              {identityItems.map((item) => (
                <div className="min-w-0" key={item.label}>
                  <dt className="mb-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#918a7f]">
                    {item.label}
                  </dt>
                  <dd className={`break-words text-base font-medium leading-snug ${item.value ? "text-[#eee8dd]" : "text-[#686158]"}`}>
                    {item.value || "Not stated"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* View Tasting Note Button (Wine Vendors Only) */}
          {isWineVendorProduct && (
            <div className="mb-6">
              <a
                href={getTastingNotePdfUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openTastingNotePdf(product);
                }}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2.5 rounded-lg border border-[#c9a35b] bg-[#c9a35b]/10 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-[#e1bd70] transition-all hover:bg-[#c9a35b] hover:text-black shadow-sm cursor-pointer"
              >
                <FileText size={15} />
                <span>View Tasting Note</span>
              </a>
            </div>
          )}

          {/* Pack size Selector — Clean Norman Goodfellows Style */}
          {isBottleProduct && (
            <div className="mb-6">
              <label className="block text-xs font-semibold text-[#918a7f] uppercase tracking-[0.1em] mb-2.5">
                Pack size
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Single Bottle */}
                <button
                  type="button"
                  onClick={() => selectPurchaseUnit('bottle')}
                  className={`px-6 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border ${
                    purchaseUnit === 'bottle'
                      ? 'bg-[#c9a35b] border-[#c9a35b] text-black shadow-[0_0_15px_rgba(201,163,91,0.35)]'
                      : 'bg-black/40 border-white/20 text-[#eee8dd] hover:border-[#c9a35b]/60 hover:text-white'
                  }`}
                >
                  Single
                </button>

                {/* Case Options (Strictly Case of 6 for Wine, or available cases for other beverages) */}
                {(isWine
                  ? [{ unit: 'case6', opt: case6Option, label: 'Case of 6' }]
                  : [
                      { unit: 'case6', opt: case6Option, label: 'Case of 6' },
                      { unit: 'case12', opt: case12Option, label: 'Case of 12' },
                    ]
                ).map(({ unit, opt, label }) => {
                  const isActive = purchaseUnit === unit;
                  const lowStockForCase = hasStockLimit && Number(product.stock) > 0 && Number(product.stock) < opt.bottles;
                  return (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => selectPurchaseUnit(unit)}
                      disabled={lowStockForCase}
                      className={`px-6 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer border flex items-center gap-2 ${
                        lowStockForCase
                          ? 'opacity-40 cursor-not-allowed border-white/10 text-white/40'
                          : isActive
                          ? 'bg-[#c9a35b] border-[#c9a35b] text-black shadow-[0_0_15px_rgba(201,163,91,0.35)]'
                          : 'bg-black/40 border-white/20 text-[#eee8dd] hover:border-[#c9a35b]/60 hover:text-white'
                      }`}
                    >
                      <span>{label}</span>
                      {opt.discountPct > 0 && (
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                            isActive
                              ? 'bg-black/20 text-black font-semibold'
                              : 'bg-emerald-950/80 text-emerald-400 border border-emerald-500/30'
                          }`}
                        >
                          Save {opt.discountPct}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Select Options */}
          {product.options && product.options.length > 1 && (
            <div className="mb-6">
              <label className="mb-3 block text-xs font-semibold uppercase tracking-[0.1em] text-[#918a7f]">
                Options
              </label>
              <select
                className="w-full bg-transparent border border-white/20 text-[#eee8dd] p-3 focus:border-[#c9a35b] outline-none transition-colors"
                value={selectedOption}
                onChange={(e) => setSelectedOption(e.target.value)}
              >
                {product.options.map((option) => (
                  <option className="bg-[#0a0907]" value={option} key={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Action Row */}
          {isCigar ? (
            <div className="mb-6 flex flex-col sm:flex-row items-stretch gap-3">
              <button
                className="flex-1 min-h-[54px] px-8 flex items-center justify-center gap-3 border border-[#c9a35b] bg-[#c9a35b] text-[#0b0a08] text-xs font-bold uppercase tracking-[0.14em] transition-all duration-200 hover:bg-[#dfbd72] hover:shadow-[0_0_20px_rgba(201,163,91,0.4)] cursor-pointer"
                type="button"
                onClick={() => {
                  window.location.href = getCigarQuotationMailto(product);
                }}
              >
                <Mail size={18} />
                <span>Send a Quotation</span>
              </button>

              <button
                className={`flex h-[54px] w-[54px] shrink-0 items-center justify-center border transition-colors ${wishlisted ? "border-[#c9a35b] text-gold-gradient" : "border-white/20 text-[#918a7f] hover:border-white/50 hover:text-white"}`}
                type="button"
                onClick={() => onWish && onWish(product)}
                title="Add to wishlist"
              >
                <Heart size={18} fill={wishlisted ? "currentColor" : "none"} />
              </button>
            </div>
          ) : (
            <div className="mb-6 grid grid-cols-[minmax(0,1fr)_52px] items-stretch gap-3 sm:flex sm:flex-wrap sm:gap-4">
              {/* Quantity Selector */}
              <div className={`order-1 flex h-[52px] w-full items-center border border-white/20 sm:w-auto ${!canPurchaseSelection ? 'opacity-50 pointer-events-none' : ''}`}>
                <button
                  type="button"
                  className="w-12 h-full flex items-center justify-center text-[#918a7f] hover:text-gold-gradient transition-colors"
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  disabled={!canPurchaseSelection}
                >
                  <Minus size={14} />
                </button>
                <span className="min-w-8 flex-1 text-center text-sm font-semibold sm:w-8 sm:flex-none">
                  {quantity}
                </span>
                <button
                  type="button"
                  className="w-12 h-full flex items-center justify-center text-[#918a7f] hover:text-gold-gradient transition-colors disabled:opacity-40"
                  onClick={() => setQuantity((value) => value + 1)}
                  disabled={!canIncrementQty}
                >
                  <Plus size={14} />
                </button>
              </div>

              <button
                className={`order-3 col-span-2 h-[52px] w-full min-w-0 border border-[#eee8dd] bg-transparent text-xs font-bold uppercase tracking-[0.12em] text-[#eee8dd] sm:order-2 sm:flex-1 sm:min-w-[140px] ${!canPurchaseSelection ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-white/5 transition-colors'}`}
                type="button"
                onClick={() => {
                  if (!canPurchaseSelection || !onAdd) return;
                  onAdd(activeCheckoutProduct, quantity, activeCheckoutOption);
                }}
                disabled={!canPurchaseSelection}
              >
                {isOutOfStock
                  ? 'Out of Stock'
                  : isInsufficientStockForSelection
                  ? `Only ${product.stock} Bottles Left`
                  : isCaseSelected
                  ? `Add Case of ${bottlesPerCase} to Cart (${quantity})`
                  : 'Add To Cart'}
              </button>

              <button
                className={`order-4 col-span-2 h-[52px] w-full min-w-0 border border-[#222] bg-[#222] text-xs font-bold uppercase tracking-[0.12em] text-[#eee8dd] sm:order-3 sm:flex-1 sm:min-w-[140px] ${!canPurchaseSelection ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-[#333] transition-colors'}`}
                type="button"
                onClick={() => {
                  if (canPurchaseSelection) {
                    if (onAdd) {
                      onAdd(activeCheckoutProduct, quantity, activeCheckoutOption, false);
                    }
                    const isIntl = (activeCheckoutProduct?.country && !['south africa', 'za', 'rsa'].includes(activeCheckoutProduct.country.toLowerCase().trim())) || (product?.country && !['south africa', 'za', 'rsa'].includes(product.country.toLowerCase().trim()));
                    const targetCountry = (activeCheckoutProduct?.country || product?.country) ? `&country=${encodeURIComponent(activeCheckoutProduct?.country || product?.country)}` : '';
                    navigate(isIntl ? `/customer/checkout?mode=international_aramex${targetCountry}` : '/customer/checkout?mode=domestic_sa');
                  }
                }}
                disabled={!canPurchaseSelection}
              >
                {isCaseSelected ? `Buy Case (${bottlesPerCase} Btls)` : 'Buy Now'}
              </button>

              <button
                className={`order-2 flex h-[52px] w-[52px] items-center justify-center border transition-colors sm:order-4 ${wishlisted ? "border-[#c9a35b] text-gold-gradient" : "border-white/20 text-[#918a7f] hover:border-white/50 hover:text-white"}`}
                type="button"
                onClick={() => onWish && onWish(product)}
              >
                <Heart size={18} fill={wishlisted ? "currentColor" : "none"} />
              </button>
            </div>
          )}

          {/* Long Dog Certified Awards & Medals Showcase Strip */}
          {isLongDogProduct && <LongDogAwards variant="product" />}

          {/* South Africa Legal Drinking Warning Banner */}
          <div className="w-full bg-[#0a0a0a] border border-white/10 p-3 sm:p-4 flex flex-col xl:flex-row items-center justify-center gap-4 xl:gap-6 mb-8 rounded">
            <a href="https://www.aware.org.za/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 sm:gap-4 shrink-0 hover:opacity-80 transition-opacity">
              {/* #NO 18 Logo */}
              <div className="flex items-center text-[#e84c22] font-black tracking-tighter">
                <span className="text-3xl leading-none">#N</span>
                <div className="relative w-9 h-9 ml-0.5 flex items-center justify-center border-[4px] border-[#e84c22] rounded-full overflow-hidden">
                  <span className="text-sm font-black tracking-tighter">
                    18
                  </span>
                  <div className="absolute w-full h-[4px] bg-[#e84c22] rotate-[-45deg]"></div>
                </div>
              </div>

              {/* aware.org Logo */}
              <div className="flex flex-col text-white font-bold leading-none">
                <span className="text-[16px] tracking-tight flex items-center">
                  aware
                  <span className="text-[#e84c22] text-xl -mt-1 mx-[1px]">
                    !
                  </span>
                  org
                </span>
                <span className="mt-1 text-xs font-normal tracking-[0.12em] opacity-90">
                  www.aware.org.za
                </span>
              </div>
            </a>

            <div className="hidden xl:block w-px h-8 bg-white/20 shrink-0"></div>

            {/* Warning Text */}
            <div className="text-center text-xs font-bold uppercase leading-relaxed tracking-[0.1em] text-white sm:text-sm xl:text-left">
              Drink responsibly. Not for persons under the age of 18.
            </div>
          </div>

          {/* Delivery & Provenance Assurance Card */}
          <div className="mb-8 border border-white/10 bg-[#0d0c0a] p-4 sm:p-5 shadow-[0_10px_30px_rgba(0,0,0,0.35)]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-gold-gradient m-0">
                <Truck size={15} className="text-[#dfbd72]" />
                Delivery & Provenance Assurance
              </h4>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-400 bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                {product.stock > 0 ? "Ready for Dispatch" : "Allocation Order"}
              </span>
            </div>

            {/* Provenance & Fulfillment Grid */}
            <div className="mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-black/40 p-3.5 border border-white/5">
              <div className="min-w-0">
                <span className="mb-1 block text-[10px] uppercase tracking-[0.1em] text-[#918a7f]">
                  Fulfilled By
                </span>
                <span className="font-medium text-[#eee8dd] truncate block" title={fulfillmentSource}>
                  {fulfillmentSource}
                </span>
              </div>
              <div className="min-w-0">
                <span className="mb-1 block text-[10px] uppercase tracking-[0.1em] text-[#918a7f]">
                  Provenance
                </span>
                <span className="font-medium text-[#eee8dd] truncate block" title={provenanceOrigin}>
                  {provenanceOrigin}
                </span>
              </div>
              <div className="min-w-0">
                <span className="mb-1 block text-[10px] uppercase tracking-[0.1em] text-[#918a7f]">
                  Dispatch Window
                </span>
                <span className="font-medium text-[#dfbd72] flex items-center gap-1">
                  <Clock size={12} /> 24–48 Business Hours
                </span>
              </div>
            </div>

            {/* Packaging & Courier Logistics Specs */}
            <div className="mb-4 bg-[#14120e] p-3.5 border border-[#dfbd72]/20 rounded text-xs space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#dfbd72]">
                <span className="flex items-center gap-1.5">
                  <Package size={14} className="text-[#dfbd72]" /> Verified Packaging & Freight Dimensions
                </span>
                <span className="text-[10px] text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-500/20">
                  Live Courier Rate Ready
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                <div className="bg-black/40 p-2 border border-white/5">
                  <span className="text-[9px] uppercase tracking-wider text-[#918a7f] block">Box Type</span>
                  <span className="text-white font-medium truncate block">{dynamicPkgBox}</span>
                </div>
                <div className="bg-black/40 p-2 border border-white/5">
                  <span className="text-[9px] uppercase tracking-wider text-[#918a7f] block">Dimensions</span>
                  <span className="text-white font-medium">{dynamicPkgDims}</span>
                </div>
                <div className="bg-black/40 p-2 border border-white/5">
                  <span className="text-[9px] uppercase tracking-wider text-[#918a7f] block">Gross Weight</span>
                  <span className="text-[#dfbd72] font-semibold">{dynamicPkgWeight}</span>
                </div>
                <div className="bg-black/40 p-2 border border-white/5">
                  <span className="text-[9px] uppercase tracking-wider text-[#918a7f] block">Protection</span>
                  <span className={isCaseSelected ? "text-emerald-400 font-medium" : "text-rose-400 font-medium"}>
                    {isCaseSelected ? `Reinforced ${bottlesPerCase}-Bottle Cellar Shipper` : 'Fragile Glass (Insured)'}
                  </span>
                </div>
              </div>
            </div>

            {/* Courier Delivery Timelines */}
            <div className="space-y-2 border-b border-white/10 pb-4">
              <span className="block text-[10px] uppercase tracking-[0.12em] text-[#918a7f]">
                Estimated Courier Timelines
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="p-2.5 bg-black/30 border border-white/5 text-left">
                  <div className="flex items-center gap-1.5 text-white font-medium text-xs mb-0.5">
                    <Truck size={13} className="text-[#dfbd72]" /> SA Door Courier
                  </div>
                  <div className="text-[11px] text-[#eee8dd]/80 font-mono">2–4 Business Days</div>
                  <div className="text-[9px] text-[#918a7f] mt-0.5">The Courier Guy / Door-to-Door</div>
                </div>

                <div className="p-2.5 bg-black/30 border border-white/5 text-left">
                  <div className="flex items-center gap-1.5 text-white font-medium text-xs mb-0.5">
                    <Package size={13} className="text-emerald-400" /> PostNet / PUDO
                  </div>
                  <div className="text-[11px] text-[#eee8dd]/80 font-mono">2–3 Business Days</div>
                  <div className="text-[9px] text-[#918a7f] mt-0.5">Counter or 24/7 Smart Locker</div>
                </div>

                <div className="p-2.5 bg-black/30 border border-white/5 text-left">
                  <div className="flex items-center gap-1.5 text-white font-medium text-xs mb-0.5">
                    <Globe size={13} className="text-red-400" /> Aramex Worldwide
                  </div>
                  <div className="text-[11px] text-[#eee8dd]/80 font-mono">3–5 Business Days</div>
                  <div className="text-[9px] text-[#918a7f] mt-0.5">Insured Express Air Courier</div>
                </div>
              </div>
            </div>

            {/* Accurate Shipping Cost Notice */}
            <div className="pt-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#918a7f] uppercase tracking-wider text-[10px] font-semibold">
                  Shipping Cost
                </span>
                <span className="font-semibold text-gold-gradient text-xs">
                  Calculated at Checkout via Live Courier API
                </span>
              </div>
              <p className="text-[11px] text-[#918a7f] leading-relaxed m-0">
                Live rates from The Courier Guy, PostNet, and Aramex are computed at checkout based on destination address, parcel volumetric weight, and insurance value.
              </p>


            </div>
          </div>

          {/* Share Links */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#918a7f] sm:gap-6">
            <span>Share</span>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#eee8dd] transition-colors p-1"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M9 8h-3v4h3v12h5v-12h3.642l.358-4h-4v-1.667c0-.955.192-1.333 1.115-1.333h2.885v-5h-3.808c-3.596 0-5.192 1.583-5.192 4.615v3.385z" />
              </svg>
            </a>
            <a
              href={`https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#eee8dd] transition-colors p-1"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M24 4.557c-.883.392-1.832.656-2.828.775 1.017-.609 1.798-1.574 2.165-2.724-.951.564-2.005.974-3.127 1.195-.897-.957-2.178-1.555-3.594-1.555-3.179 0-5.515 2.966-4.797 6.045-4.091-.205-7.719-2.165-10.148-5.144-1.29 2.213-.669 5.108 1.523 6.574-.806-.026-1.566-.247-2.229-.616-.054 2.281 1.581 4.415 3.949 4.89-.693.188-1.452.232-2.224.084.626 1.956 2.444 3.379 4.6 3.419-2.07 1.623-4.678 2.348-7.29 2.04 2.179 1.397 4.768 2.212 7.548 2.212 9.142 0 14.307-7.721 13.995-14.646.962-.695 1.797-1.562 2.457-2.549z" />
              </svg>
            </a>
            <a
              href={`https://api.whatsapp.com/send?text=${encodedTitle}%20${encodedUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#eee8dd] transition-colors p-1"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.891-4.444 9.891-9.891 0-2.64-1.028-5.12-2.894-6.988-1.866-1.867-4.348-2.895-6.988-2.895-5.448 0-9.891 4.444-9.891 9.891 0 2.115.6 3.715 1.595 5.391l-1.082 3.953 4.077-1.059zm3.626-6.495c.27-.135 1.597-.789 1.845-.879.248-.09.429-.135.609.135.18.27.697.879.855 1.059.157.18.315.225.585.09.27-.135 1.14-.42 2.171-1.341.801-.715 1.343-1.598 1.5-1.868.157-.27.016-.416-.119-.551-.121-.121-.27-.315-.405-.473-.135-.157-.18-.27-.27-.45-.09-.18-.045-.337.023-.472.067-.135.609-1.467.855-2.008.239-.525.48-.452.609-.461.121-.009.27-.009.405-.009.135 0 .36.051.549.231.189.18.729.713.729 1.737 0 1.024.747 2.015.855 2.159.108.144 1.47 2.245 3.565 3.151.498.215.887.344 1.19.44.5.158.956.135 1.315.082.404-.06 1.242-.508 1.417-1.002.175-.494.175-.918.123-1.002-.051-.084-.196-.135-.466-.27l-2.05-1.005z" />
              </svg>
            </a>
            <button
              onClick={shareProduct}
              className="hover:text-[#eee8dd] transition-colors p-1"
              title="Copy Link"
            >
              <Link2 size={24} />
            </button>
          </div>
        </div>
      </section>

      <hr className="border-white/10 max-w-7xl mx-auto mb-10" />

      {/* Stacked Info Sections */}
      <section className="max-w-7xl mx-auto">
        {/* Description Section (Mobile/Tablet only) */}
        <div className="lg:hidden grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-10 py-8 border-t border-b border-white/10">
          <div className="md:col-span-3">
            <h3 className="text-xl font-serif text-[#eee8dd]">Description</h3>
          </div>
          <div className="md:col-span-9">
            <div className="max-w-3xl space-y-6 break-words text-base leading-relaxed text-[#aaa195]">
              <p>{product.description}</p>
              {product.tastingNotes && product.tastingNotes.length > 0 && (
                <div className="mt-6">
                  <strong className="block text-[#eee8dd] mb-2 font-serif text-lg">
                    Tasting Notes
                  </strong>
                  <ul className="list-disc pl-5 space-y-1">
                    {product.tastingNotes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Additional Info Section */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-10 py-8 border-b border-white/10">
          <div className="md:col-span-3">
            <h3 className="text-xl font-serif text-[#eee8dd]">
              Additional Info
            </h3>
          </div>
          <div className="md:col-span-9">
            <div className="grid grid-cols-2 gap-5 sm:gap-6 md:grid-cols-4">
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#918a7f]">
                  Category
                </div>
                <div className="break-words text-base font-medium">
                  {product.category || product.type || "N/A"}
                </div>
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#918a7f]">
                  Brand
                </div>
                <div className="break-words text-base font-medium">
                  {product.brand || product.name}
                </div>
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#918a7f]">
                  Origin
                </div>
                <div className="break-words text-base font-medium">
                  {identity.origin || product.country || "N/A"}
                </div>
              </div>
              {detailEntries.map(([label, value]) => (
                <div className="min-w-0 space-y-1" key={label}>
                  <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#918a7f]">
                    {label}
                  </div>
                  <div className="break-words text-base font-medium">{value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Social Proof Engine Components */}
      <section className="mx-auto my-12 max-w-7xl sm:my-16">
        {expertReview && (
          <div className="border-t border-white/10 pt-10 sm:pt-16">
            <ExpertReviewCard expertReview={expertReview} />
          </div>
        )}

        <div className="mt-12 sm:mt-16">
          <ProductQnA productId={product.id || product._id} />
        </div>

        <div className="mt-12 sm:mt-16">
          <ReviewSection
            productId={product.id || product._id}
            reviews={reviews}
            averageRating={reviewSummary.averageRating}
            reviewCount={reviewSummary.reviewCount}
          />
        </div>
      </section>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="mx-auto mt-12 max-w-7xl sm:mt-16">
          <div className="mb-7 flex flex-col items-start gap-3 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-2xl font-serif text-[#eee8dd]">
              Related Products
            </h2>
            <Link
              className="text-xs font-bold uppercase tracking-[0.12em] text-gold-gradient transition-colors hover:text-[#e1bd70]"
              to="/shop"
            >
              View More
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedProducts.map((item) => (
              <ProductCard
                product={item}
                onAdd={onAdd}
                onWish={onWish}
                isCompared={
                  compareItems &&
                  compareItems.some((productItem) => productItem.id === item.id)
                }
                key={item.id}
              />
            ))}
          </div>
        </section>
      )}

      {/* Certificate Modal */}
      {showCertificate && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-black/90 p-3 backdrop-blur-md sm:p-5 md:p-8"
          onClick={() => setShowCertificate(false)}
        >
          <div
            className="relative mx-auto my-auto flex w-full max-w-2xl animate-in flex-col items-center overflow-hidden fade-in zoom-in-95 duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowCertificate(false)}
              className="absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/75 text-white transition-colors hover:bg-black"
              title="Close Certificate"
              aria-label="Close guarantee certificate"
            >
              <X size={22} />
            </button>

            {/* Exact Image Certificate Layout */}
            <div className="w-full bg-[#1a1a1a] p-2 shadow-2xl md:p-3">
              <div className="relative flex w-full justify-center bg-white p-3 pt-14 sm:pt-5 md:p-5 lg:p-6">
                {/* Inner Gold Border */}
                <div className="relative flex min-h-[300px] w-full flex-col items-center justify-center border-[3px] border-[#d4af37] p-3 sm:p-6 md:p-8 lg:p-10">
                  {/* Corners */}
                  <CornerFlourish className="absolute top-0 left-0 w-16 md:w-20 h-16 md:h-20 text-[#e0e0e0] transform" />
                  <CornerFlourish className="absolute top-0 right-0 w-16 md:w-20 h-16 md:h-20 text-[#e0e0e0] transform scale-x-[-1]" />
                  <CornerFlourish className="absolute bottom-0 left-0 w-16 md:w-20 h-16 md:h-20 text-[#e0e0e0] transform scale-y-[-1]" />
                  <CornerFlourish className="absolute bottom-0 right-0 w-16 md:w-20 h-16 md:h-20 text-[#e0e0e0] transform scale-x-[-1] scale-y-[-1]" />

                  {/* Content */}
                  <div className="relative z-10 flex flex-col items-center px-2 text-center sm:px-4">
                    <h2 className="text-xl md:text-2xl lg:text-3xl font-bold font-serif text-[#333] mb-6 md:mb-8 tracking-wide">
                      Your Satisfaction is 100% Guaranteed!!
                    </h2>

                    <div className="text-[13px] md:text-[15px] lg:text-[17px] font-serif leading-[1.6] text-[#444] mb-6 md:mb-8 max-w-xl">
                      <p className="mb-4 md:mb-5">
                        Our reputation and success of our company rests on
                        <br className="hidden md:block" /> making you a Happy
                        Customer today and forever!
                        <br className="hidden md:block" /> All we want is for
                        you have a great shopping
                        <br className="hidden md:block" /> experience every time
                        you Shop with us.
                      </p>
                      <p>
                        You simply can't go wrong shopping at Grandstore!
                        <br className="hidden md:block" /> We will always put
                        you right. And we mean ALWAYS!
                      </p>
                    </div>

                    <h3 className="text-sm md:text-base lg:text-lg font-semibold font-serif text-[#333] mb-2 uppercase tracking-widest">
                      BUY WITH CONFIDENCE!
                    </h3>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <ConfirmCheckoutModal 
        isOpen={isCheckoutModalOpen} 
        onClose={() => setIsCheckoutModalOpen(false)} 
        product={activeCheckoutProduct}
        initialQuantity={quantity || 1}
        selectedOption={activeCheckoutOption}
        onAddToCart={(prod, qty, opt, openCart) => {
          if (onAdd) onAdd(prod, qty, opt, openCart);
        }}
        onProceed={(prod, qty, opt) => {
          if (onAdd) onAdd(prod, qty, opt, false);
          // Default to South Africa (Domestic). International customers switch manually on checkout
          navigate('/customer/checkout?mode=domestic_sa');
        }}
      />
    </main>
  );
}

const CornerFlourish = ({ className }) => (
  <svg
    className={className}
    width="120"
    height="120"
    viewBox="0 0 120 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M0 0 C 40 0 75 15 95 40 C 115 65 115 100 115 120 C 115 85 95 55 65 35 C 35 15 10 5 0 5 Z"
      fill="#e5e7eb"
    />
    <path
      d="M0 20 C 25 20 50 35 65 55 C 80 75 80 100 80 120 C 80 95 65 75 50 60 C 35 45 15 35 0 35 Z"
      fill="#e5e7eb"
    />
    <circle cx="105" cy="105" r="6" fill="#e5e7eb" />
    <circle cx="90" cy="112" r="3.5" fill="#e5e7eb" />
    <circle cx="112" cy="90" r="3.5" fill="#e5e7eb" />
  </svg>
);






