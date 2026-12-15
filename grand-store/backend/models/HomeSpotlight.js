const mongoose = require("mongoose");

const slotSchema = new mongoose.Schema(
  {
    enabled: {
      type: Boolean,
      default: false,
    },
    purposeText: {
      type: String,
      default: "",
      trim: true,
    },
    imageUrl: {
      type: String,
      default: "",
    },
    imagePublicId: {
      type: String,
      default: "",
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
  },
  { _id: false }
);

const homeSpotlightSchema = new mongoose.Schema(
  {
    displayMode: {
      type: String,
      enum: ["new", "festive", "both"],
      default: "both",
    },
    newSlot: {
      type: slotSchema,
      default: () => ({}),
    },
    festiveSlot: {
      type: slotSchema,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HomeSpotlight", homeSpotlightSchema);
