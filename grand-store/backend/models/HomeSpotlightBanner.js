const mongoose = require("mongoose");

const spotlightSlotSchema = new mongoose.Schema(
  {
    enabled: {
      type: Boolean,
      default: false,
    },
    purpose: {
      type: String,
      trim: true,
      default: "",
    },
    imageUrl: {
      type: String,
      trim: true,
      default: "",
    },
    mediaType: {
      type: String,
      enum: ["image", "video"],
      default: "image",
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
    productRefId: {
      type: String,
      trim: true,
      default: "",
    },
    productIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
      },
    ],
    productRefIds: [
      {
        type: String,
        trim: true,
      },
    ],
  },
  { _id: false }
);

const homeSpotlightBannerSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: "default",
      unique: true,
    },
    displayMode: {
      type: String,
      enum: ["new", "festive", "both"],
      default: "both",
    },
    newSlot: {
      type: spotlightSlotSchema,
      default: () => ({
        enabled: false,
        purpose: "",
        imageUrl: "",
        mediaType: "image",
        productId: null,
        productRefId: "",
        productIds: [],
        productRefIds: [],
      }),
    },
    festiveSlot: {
      type: spotlightSlotSchema,
      default: () => ({
        enabled: false,
        purpose: "",
        imageUrl: "",
        mediaType: "image",
        productId: null,
        productRefId: "",
        productIds: [],
        productRefIds: [],
      }),
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HomeSpotlightBanner", homeSpotlightBannerSchema);
