const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: false,
  },
  phone: {
    type: String,
    default: '',
    trim: true,
  },
  phoneNumber: {
    type: String,
    default: '',
    trim: true,
  },
  isEmailVerified: {
    type: Boolean,
    default: false,
  },
  verificationToken: {
    type: String,
  },
  vendorOtpHash: {
    type: String,
  },
  vendorOtpExpires: {
    type: Date,
  },
  vendorOtpAttempts: {
    type: Number,
    default: 0,
  },
  resetPasswordToken: String,
  resetPasswordExpire: Date,
  googleId: {
    type: String,
    unique: true,
    sparse: true,
  },
  appleId: {
    type: String,
    unique: true,
    sparse: true,
  },
  magicLinkToken: {
    type: String,
    sparse: true,
  },
  magicLinkExpires: {
    type: Date,
  },
  isAgeVerified: {
    type: Boolean,
    default: false,
  },
  customerTier: {
    type: String,
    enum: ['retail', 'premium', 'verified_bidder', 'trade_wholesale', 'vendor'],
    default: 'retail',
  },
  role: {
    type: String,
    enum: ['customer', 'admin', 'super_admin', 'accountant', 'product_manager', 'vendor_pending', 'vendor_approved_unpaid', 'vendor_active', 'vendor_rejected', 'auction_host', 'event_host'],
    default: 'customer',
  },
  staffKey: {
    type: String,
    unique: true,
    sparse: true,
  },
  mustChangePassword: {
    type: Boolean,
    default: false,
  },
  wishlist: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product'
  }],
  cart: [{
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product'
    },
    quantity: {
      type: Number,
      default: 1
    },
    option: String
  }],
  auctionRegistered: {
    type: Boolean,
    default: false
  },
  kycVerified: {
    type: Boolean,
    default: false
  },
  // === BIDDER QUALIFICATION & LIMITS (CPA & AUCTION SPEC) ===
  bidderApprovalStatus: {
    type: String,
    enum: ['unregistered', 'pending_approval', 'approved', 'rejected'],
    default: 'unregistered'
  },
  bidderRejectionReason: {
    type: String
  },
  bidderApprovedAt: {
    type: Date
  },
  bidderApprovedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  bidderDepositRequired: {
    type: Boolean,
    default: false
  },
  bidderDepositAmount: {
    type: Number,
    default: 0
  },
  bidderDepositStatus: {
    type: String,
    enum: ['none', 'pending', 'paid', 'refunded'],
    default: 'none'
  },
  bidderLevel: {
    type: String,
    enum: ['level_1_registered', 'level_2_verified', 'level_3_enhanced', 'level_4_vip'],
    default: 'level_1_registered'
  },
  biddingLimit: {
    type: Number,
    default: 0 // 0 for unverified/pending; R25,000 for level 2; R250,000 for level 3; R1,000,000+ for level 4
  },
  bidderNumber: {
    type: String, // Publicly displayed as "Bidder GS-xxxx" to protect privacy
  },
  bidderReliabilityScore: {
    type: Number,
    default: 100,
    min: 0,
    max: 100
  },
  dateOfBirth: {
    type: Date // Required 18+ age verification
  },
  legalFullName: {
    type: String
  },
  idType: {
    type: String // Configurable by admin (National ID, Passport, Driver License, Foreign Passport, etc.)
  },
  idNumber: {
    type: String
  },
  idDocumentUrl: {
    type: String
  },
  proofOfResidenceUrl: {
    type: String
  },
  customKycValues: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  rulesAcceptedVersion: {
    type: String, // e.g., 'v1.0'
  },
  rulesAcceptedAt: {
    type: Date
  },
  bankAccountDetails: {
    bankName: { type: String },
    accountHolder: { type: String },
    accountNumber: { type: String },
    branchCode: { type: String },
    updatedAt: { type: Date }
  },
  savedAddresses: [{
    label: { type: String, default: 'Home', trim: true },
    fullName: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    phoneCountry: { type: String, default: 'ZA', trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    postalCode: { type: String, default: '', trim: true },
    country: { type: String, default: 'South Africa', trim: true },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    updatedAt: { type: Date, default: Date.now }
  }],
  lastBirthdayEmailSentYear: {
    type: Number
  },
  isBiddingSuspended: {
    type: Boolean,
    default: false
  },
  biddingSuspensionReason: {
    type: String
  },
  auctionWatchlist: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AuctionLot'
  }],
  allowedHostLimit: {
    type: Number,
    default: 0
  },
  referralCode: {
    type: String,
    unique: true,
    sparse: true
  },
  referredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  rewardBalance: {
    type: Number,
    default: 0
  },
  superCoinsBalance: {
    type: Number,
    default: 0
  },
  pendingSuperCoins: {
    type: Number,
    default: 0
  },
  totalReferrals: {
    type: Number,
    default: 0
  },
  legacyCustId: {
    type: Number,
    index: true,
    sparse: true
  },
  legacyCustCode: {
    type: String
  },
  legacySource: {
    type: String
  },
  // === CRM & CUSTOMER 360 EXTENSIONS (Non-breaking) ===
  crmCustomerType: {
    type: String,
    enum: ['retail', 'vip_collector', 'trade_buyer', 'corporate_client'],
    default: 'retail',
    index: true
  },
  crmSource: {
    type: String,
    enum: ['website_registration', 'auction_bidder', 'cellar_tasting', 'trade_enquiry', 'referral', 'concierge', 'import_csv'],
    default: 'website_registration'
  },
  crmAccountManager: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  crmTags: [{
    type: String,
    trim: true
  }],
  crmPreferences: {
    preferredContactMethod: { type: String, enum: ['email', 'whatsapp', 'phone'], default: 'email' },
    marketingConsent: { type: Boolean, default: false },
    consentDate: { type: Date },
    isAgeVerified: { type: Boolean, default: false },
    ageVerifiedAt: { type: Date }
  },
  crmInternalNotes: [{
    note: { type: String, required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    authorName: { type: String },
    createdAt: { type: Date, default: Date.now }
  }],
  fcmTokens: [{
    token: { type: String, required: true, trim: true },
    platform: { type: String, enum: ['android', 'ios', 'web', 'unknown'], default: 'android' },
    updatedAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

// High-scale query indexes for admin filtering and auth
userSchema.index({ bidderApprovalStatus: 1, createdAt: -1 });
userSchema.index({ role: 1 });
userSchema.index({ 'fcmTokens.token': 1 });

module.exports = mongoose.model('User', userSchema);
