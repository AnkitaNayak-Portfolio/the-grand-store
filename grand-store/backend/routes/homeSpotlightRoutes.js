const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const HomeSpotlight = require("../models/HomeSpotlight");
const Product = require("../models/Product");
const { protect, productStaff } = require("../middleware/authMiddleware");
const { storage } = require("../config/cloudinary");

const router = express.Router();
const upload = multer({ storage });

const DEFAULT_CONFIG = {
  displayMode: "both",
  newSlot: {
    enabled: false,
    purposeText: "",
    imageUrl: "",
    imagePublicId: "",
    productId: null,
  },
  festiveSlot: {
    enabled: false,
    purposeText: "",
    imageUrl: "",
    imagePublicId: "",
    productId: null,
  },
};

function sanitizeSlotInput(raw = {}) {
  const validObjectId =
    raw.productId && mongoose.Types.ObjectId.isValid(raw.productId)
      ? raw.productId
      : null;

  return {
    enabled: Boolean(raw.enabled),
    purposeText: typeof raw.purposeText === "string" ? raw.purposeText.trim() : "",
    imageUrl: typeof raw.imageUrl === "string" ? raw.imageUrl.trim() : "",
    imagePublicId: typeof raw.imagePublicId === "string" ? raw.imagePublicId.trim() : "",
    productId: validObjectId,
  };
}

function buildPublicSlot(type, slotData) {
  if (!slotData || !slotData.enabled || !slotData.productId) {
    return null;
  }

  const product = slotData.productId;
  const resolvedImage = slotData.imageUrl || product.image || "";
  if (!resolvedImage) {
    return null;
  }

  return {
    type,
    label: type === "new" ? "New Product" : "Festive Product",
    purposeText: slotData.purposeText || "",
    imageUrl: resolvedImage,
    product,
  };
}

// @route   GET /api/home-spotlight/public
// @desc    Public endpoint consumed by the mobile app above Categories
// @access  Public
router.get("/public", async (req, res) => {
  try {
    const doc = await HomeSpotlight.findOne()
      .populate("newSlot.productId")
      .populate("festiveSlot.productId")
      .lean();

    if (!doc) {
      return res.json({ displayMode: "both", activeSlots: [] });
    }

    const mode = ["new", "festive", "both"].includes(doc.displayMode)
      ? doc.displayMode
      : "both";

    const activeSlots = [];
    if (mode === "new" || mode === "both") {
      const newCard = buildPublicSlot("new", doc.newSlot);
      if (newCard) activeSlots.push(newCard);
    }
    if (mode === "festive" || mode === "both") {
      const festiveCard = buildPublicSlot("festive", doc.festiveSlot);
      if (festiveCard) activeSlots.push(festiveCard);
    }

    return res.json({ displayMode: mode, activeSlots });
  } catch (error) {
    console.error("Failed to fetch public home spotlight:", error);
    return res.status(500).json({ message: "Server Error", error: error.message });
  }
});

// @route   GET /api/home-spotlight
// @desc    Get admin configuration for New & Festive Product spotlights
// @access  Private (Admin / Product Manager)
router.get("/", protect, productStaff, async (req, res) => {
  try {
    let doc = await HomeSpotlight.findOne()
      .populate("newSlot.productId")
      .populate("festiveSlot.productId")
      .lean();

    if (!doc) {
      doc = DEFAULT_CONFIG;
    }

    return res.json(doc);
  } catch (error) {
    console.error("Failed to load home spotlight settings:", error);
    return res.status(500).json({ message: "Server Error", error: error.message });
  }
});

// @route   PUT /api/home-spotlight
// @desc    Save displayMode, New slot, and Festive slot configuration
// @access  Private (Admin / Product Manager)
router.put("/", protect, productStaff, async (req, res) => {
  try {
    const { displayMode, newSlot, festiveSlot } = req.body || {};
    const validMode = ["new", "festive", "both"].includes(displayMode)
      ? displayMode
      : "both";

    const cleanNew = sanitizeSlotInput(newSlot);
    const cleanFestive = sanitizeSlotInput(festiveSlot);

    // Verify linked product IDs exist if supplied
    if (cleanNew.productId) {
      const exists = await Product.exists({ _id: cleanNew.productId });
      if (!exists) cleanNew.productId = null;
    }
    if (cleanFestive.productId) {
      const exists = await Product.exists({ _id: cleanFestive.productId });
      if (!exists) cleanFestive.productId = null;
    }

    const updated = await HomeSpotlight.findOneAndUpdate(
      {},
      {
        $set: {
          displayMode: validMode,
          newSlot: cleanNew,
          festiveSlot: cleanFestive,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )
      .populate("newSlot.productId")
      .populate("festiveSlot.productId")
      .lean();

    return res.json(updated);
  } catch (error) {
    console.error("Failed to update home spotlight:", error);
    return res.status(500).json({ message: "Failed to save spotlight settings", error: error.message });
  }
});

// @route   POST /api/home-spotlight/upload
// @desc    Upload custom banner artwork to Cloudinary
// @access  Private (Admin / Product Manager)
router.post("/upload", protect, productStaff, upload.single("image"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "No image file uploaded" });
  }
  return res.status(200).json({
    url: req.file.path,
    public_id: req.file.filename,
  });
});

module.exports = router;
