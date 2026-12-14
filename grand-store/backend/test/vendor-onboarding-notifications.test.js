const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-vendor-onboarding-secret';

const emailServicePath = require.resolve('../utils/emailService');
const sentEmails = [];
let emailShouldThrow = false;

require.cache[emailServicePath] = {
  id: emailServicePath,
  filename: emailServicePath,
  loaded: true,
  exports: {
    getAdminEmail: () => 'admin-alerts@grandstoreglobal.com',
    sendEmail: async (opts) => {
      if (emailShouldThrow) throw new Error('Simulated SMTP outage');
      sentEmails.push({ ...opts, via: 'sendEmail' });
      return { messageId: 'mock-id' };
    },
    sendVendorEmail: async (opts) => {
      if (emailShouldThrow) throw new Error('Simulated SMTP outage');
      sentEmails.push({ ...opts, via: 'sendVendorEmail' });
      return { messageId: 'mock-id' };
    },
  },
};

const User = require('../models/User');
const Vendor = require('../models/Vendor');
const Notification = require('../models/Notification');
const PlatformSettings = require('../models/PlatformSettings');
const Transaction = require('../models/Transaction');

const {
  resolveVendorPlatformConfig,
  resolveExpectedRegistrationFee,
} = require('../utils/vendorPlatformConfig');
const { createInAppNotification } = require('../controllers/notificationController');
const vendorController = require('../controllers/vendorController');
const adminController = require('../controllers/adminController');

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

const resetSentEmails = () => {
  sentEmails.length = 0;
  emailShouldThrow = false;
};

test('resolveVendorPlatformConfig & resolveExpectedRegistrationFee handle defaults, custom settings, and bankDetailsList', () => {
  const defaultCfg = resolveVendorPlatformConfig(null);
  assert.equal(defaultCfg.vendorRegistrationFee, 2500);
  assert.equal(defaultCfg.vendorMonthlyMaintenanceFee, 500);
  assert.equal(defaultCfg.vendorMaintenanceGraceDays, 7);
  assert.equal(defaultCfg.bankDetails.bankName, 'Standard Bank');

  const customSettings = {
    vendorRegistrationFee: 3200,
    vendorMonthlyMaintenanceFee: 650,
    vendorMaintenanceGraceDays: 10,
    bankDetailsList: [
      { key: 'Bank Name', value: 'Nedbank Corporate' },
      { key: 'Account Holder', value: 'Nivarp International (Pty) Ltd' },
      { key: 'Account Number', value: '1987654321' },
      { key: 'Branch Code', value: '198765' },
    ],
  };

  const customCfg = resolveVendorPlatformConfig(customSettings);
  assert.equal(customCfg.vendorRegistrationFee, 3200);
  assert.equal(customCfg.vendorMonthlyMaintenanceFee, 650);
  assert.equal(customCfg.vendorMaintenanceGraceDays, 10);
  assert.equal(customCfg.bankDetails.bankName, 'Nedbank Corporate');
  assert.equal(customCfg.bankDetails.accountName, 'Nivarp International (Pty) Ltd');
  assert.equal(customCfg.bankDetails.accountNumber, '1987654321');
  assert.equal(customCfg.bankDetails.branchCode, '198765');

  assert.equal(resolveExpectedRegistrationFee({ registrationFee: 0 }, customSettings), 3200);
  assert.equal(resolveExpectedRegistrationFee({ registrationFee: 1800 }, customSettings), 1800);
});

test('createInAppNotification fans out admin notifications when recipient is null', async () => {
  const origUserFind = User.find;
  const origInsertMany = Notification.insertMany;
  const origCreate = Notification.create;

  let insertedDocs = null;
  User.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'adm_1' }, { _id: 'adm_2' }],
  });
  Notification.insertMany = async (docs) => {
    insertedDocs = docs;
    return docs;
  };
  Notification.create = async () => {
    throw new Error('Should not call Notification.create during admin fan-out');
  };

  try {
    const res = await createInAppNotification({
      recipient: null,
      recipientType: 'admin',
      title: 'New Vendor Application',
      message: 'Test Wine Farm applied',
      type: 'system',
      link: '/admin/vendors/v123',
    });

    assert.equal(res.length, 2);
    assert.deepEqual(insertedDocs.map((d) => d.recipient), ['adm_1', 'adm_2']);
    assert.equal(insertedDocs[0].recipientType, 'admin');
    assert.equal(insertedDocs[0].link, '/admin/vendors/v123');

    const nonAdminNull = await createInAppNotification({
      recipient: null,
      recipientType: 'customer',
      title: 'Missing recipient',
      message: 'Ignored',
    });
    assert.equal(nonAdminNull, null);
  } finally {
    User.find = origUserFind;
    Notification.insertMany = origInsertMany;
    Notification.create = origCreate;
  }
});

test('registerFullVendor notifies both admin and vendor by email and in-app notification even if SMTP fails', async () => {
  resetSentEmails();
  const origUserFind = User.find;
  const origUserFindOne = User.findOne;
  const origUserCreate = User.create;
  const origVendorFindOne = Vendor.findOne;
  const origVendorCreate = Vendor.create;
  const origNotifInsertMany = Notification.insertMany;
  const origNotifCreate = Notification.create;

  const createdVendorId = new mongoose.Types.ObjectId();
  const createdUserId = new mongoose.Types.ObjectId();
  const notificationsCreated = [];

    User.findOne = async () => null;
    User.create = async (payload) => ({
      _id: createdUserId,
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      phoneNumber: payload.phoneNumber,
      role: payload.role,
    });
  User.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'adm_1' }],
  });
  Vendor.findOne = async () => null;
  Vendor.create = async (payload) => ({
    _id: createdVendorId,
    ...payload,
  });
  Notification.insertMany = async (docs) => {
    notificationsCreated.push(...docs);
    return docs;
  };
  Notification.create = async (doc) => {
    notificationsCreated.push(doc);
    return doc;
  };

  try {
    const req = {
      headers: {},
      body: {
        vendorType: 'local',
        accountInfo: { name: 'Claire Beaumont', email: 'claire@beaumontwine.co.za', phone: '+27 82 555 0199', password: 'StrongPassword1!' },
        businessInfo: { tradingName: 'Beaumont Cellars', legalName: 'Beaumont Cellars (Pty) Ltd' },
        productCategories: ['Wine'],
        agreements: { termsAccepted: true, informationAccurate: true },
      },
    };
    const res = createMockRes();
    await vendorController.registerFullVendor(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.email, 'claire@beaumontwine.co.za');
    assert.equal(res.body.role, 'vendor_pending');

    assert.equal(notificationsCreated.length, 2);
    const adminNotif = notificationsCreated.find((n) => n.recipientType === 'admin');
    const vendorNotif = notificationsCreated.find((n) => n.recipientType === 'vendor');
    assert.ok(adminNotif, 'Expected admin notification');
    assert.ok(vendorNotif, 'Expected vendor notification');
    assert.equal(adminNotif.link, `/admin/vendors/${createdVendorId}`);

    assert.equal(sentEmails.length, 2);
    const adminAppEmail = sentEmails.find((e) => e.to === 'admin-alerts@grandstoreglobal.com' && e.subject.includes('Beaumont Cellars'));
    const vendorAppEmail = sentEmails.find((e) => e.to === 'claire@beaumontwine.co.za' && e.subject.includes('Application Received'));
    assert.ok(adminAppEmail, 'Expected admin onboarding email');
    assert.ok(vendorAppEmail, 'Expected vendor confirmation email');
    assert.ok(adminAppEmail.html.includes('Claire Beaumont') && adminAppEmail.html.includes('+27 82 555 0199'), 'Admin email should show vendor name and phone');
    assert.ok(vendorAppEmail.html.includes('Claire Beaumont') && vendorAppEmail.html.includes('+27 82 555 0199'), 'Vendor email should show vendor name and phone');

    // Verify SMTP outage does not break submission
    resetSentEmails();
    emailShouldThrow = true;
    const resOutage = createMockRes();
    await vendorController.registerFullVendor(req, resOutage);
    assert.equal(resOutage.statusCode, 201);
  } finally {
    User.find = origUserFind;
    User.findOne = origUserFindOne;
    User.create = origUserCreate;
    Vendor.findOne = origVendorFindOne;
    Vendor.create = origVendorCreate;
    Notification.insertMany = origNotifInsertMany;
    Notification.create = origNotifCreate;
  }
});

test('getOnboardingProgress returns configuredRegistrationFee and resolved bankDetails & submitProof alerts admin', async () => {
  resetSentEmails();
  const origVendorFindOne = Vendor.findOne;
  const origSettingsFindOne = PlatformSettings.findOne;
  const origUserFindById = User.findById;
  const origUserFind = User.find;
  const origNotifInsertMany = Notification.insertMany;
  const origNotifCreate = Notification.create;

  const vendorId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const vendorDoc = {
    _id: vendorId,
    userId,
    status: 'approved',
    paymentStatus: 'unpaid',
    registrationFee: 0,
    businessInfo: { tradingName: 'Kanonkop Partner' },
    toObject() {
      return {
        _id: this._id,
        userId: this.userId,
        status: this.status,
        paymentStatus: this.paymentStatus,
        registrationFee: this.registrationFee,
        businessInfo: this.businessInfo,
      };
    },
    async save() { return this; },
  };

  Vendor.findOne = async () => vendorDoc;
  PlatformSettings.findOne = () => ({
    lean: async () => ({
      vendorRegistrationFee: 2500,
      bankDetails: {
        bankName: 'FNB Business',
        accountName: 'Nivarp International',
        accountNumber: '62000112233',
        branchCode: '250655',
      },
    }),
  });
  User.findById = async () => ({ _id: userId, name: 'Johann', email: 'johann@kanonkop.test' });
  User.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'adm_1' }],
  });

  const capturedNotifs = [];
  Notification.insertMany = async (docs) => { capturedNotifs.push(...docs); return docs; };
  Notification.create = async (doc) => { capturedNotifs.push(doc); return doc; };

  try {
    const progressRes = createMockRes();
    await vendorController.getOnboardingProgress({ user: { _id: userId } }, progressRes);
    assert.equal(progressRes.statusCode, 200);
    assert.equal(progressRes.body.configuredRegistrationFee, 2500);
    assert.equal(progressRes.body.bankDetails.accountName, 'Nivarp International');
    assert.equal(progressRes.body.bankDetails.accountNumber, '62000112233');

    const proofRes = createMockRes();
    await vendorController.submitProof(
      { user: { _id: userId }, body: { proofUrl: 'https://cdn.example.com/proof.pdf' } },
      proofRes
    );
    assert.equal(proofRes.statusCode, 200);
    assert.equal(vendorDoc.paymentStatus, 'awaiting_verification');
    assert.ok(capturedNotifs.some((n) => n.recipientType === 'admin' && n.title.includes('EFT Proof Uploaded')));
    assert.ok(sentEmails.some((e) => e.to === 'admin-alerts@grandstoreglobal.com' && e.html.includes('https://cdn.example.com/proof.pdf')));
  } finally {
    Vendor.findOne = origVendorFindOne;
    PlatformSettings.findOne = origSettingsFindOne;
    User.findById = origUserFindById;
    User.find = origUserFind;
    Notification.insertMany = origNotifInsertMany;
    Notification.create = origNotifCreate;
  }
});

test('admin updateVendorStatus defaults R2500 fee on approval & updateVendorPaymentStatus sends activation alerts', async () => {
  resetSentEmails();
  const origVendorFindById = Vendor.findById;
  const origSettingsFindOne = PlatformSettings.findOne;
  const origUserFindById = User.findById;
  const origUserFind = User.find;
  const origNotifInsertMany = Notification.insertMany;
  const origNotifCreate = Notification.create;
  const origTxnCreate = Transaction.create;

  const vendorId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const userDoc = {
    _id: userId,
    name: 'Estate Owner',
    email: 'owner@estate.co.za',
    role: 'vendor_pending',
    async save() { return this; },
  };
  const vendorDoc = {
    _id: vendorId,
    userId,
    status: 'pending_approval',
    paymentStatus: 'unpaid',
    registrationFee: 0,
    businessInfo: { tradingName: 'Stellenbosch Reserve' },
    maintenanceFee: {},
    async save() { return this; },
  };

  Vendor.findById = async () => vendorDoc;
  PlatformSettings.findOne = () => ({
    lean: async () => ({ vendorRegistrationFee: 2500, vendorMonthlyMaintenanceFee: 500 }),
  });
  User.findById = async () => userDoc;
  User.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: 'adm_1' }],
  });
  Transaction.create = async () => ({});

  const capturedNotifs = [];
  Notification.insertMany = async (docs) => { capturedNotifs.push(...docs); return docs; };
  Notification.create = async (doc) => { capturedNotifs.push(doc); return doc; };

  try {
    const approveRes = createMockRes();
    await adminController.updateVendorStatus(
      { params: { id: String(vendorId) }, body: { status: 'approved' } },
      approveRes
    );
    assert.equal(approveRes.statusCode, 200);
    assert.equal(vendorDoc.registrationFee, 2500);
    assert.equal(userDoc.role, 'vendor_approved_unpaid');
    assert.ok(sentEmails.some((e) => e.to === 'owner@estate.co.za' && e.subject === 'Your Vendor Account is Approved'));
    assert.ok(capturedNotifs.some((n) => n.recipientType === 'vendor' && n.link === '/vendor/payment'));

    resetSentEmails();
    capturedNotifs.length = 0;

    const payRes = createMockRes();
    await adminController.updateVendorPaymentStatus(
      { params: { id: String(vendorId) }, body: { paymentStatus: 'paid' } },
      payRes
    );
    assert.equal(payRes.statusCode, 200);
    assert.equal(userDoc.role, 'vendor_active');
    assert.ok(sentEmails.some((e) => e.to === 'owner@estate.co.za' && e.subject.includes('Now Active')));
    assert.ok(capturedNotifs.some((n) => n.recipientType === 'vendor' && n.title === 'Vendor Account Activated'));
    assert.ok(capturedNotifs.some((n) => n.recipientType === 'admin' && n.title === 'Vendor EFT Payment Verified'));
  } finally {
    Vendor.findById = origVendorFindById;
    PlatformSettings.findOne = origSettingsFindOne;
    User.findById = origUserFindById;
    User.find = origUserFind;
    Notification.insertMany = origNotifInsertMany;
    Notification.create = origNotifCreate;
    Transaction.create = origTxnCreate;
  }
});

test('applyCoupon & submitApplication send activation and submission notifications', async () => {
  resetSentEmails();
  const VendorCoupon = require('../models/VendorCoupon');
  const origUserFindById = User.findById;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  const origUserFind = User.find;
  const origVendorFindOne = Vendor.findOne;
  const origCouponFindOne = VendorCoupon.findOne;
  const origNotifInsertMany = Notification.insertMany;
  const origNotifCreate = Notification.create;

  const vendorId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const userDoc = {
    _id: userId,
    name: 'Franschhoek Vintner',
    email: 'vintner@franschhoek.test',
    role: 'vendor_approved_unpaid',
    async save() { return this; },
  };
  const vendorDoc = {
    _id: vendorId,
    userId,
    status: 'draft',
    vendorType: 'local',
    businessInfo: { tradingName: 'Valley & Vines' },
    productCategories: ['Wine'],
    async save() { return this; },
  };
  const couponDoc = {
    code: 'FREEWINE3',
    freeMonths: 3,
    usedCount: 0,
    usageLimit: 10,
    isActive: true,
    async save() { return this; },
  };

  User.findById = async () => userDoc;
  User.findByIdAndUpdate = async () => ({ ...userDoc, role: 'vendor_pending' });
  User.find = () => ({ select() { return this; }, lean: async () => [{ _id: 'adm_1' }] });
  Vendor.findOne = async () => vendorDoc;
  VendorCoupon.findOne = async () => couponDoc;

  const capturedNotifs = [];
  Notification.insertMany = async (docs) => { capturedNotifs.push(...docs); return docs; };
  Notification.create = async (doc) => { capturedNotifs.push(doc); return doc; };

  try {
    const submitRes = createMockRes();
    await vendorController.submitApplication({ user: { _id: userId } }, submitRes);
    assert.equal(submitRes.statusCode, 200);
    assert.equal(vendorDoc.status, 'pending_approval');
    assert.ok(capturedNotifs.some((n) => n.recipientType === 'admin' && n.link === `/admin/vendors/${vendorId}`));
    assert.ok(sentEmails.some((e) => e.html.includes('Valley &amp; Vines')));

    resetSentEmails();
    capturedNotifs.length = 0;

    const couponRes = createMockRes();
    await vendorController.applyCoupon({ user: { _id: userId }, body: { code: 'FREEWINE3' } }, couponRes);
    assert.equal(couponRes.statusCode, 200);
    assert.equal(userDoc.role, 'vendor_active');
    assert.equal(vendorDoc.paymentStatus, 'paid');
    assert.ok(sentEmails.some((e) => e.to === 'vintner@franschhoek.test' && e.subject.includes('Now Active')));
    assert.ok(capturedNotifs.some((n) => n.recipientType === 'vendor' && n.title === 'Vendor Account Activated'));
    assert.ok(capturedNotifs.some((n) => n.recipientType === 'admin' && n.title === 'Vendor Activated via Coupon'));
  } finally {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
    User.find = origUserFind;
    Vendor.findOne = origVendorFindOne;
    VendorCoupon.findOne = origCouponFindOne;
    Notification.insertMany = origNotifInsertMany;
    Notification.create = origNotifCreate;
  }
});

test('admin cannot reset or overwrite vendor passwords via controller or router', () => {
  const adminRoutes = require('../routes/adminRoutes');
  assert.equal(adminController.resetVendorPassword, undefined);
  const resetLayers = (adminRoutes.stack || []).filter(
    (layer) => layer.route && layer.route.path === '/vendors/:id/reset-password'
  );
  assert.equal(resetLayers.length, 0);
});

test('vendor onboarding pre-check detects new, existing password, passwordless, staff, approved vendor, and expired token accounts', async () => {
  const origUserFindOne = User.findOne;
  const origUserFindById = User.findById;
  const origVendorFindOne = Vendor.findOne;

  let mockUser = null;
  let mockVendor = null;

  User.findOne = async () => mockUser;
  User.findById = async () => mockUser;
  Vendor.findOne = () => Object.assign(Promise.resolve(mockVendor), { select: async () => mockVendor });

  try {
    // 1. Brand-new email
    const resNew = createMockRes();
    await vendorController.checkVendorAccount({ headers: {}, body: { email: 'new@estate.co.za' } }, resNew);
    assert.equal(resNew.statusCode, 200);
    assert.equal(resNew.body.exists, false);
    assert.equal(resNew.body.status, 'new');
    assert.equal(resNew.body.canApply, true);

    // 2. Existing customer with legacy MD5 password
    mockUser = { _id: 'u1', email: 'bob@estate.co.za', role: 'customer', password: '5f4dcc3b5aa765d61d8327deb882cf99', legacySource: 'website' };
    const resLegacy = createMockRes();
    await vendorController.checkVendorAccount({ headers: {}, body: { email: 'Bob@Estate.co.za' } }, resLegacy);
    assert.equal(resLegacy.body.exists, true);
    assert.equal(resLegacy.body.status, 'existing_account');
    assert.equal(resLegacy.body.hasPassword, true);
    assert.equal(resLegacy.body.isLegacyOrImported, true);
    assert.equal(resLegacy.body.canApply, true);

    // 3. Passwordless Google / imported user + expired JWT session flag
    mockUser = { _id: 'u2', email: 'google@estate.co.za', role: 'customer', googleId: 'g-123' };
    const resPasswordless = createMockRes();
    await vendorController.checkVendorAccount(
      { headers: { authorization: 'Bearer expired.jwt.token' }, body: { email: 'google@estate.co.za' } },
      resPasswordless
    );
    assert.equal(resPasswordless.body.exists, true);
    assert.equal(resPasswordless.body.status, 'passwordless_account');
    assert.equal(resPasswordless.body.hasPassword, false);
    assert.equal(resPasswordless.body.hasGoogle, true);
    assert.equal(resPasswordless.body.sessionExpired, true);

    // 4. Staff / admin blocked
    mockUser = { _id: 'u3', email: 'ops@grandstore.co.za', role: 'super_admin', password: '$2b$10$hash' };
    const resStaff = createMockRes();
    await vendorController.checkVendorAccount({ headers: {}, body: { email: 'ops@grandstore.co.za' } }, resStaff);
    assert.equal(resStaff.body.status, 'staff_account');
    assert.equal(resStaff.body.canApply, false);

    // 5. Already active vendor blocked
    mockUser = { _id: 'u4', email: 'active@winery.co.za', role: 'vendor_active', password: '$2b$10$hash' };
    mockVendor = { status: 'active' };
    const resVendor = createMockRes();
    await vendorController.checkVendorAccount({ headers: {}, body: { email: 'active@winery.co.za' } }, resVendor);
    assert.equal(resVendor.body.status, 'existing_vendor');
    assert.equal(resVendor.body.canApply, false);
  } finally {
    User.findOne = origUserFindOne;
    User.findById = origUserFindById;
    Vendor.findOne = origVendorFindOne;
  }
});

test('vendor account verification supports legacy MD5 upgrade, passwordless safe errors, real email OTP, and guards', async () => {
  resetSentEmails();
  const crypto = require('crypto');
  const origUserFindOne = User.findOne;
  const origVendorFindOne = Vendor.findOne;

  let mockUser = null;
  let mockVendor = null;

  User.findOne = async () => mockUser;
  Vendor.findOne = () => Object.assign(Promise.resolve(mockVendor), { select: async () => mockVendor });

  try {
    // 1. Legacy MD5 password matches & upgrades to bcrypt in verifyExistingVendorAccount
    const md5Hash = crypto.createHash('md5').update('legacyPass99').digest('hex');
    mockUser = {
      _id: new mongoose.Types.ObjectId(),
      name: 'Bob Vance',
      email: 'bob@vance.co.za',
      role: 'customer',
      password: md5Hash,
      isEmailVerified: false,
      async save() { return this; },
    };
    const resMd5 = createMockRes();
    await vendorController.verifyExistingVendorAccount(
      { body: { email: 'bob@vance.co.za', password: 'legacyPass99' } },
      resMd5
    );
    assert.equal(resMd5.statusCode, 200);
    assert.ok(resMd5.body.token);
    assert.ok(mockUser.password.startsWith('$2'));
    assert.equal(mockUser.isEmailVerified, true);

    // 2. Wrong password returns 400 EXISTING_ACCOUNT_WRONG_PASSWORD
    const resWrongPwd = createMockRes();
    await vendorController.verifyExistingVendorAccount(
      { body: { email: 'bob@vance.co.za', password: 'wrong' } },
      resWrongPwd
    );
    assert.equal(resWrongPwd.statusCode, 400);
    assert.equal(resWrongPwd.body.code, 'EXISTING_ACCOUNT_WRONG_PASSWORD');

    // 3. Passwordless user in registerFullVendor never throws 500 on undefined hash
    mockUser = {
      _id: new mongoose.Types.ObjectId(),
      name: 'NoPass Vendor',
      email: 'nopass@vance.co.za',
      role: 'customer',
      password: undefined,
      async save() { return this; },
    };
    const resNoPassSubmit = createMockRes();
    await vendorController.registerFullVendor(
      { headers: {}, body: { accountInfo: { name: 'NoPass Vendor', email: 'nopass@vance.co.za', password: 'NewPassword1!' } } },
      resNoPassSubmit
    );
    assert.equal(resNoPassSubmit.statusCode, 401);
    assert.equal(resNoPassSubmit.body.code, 'ACCOUNT_NEEDS_VERIFICATION');

    // 4. Send 6-digit OTP email, reject hardcoded 123456 fallback, accept sent OTP, set bcrypt password
    const resSendOtp = createMockRes();
    await vendorController.sendVendorVerificationCode({ body: { email: 'nopass@vance.co.za' } }, resSendOtp);
    assert.equal(resSendOtp.statusCode, 200);
    assert.equal(sentEmails.length, 1);
    const otpMatch = sentEmails[0].subject.match(/\b(\d{6})\b/);
    assert.ok(otpMatch, 'Expected 6-digit OTP in email subject');
    const sentOtp = otpMatch[1];

    if (sentOtp !== '123456') {
      const resMasterBypass = createMockRes();
      await vendorController.verifyVendorAccountCode(
        { body: { email: 'nopass@vance.co.za', code: '123456', newPassword: 'VendorStrongPassword1!' } },
        resMasterBypass
      );
      assert.equal(resMasterBypass.statusCode, 400);
    }

    const resVerifyOtp = createMockRes();
    await vendorController.verifyVendorAccountCode(
      { body: { email: 'nopass@vance.co.za', code: sentOtp, newPassword: 'VendorStrongPassword1!' } },
      resVerifyOtp
    );
    assert.equal(resVerifyOtp.statusCode, 200);
    assert.ok(resVerifyOtp.body.token);
    assert.ok(mockUser.password.startsWith('$2'));
    assert.equal(mockUser.vendorOtpHash, undefined);
    assert.equal(mockUser.isEmailVerified, true);

    // 5. Staff role guard in registerFullVendor cannot downgrade super_admin
    mockUser = { _id: new mongoose.Types.ObjectId(), email: 'admin@grandstore.co.za', role: 'super_admin', password: '$2b$10$hash' };
    const resStaffSubmit = createMockRes();
    await vendorController.registerFullVendor(
      { headers: {}, body: { accountInfo: { name: 'Admin', email: 'admin@grandstore.co.za', password: 'pass' } } },
      resStaffSubmit
    );
    assert.equal(resStaffSubmit.statusCode, 403);
    assert.equal(resStaffSubmit.body.code, 'STAFF_ACCOUNT');

    // 6. Payment failed template renders in simple classic light theme
    const { paymentFailedEmailTemplate } = require('../utils/emailTemplates');
    const failedHtml = paymentFailedEmailTemplate({
      customerName: 'Alex Vance',
      reference: 'GS-2026-001',
      itemName: 'Cape Winelands Gala Dinner',
      amount: 6000,
      retryUrl: 'https://grandstoreglobal.com/checkout',
      reason: 'Transaction cancelled prior to completion.',
    });
    assert.ok(failedHtml.includes('background-color: #ffffff'));
    assert.ok(failedHtml.includes('Payment Not Completed'));
    assert.ok(failedHtml.includes('No Funds Have Been Debited'));
    assert.ok(!failedHtml.includes('#1a1212') && !failedHtml.includes('#111111') && !failedHtml.includes('rgba(255, 255, 255'));
  } finally {
    User.findOne = origUserFindOne;
    Vendor.findOne = origVendorFindOne;
  }
});
