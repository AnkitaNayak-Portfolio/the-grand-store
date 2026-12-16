const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const HomeSpotlightBanner = require("../models/HomeSpotlightBanner");
const Product = require("../models/Product");
const { protect, requireRoles } = require("../middleware/authMiddleware");
const { storage } = require("../config/cloudinary");

const router = express.Router();
const upload = multer({
  storage,
  limits: { fileSize: 60 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const mime = String(file?.mimetype || "").toLowerCase();
    const isMedia =
      mime.startsWith("image/") ||
      mime.startsWith("video/") ||
      /\.(png|jpe?g|webp|gif|mp4|mov|webm|m4v|avi|mkv)$/i.test(file?.originalname || "");
    if (!isMedia) {
      return cb(new Error("Please upload a valid image (PNG, JPG, WEBP) or video (MP4, MOV, WEBM) file."));
    }
    cb(null, true);
  },
});

const MANAGER_ROLES = ["admin", "super_admin", "product_manager"];

function detectMediaType(url = "", explicitType = "") {
  if (explicitType === "video") return "video";
  const s = String(url || "");
  if (/\/video\/upload\//i.test(s) || /\.(mp4|mov|webm|m4v|avi|mkv)(\?|#|$)/i.test(s)) {
    return "video";
  }
  return "image";
}

async function getOrCreateConfig() {
  let doc = await HomeSpotlightBanner.findOne({ key: "default" }).lean();
  if (!doc) {
    const created = await HomeSpotlightBanner.create({ key: "default" });
    doc = created.toObject();
  }
  return doc;
}

function normalizeProduct(product) {
  if (!product) return null;
  const origPrice = Number(product.price) || 0;
  const offPrice = Number(product.offer_price) || 0;
  const hasDiscount = offPrice > 0 && offPrice < origPrice;
  const primaryImage =
    (Array.isArray(product.images) && product.images[0]) ||
    product.image ||
    "";

  return {
    _id: product._id,
    id: product.id || String(product._id),
    productid: product.id || String(product._id),
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    category: product.category || product.type || "",
    type: product.type,
    subcategory: product.subcategory,
    country: product.country,
    size: product.size,
    abv: product.abv,
    vintage: product.vintage,
    description: product.description,
    tastingNotes: product.tastingNotes,
    details: product.details,
    vendorName: product.vendorName,
    storeId: product.storeId || product.vendorId || null,
    vendorId: product.vendorId || null,
    price: origPrice,
    offer_price: offPrice || origPrice,
    final_price: hasDiscount ? offPrice : origPrice,
    offer_active: hasDiscount,
    stock: product.stock,
    image: primaryImage,
    images: Array.isArray(product.images) ? product.images : [],
    gallery: Array.isArray(product.gallery) ? product.gallery : [],
    isSuperCoinEligible: product.isSuperCoinEligible,
    maxSuperCoinDiscountPct: product.maxSuperCoinDiscountPct,
    isReferralEligible: product.isReferralEligible,
    referralDiscountPct: product.referralDiscountPct,
  };
}

async function resolveSlotProducts(slot) {
  if (!slot) return [];

  const orderedRefs = [];
  if (Array.isArray(slot.productIds)) {
    slot.productIds.forEach((id) => id && orderedRefs.push(String(id)));
  }
  if (Array.isArray(slot.productRefIds)) {
    slot.productRefIds.forEach((id) => id && orderedRefs.push(String(id)));
  }
  if (slot.productId) orderedRefs.push(String(slot.productId));
  if (slot.productRefId) orderedRefs.push(String(slot.productRefId));

  const uniqueRefs = [...new Set(orderedRefs.map((v) => v.trim()).filter(Boolean))];
  if (uniqueRefs.length === 0) return [];

  const objectIds = uniqueRefs.filter((v) => mongoose.Types.ObjectId.isValid(v));
  const candidates = await Product.find({
    $or: [
      ...(objectIds.length ? [{ _id: { $in: objectIds } }] : []),
      { id: { $in: uniqueRefs } },
    ],
  }).lean();

  const seenIds = new Set();
  const ordered = [];
  for (const ref of uniqueRefs) {
    const match = candidates.find(
      (p) => String(p._id) === ref || (p.id && String(p.id) === ref)
    );
    if (match && !seenIds.has(String(match._id))) {
      seenIds.add(String(match._id));
      ordered.push(normalizeProduct(match));
    }
  }
  return ordered.filter(Boolean);
}

async function sanitizeIncomingSlot(incoming = {}, fallback = {}) {
  const rawObjectIds = Array.isArray(incoming.productIds)
    ? incoming.productIds
    : incoming.productId
    ? [incoming.productId]
    : [];
  const rawRefIds = Array.isArray(incoming.productRefIds)
    ? incoming.productRefIds
    : incoming.productRefId
    ? [incoming.productRefId]
    : [];

  const orderedInputRefs = [...rawObjectIds, ...rawRefIds]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  const uniqueRefs = [...new Set(orderedInputRefs)];

  let resolvedProducts = [];
  if (uniqueRefs.length > 0) {
    const validObjIds = uniqueRefs.filter((v) => mongoose.Types.ObjectId.isValid(v));
    const docs = await Product.find({
      $or: [
        ...(validObjIds.length ? [{ _id: { $in: validObjIds } }] : []),
        { id: { $in: uniqueRefs } },
      ],
    })
      .select("_id id")
      .lean();

    const seen = new Set();
    for (const ref of uniqueRefs) {
      const match = docs.find(
        (d) => String(d._id) === ref || (d.id && String(d.id) === ref)
      );
      if (match && !seen.has(String(match._id))) {
        seen.add(String(match._id));
        resolvedProducts.push(match);
      }
    }
  }

  const nextImageUrl =
    typeof incoming.imageUrl === "string"
      ? incoming.imageUrl.trim()
      : (fallback.imageUrl || "");

  const productIds = resolvedProducts.map((p) => p._id);
  const productRefIds = resolvedProducts.map((p) => p.id || String(p._id));

  return {
    enabled:
      typeof incoming.enabled === "boolean"
        ? incoming.enabled
        : Boolean(fallback.enabled),
    purpose:
      typeof incoming.purpose === "string"
        ? incoming.purpose.trim()
        : (fallback.purpose || ""),
    imageUrl: nextImageUrl,
    mediaType: nextImageUrl
      ? detectMediaType(nextImageUrl, incoming.mediaType || fallback.mediaType)
      : "image",
    productId: productIds[0] || null,
    productRefId: productRefIds[0] || "",
    productIds,
    productRefIds,
  };
}

// Public endpoint consumed by mobile app & storefront
router.get("/public", async (req, res) => {
  try {
    const config = await getOrCreateConfig();

    const [newProducts, festiveProducts] = await Promise.all([
      resolveSlotProducts(config.newSlot),
      resolveSlotProducts(config.festiveSlot),
    ]);

    const activeSlots = [];

    if (
      config.newSlot?.enabled &&
      (newProducts.length > 0 || config.newSlot?.imageUrl)
    ) {
      const resolvedUrl = config.newSlot.imageUrl || newProducts[0]?.image || "";
      activeSlots.push({
        slotType: "new",
        badgeLabel: "New Product",
        purpose: config.newSlot.purpose || "New Arrival",
        imageUrl: resolvedUrl,
        mediaType: config.newSlot.imageUrl
          ? detectMediaType(resolvedUrl, config.newSlot.mediaType)
          : "image",
        product: newProducts[0] || null,
        products: newProducts,
      });
    }

    if (
      config.festiveSlot?.enabled &&
      (festiveProducts.length > 0 || config.festiveSlot?.imageUrl)
    ) {
      const resolvedUrl = config.festiveSlot.imageUrl || festiveProducts[0]?.image || "";
      activeSlots.push({
        slotType: "festive",
        badgeLabel: "Festive Product",
        purpose: config.festiveSlot.purpose || "Festive Selection",
        imageUrl: resolvedUrl,
        mediaType: config.festiveSlot.imageUrl
          ? detectMediaType(resolvedUrl, config.festiveSlot.mediaType)
          : "image",
        product: festiveProducts[0] || null,
        products: festiveProducts,
      });
    }

    res.json({
      displayMode: "both",
      activeSlots,
    });
  } catch (err) {
    console.error("Failed to fetch public home spotlight:", err);
    res.status(500).json({ message: "Failed to load spotlight configuration" });
  }
});

// Admin endpoint to fetch current editable configuration
router.get("/", protect, requireRoles(...MANAGER_ROLES), async (req, res) => {
  try {
    const config = await getOrCreateConfig();
    const [newProducts, festiveProducts] = await Promise.all([
      resolveSlotProducts(config.newSlot),
      resolveSlotProducts(config.festiveSlot),
    ]);

    res.json({
      displayMode: config.displayMode || "both",
      newSlot: {
        ...config.newSlot,
        product: newProducts[0] || null,
        products: newProducts,
      },
      festiveSlot: {
        ...config.festiveSlot,
        product: festiveProducts[0] || null,
        products: festiveProducts,
      },
    });
  } catch (err) {
    console.error("Failed to fetch admin home spotlight:", err);
    res.status(500).json({ message: "Failed to load spotlight configuration" });
  }
});

// Admin endpoint to update radio displayMode and New/Festive slots
router.put("/", protect, requireRoles(...MANAGER_ROLES), async (req, res) => {
  try {
    const existing = await getOrCreateConfig();
    const { newSlot, festiveSlot } = req.body || {};

    const [sanitizedNew, sanitizedFestive] = await Promise.all([
      sanitizeIncomingSlot(newSlot || {}, existing.newSlot || {}),
      sanitizeIncomingSlot(festiveSlot || {}, existing.festiveSlot || {}),
    ]);

    const updated = await HomeSpotlightBanner.findOneAndUpdate(
      { key: "default" },
      {
        $set: {
          displayMode: "both",
          newSlot: sanitizedNew,
          festiveSlot: sanitizedFestive,
        },
      },
      { upsert: true, new: true }
    ).lean();

    const [newProducts, festiveProducts] = await Promise.all([
      resolveSlotProducts(updated.newSlot),
      resolveSlotProducts(updated.festiveSlot),
    ]);

    res.json({
      message: "New & Festive Product banners updated successfully",
      displayMode: updated.displayMode,
      newSlot: { ...updated.newSlot, product: newProducts[0] || null, products: newProducts },
      festiveSlot: {
        ...updated.festiveSlot,
        product: festiveProducts[0] || null,
        products: festiveProducts,
      },
    });
  } catch (err) {
    console.error("Failed to save home spotlight:", err);
    res.status(500).json({ message: "Failed to save spotlight configuration" });
  }
});

// Admin image or video upload to Cloudinary
router.post(
  "/upload",
  protect,
  requireRoles(...MANAGER_ROLES),
  (req, res) => {
    upload.fields([
      { name: "media", maxCount: 1 },
      { name: "image", maxCount: 1 },
    ])(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          message: err.message || "Media upload failed. Ensure image or video is under 60MB.",
        });
      }
      const uploaded = req.files?.media?.[0] || req.files?.image?.[0];
      if (!uploaded || !uploaded.path) {
        return res.status(400).json({ message: "No image or video file provided" });
      }
      const isVideo =
        (uploaded.mimetype && uploaded.mimetype.startsWith("video/")) ||
        detectMediaType(uploaded.path) === "video";
      return res.json({
        url: uploaded.path,
        mediaType: isVideo ? "video" : "image",
      });
    });
  }
);

module.exports = router;
