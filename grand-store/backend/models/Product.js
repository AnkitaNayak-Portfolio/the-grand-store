const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
    },
    name: {
      type: String,
      required: true,
    },
    slug: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
    },
    seoTitle: {
      type: String,
      trim: true,
    },
    metaDescription: {
      type: String,
      trim: true,
    },
    type: {
      type: String,
    },
    category: {
      type: String,
    },
    country: {
      type: String,
    },
    brand: {
      type: String,
    },
    size: {
      type: String,
    },
    subcategory: {
      type: String,
    },
    description: String,
    price: {
      type: String,
    },
    offer_price: {
      type: Number,
      default: null,
    },
    offer_active: {
      type: Boolean,
      default: false,
    },
    image: String,
    imageSource: String,
    imageSourceUrl: String,
    // Internal Supplier / Source Tracking (Admin Panel & Admin Emails ONLY — never exposed publicly)
    supplierName: {
      type: String,
      trim: true,
      default: "",
    },
    supplierUrl: {
      type: String,
      trim: true,
      default: "",
    },
    supplierSku: {
      type: String,
      trim: true,
      default: "",
    },
    supplierNotes: {
      type: String,
      trim: true,
      default: "",
    },
    imageSyncedAt: Date,
    originalImage: String,
    backgroundRemovalStatus: {
      type: String,
      enum: ["not_requested", "pending", "complete", "failed", "skipped"],
      default: "not_requested",
    },
    backgroundRemovalError: String,
    backgroundRemovedAt: Date,
    cloudinaryPublicId: String,
    gallery: [String],
    factSheetPdf: String,
    featured: {
      type: Boolean,
      default: false,
    },
    options: [String],
    tags: [String],
    tastingNotes: [String],
    flavorProfile: [String],
    foodPairing: [String],
    identity: {
      type: { type: String, default: "" },
      style: { type: String, default: "" },
      production: { type: String, default: "" },
      origin: { type: String, default: "" },
      age: { type: String, default: "" },
      bottleSize: { type: String, default: "" },
      abv: { type: String, default: "" },
      barcode: { type: String, default: "" },
      barcodeImage: { type: String, default: "" },
      cartonBarcode: { type: String, default: "" },
    },
    barcode: {
      type: String,
      trim: true,
      default: "",
    },
    barcodeImage: {
      type: String,
      trim: true,
      default: "",
    },
    cartonBarcode: {
      type: String,
      trim: true,
      default: "",
    },
    stock: {
      type: Number,
      default: 0,
    },
    reservedTradeStock: {
      type: Number,
      default: 0, // Stock committed to accepted B2B trade consignments
    },
    // ==========================================
    // CASE OF BOTTLE SPECIFICATIONS (International Vendor Standard P4-P5)
    // ==========================================
    bottlesPerCase: {
      type: Number,
      default: 6,
    },
    caseConfiguration: {
      type: String,
      default: "", // e.g. "6 × 750ml"
    },
    casePrice: {
      type: Number, // Optional override or discounted case price
    },
    caseWeight: {
      type: Number, // Gross case weight in kg
    },
    caseDimensions: {
      length_cm: { type: Number, default: 32.0 },
      width_cm: { type: Number, default: 26.0 },
      height_cm: { type: Number, default: 35.0 },
    },
    supplyType: {
      type: String,
      enum: ["both", "case_only", "bottle_only"],
      default: "both",
    },
    // ==========================================
    // DUAL CHANNEL SETTINGS (Retail vs Trade)
    // ==========================================
    channelSettings: {
      retail: {
        enabled: { type: Boolean, default: true },
        minOrderQuantity: { type: Number, default: 1 },
        maxOrderQuantity: { type: Number, default: 24 }
      },
      trade: {
        enabled: { type: Boolean, default: false },
        exportApprovalStatus: {
          type: String,
          enum: ['not_applied', 'pending', 'approved', 'rejected'],
          default: 'not_applied'
        },
        approvedAt: Date,
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        rejectionReason: String,
        moqBottles: { type: Number, default: 600 },
        bottlesPerCase: { type: Number, default: 6 },
        casesPerPallet: { type: Number, default: 100 },
        palletsPer20ft: { type: Number, default: 10 },
        palletsPer40ft: { type: Number, default: 20 },
        leadTimeDays: { type: Number, default: 14 },
        hsCode: { type: String, default: '2204.21' },
        supportedIncoterms: [{
          type: String,
          enum: ['EXW', 'FCA', 'FOB', 'CIF', 'DAP']
        }],
        eligibleMarkets: [String],
        restrictedMarkets: [String],
        pricingCurrency: { type: String, default: 'USD' },
        volumeTiers: [{
          minCases: Number,
          maxCases: Number,
          pricePerCase: Number,
          notes: String
        }],
        technicalSheetPdfUrl: String,
        certificateOfAnalysisUrl: String
      }
    },
    shipping: {
      box_type: { type: String, default: 'Standard Box' },
      weight_kg: { type: Number, default: 1.5 },
      length_cm: { type: Number, default: 10.0 },
      width_cm: { type: Number, default: 10.0 },
      height_cm: { type: Number, default: 32.0 },
      is_fragile: { type: Boolean, default: true },
      parcel_value: { type: Number, default: 0 },
      hs_code: { type: String, default: '2208.30' },
      aramexServiceType: { type: String, default: 'ONP' },
    },
    // Social Proof Engine Metrics
    badges: [
      {
        type: String, // e.g., 'GRAND_STORE_CHOICE', 'MOST_LOVED', 'TRENDING'
      },
    ],
    averageRating: {
      type: Number,
      default: 0,
    },
    reviewCount: {
      type: Number,
      default: 0,
    },
    purchaseCount: {
      type: Number,
      default: 0,
    },

    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "approved", // Default to approved for the seeded products
    },
    catalogManaged: {
      type: Boolean,
      default: false,
    },
    sourceWorkbooks: [String],
    sourceUrl: String,
    importedAt: Date,
    isCatalogDuplicate: {
      type: Boolean,
      default: false,
    },
    catalogDuplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
    // Costing & Pricing Engine Fields (Costing GS Understanding Section 13)
    costing: {
      supplierPrice: { type: Number, default: 0 },
      supplierDiscountPct: { type: Number, default: 0 },
      netSupplierCost: { type: Number, default: 0 },
      freightCost: { type: Number, default: 0 },
      insuranceCost: { type: Number, default: 0 },
      dutiesCost: { type: Number, default: 0 },
      otherLandedCost: { type: Number, default: 0 },
      trueCost: { type: Number, default: 0 },
      vendorProfitPct: { type: Number, default: 0 },
      vendorPriceToPlatform: { type: Number, default: 0 },
      platformMarginPct: { type: Number, default: 15 },
      targetMarginPct: { type: Number, default: 30 },
      baseSellingPrice: { type: Number, default: 0 },
      minimumSellingPrice: { type: Number, default: 0 },
      rrp: { type: Number, default: 0 },
      marginStatus: { type: String, enum: ['healthy', 'warning', 'blocked'], default: 'healthy' }
    },
    // Loyalty & Referral Promotion Controls
    isSuperCoinEligible: {
      type: Boolean,
      default: true,
    },
    maxSuperCoinDiscountPct: {
      type: Number,
      default: 10,
    },
    isReferralEligible: {
      type: Boolean,
      default: true,
    },
    referralDiscountPct: {
      type: Number,
      default: 5,
    },
    hidePriceOnFrontend: {
      type: Boolean,
      default: false,
    },
    cigarPricing: {
      singlePrice: { type: Number, default: 0 },
      box10Price: { type: Number, default: 0 },
      box25Price: { type: Number, default: 0 },
      tradePrice: { type: Number, default: 0 },
      dynamicMarginPct: { type: Number, default: 20 },
      currency: { type: String, default: 'ZAR' },
      lastDynamicUpdate: { type: Date, default: Date.now },
    },
    cigarSpecs: {
      wrapper: { type: String, default: '' },
      binder: { type: String, default: '' },
      filler: { type: String, default: '' },
      gauge: { type: String, default: '' },
      length: { type: String, default: '' },
      shape: { type: String, default: '' },
      flavor: { type: String, default: '' },
      pressed: { type: String, default: 'Yes' },
      tip: { type: String, default: 'No' },
      origin: { type: String, default: '' },
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Product", productSchema);
