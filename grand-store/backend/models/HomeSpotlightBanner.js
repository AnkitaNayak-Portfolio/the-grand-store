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
        purpose: "New Arrival",
        imageUrl: "",
        productId: null,
        productRefId: "",
      }),
    },
    festiveSlot: {
      type: spotlightSlotSchema,
      default: () => ({
        enabled: false,
        purpose: "Festive Selection",
        imageUrl: "",
        productId: null,
        productRefId: "",
      }),
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HomeSpotlightBanner", homeSpotlightBannerSchema);
