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
  limits: { fileSize: 10 * 1024 * 1024 },
});

const MANAGER_ROLES = ["admin", "super_admin", "product_manager"];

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

async function resolveSlotProduct(slot) {
  if (!slot) return null;
  let product = null;
  if (slot.productId && mongoose.Types.ObjectId.isValid(slot.productId)) {
    product = await Product.findById(slot.productId).lean();
  }
  if (!product && slot.productRefId) {
    product = await Product.findOne({
      $or: [
        { id: slot.productRefId },
        ...(mongoose.Types.ObjectId.isValid(slot.productRefId)
          ? [{ _id: slot.productRefId }]
          : []),
      ],
    }).lean();
  }
  return normalizeProduct(product);
}

async function sanitizeIncomingSlot(incoming = {}, fallback = {}) {
  const productIdRaw = incoming.productId || null;
  const productRefRaw = typeof incoming.productRefId === "string"
    ? incoming.productRefId.trim()
    : "";

  let resolvedProduct = null;
  if (productIdRaw && mongoose.Types.ObjectId.isValid(productIdRaw)) {
    resolvedProduct = await Product.findById(productIdRaw).select("_id id").lean();
  } else if (productRefRaw) {
    resolvedProduct = await Product.findOne({
      $or: [
        { id: productRefRaw },
        ...(mongoose.Types.ObjectId.isValid(productRefRaw)
          ? [{ _id: productRefRaw }]
          : []),
      ],
    })
      .select("_id id")
      .lean();
  }

  return {
    enabled:
      typeof incoming.enabled === "boolean"
        ? incoming.enabled
        : Boolean(fallback.enabled),
    purpose:
      typeof incoming.purpose === "string"
        ? incoming.purpose.trim()
        : (fallback.purpose || ""),
    imageUrl:
      typeof incoming.imageUrl === "string"
        ? incoming.imageUrl.trim()
        : (fallback.imageUrl || ""),
    productId: resolvedProduct ? resolvedProduct._id : null,
    productRefId: resolvedProduct ? (resolvedProduct.id || String(resolvedProduct._id)) : "",
  };
}

// Public endpoint consumed by mobile app & storefront
router.get("/public", async (req, res) => {
  try {
    const config = await getOrCreateConfig();
    const displayMode = ["new", "festive", "both"].includes(config.displayMode)
      ? config.displayMode
      : "both";

    const [newProduct, festiveProduct] = await Promise.all([
      resolveSlotProduct(config.newSlot),
      resolveSlotProduct(config.festiveSlot),
    ]);

    const activeSlots = [];
    const allowNew = displayMode === "new" || displayMode === "both";
    const allowFestive = displayMode === "festive" || displayMode === "both";

    if (
      allowNew &&
      config.newSlot?.enabled &&
      (newProduct || config.newSlot?.imageUrl)
    ) {
      activeSlots.push({
        slotType: "new",
        badgeLabel: "New Product",
        purpose: config.newSlot.purpose || "New Arrival",
        imageUrl: config.newSlot.imageUrl || newProduct?.image || "",
        product: newProduct,
      });
    }

    if (
      allowFestive &&
      config.festiveSlot?.enabled &&
      (festiveProduct || config.festiveSlot?.imageUrl)
    ) {
      activeSlots.push({
        slotType: "festive",
        badgeLabel: "Festive Product",
        purpose: config.festiveSlot.purpose || "Festive Selection",
        imageUrl: config.festiveSlot.imageUrl || festiveProduct?.image || "",
        product: festiveProduct,
      });
    }

    res.json({
      displayMode,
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
    const [newProduct, festiveProduct] = await Promise.all([
      resolveSlotProduct(config.newSlot),
      resolveSlotProduct(config.festiveSlot),
    ]);

    res.json({
      displayMode: config.displayMode || "both",
      newSlot: {
        ...config.newSlot,
        product: newProduct,
      },
      festiveSlot: {
        ...config.festiveSlot,
        product: festiveProduct,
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
    const { displayMode, newSlot, festiveSlot } = req.body || {};

    const nextDisplayMode = ["new", "festive", "both"].includes(displayMode)
      ? displayMode
      : existing.displayMode || "both";

    const [sanitizedNew, sanitizedFestive] = await Promise.all([
      sanitizeIncomingSlot(newSlot || {}, existing.newSlot || {}),
      sanitizeIncomingSlot(festiveSlot || {}, existing.festiveSlot || {}),
    ]);

    const updated = await HomeSpotlightBanner.findOneAndUpdate(
      { key: "default" },
      {
        $set: {
          displayMode: nextDisplayMode,
          newSlot: sanitizedNew,
          festiveSlot: sanitizedFestive,
        },
      },
      { upsert: true, new: true }
    ).lean();

    const [newProduct, festiveProduct] = await Promise.all([
      resolveSlotProduct(updated.newSlot),
      resolveSlotProduct(updated.festiveSlot),
    ]);

    res.json({
      message: "New & Festive Product banners updated successfully",
      displayMode: updated.displayMode,
      newSlot: { ...updated.newSlot, product: newProduct },
      festiveSlot: { ...updated.festiveSlot, product: festiveProduct },
    });
  } catch (err) {
    console.error("Failed to save home spotlight:", err);
    res.status(500).json({ message: "Failed to save spotlight configuration" });
  }
});

// Admin image upload to Cloudinary
router.post(
  "/upload",
  protect,
  requireRoles(...MANAGER_ROLES),
  upload.single("image"),
  (req, res) => {
    if (!req.file || !req.file.path) {
      return res.status(400).json({ message: "No image file provided" });
    }
    return res.json({ url: req.file.path });
  }
);

module.exports = router;
