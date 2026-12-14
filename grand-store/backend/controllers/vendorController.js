const Vendor = require('../models/Vendor');
const User = require('../models/User');
const PlatformSettings = require('../models/PlatformSettings');
const { createInAppNotification } = require('./notificationController');
const { sendVendorEmail, getAdminEmail } = require('../utils/emailService');
const { cleanStandardEmailTemplate } = require('../utils/emailTemplates');
const { getVendorPlatformConfig, resolveExpectedRegistrationFee, escapeHtml } = require('../utils/vendorPlatformConfig');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const {
  normalizeEmail,
  findUserByEmailCaseInsensitive,
  verifyPasswordAndCheckUpgrade,
} = require('../utils/passwordUtils');

const STAFF_ROLES = new Set(['admin', 'super_admin', 'accountant', 'product_manager']);
const APPROVED_VENDOR_ROLES = new Set(['vendor_active', 'vendor_approved_unpaid']);
const VENDOR_OTP_TTL_MS = 10 * 60 * 1000;
const MAX_VENDOR_OTP_ATTEMPTS = 5;

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

const buildVendorAuthPayload = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || user.phoneNumber || '',
  role: user.role,
  token: generateToken(user._id),
});

const getVendorAccountConflict = (user, existingVendor) => {
  if (!user) return null;
  if (STAFF_ROLES.has(user.role)) {
    return {
      status: 403,
      code: 'STAFF_ACCOUNT',
      message: 'This email belongs to a Grand Store staff or administrator account and cannot be registered as a vendor. Please use a separate business email.',
    };
  }
  if (APPROVED_VENDOR_ROLES.has(user.role) || ['active', 'approved'].includes(existingVendor?.status)) {
    return {
      status: 409,
      code: 'ALREADY_APPROVED_VENDOR',
      message: 'This email already has an approved vendor account on The Grand Store. Please sign in to access your Vendor Dashboard or complete payment.',
    };
  }
  return null;
};

const hashVendorOtp = (email, code) =>
  crypto.createHash('sha256').update(`${normalizeEmail(email)}:${String(code || '').trim()}`).digest('hex');

const findExistingVendorStatus = async (userId) => {
  const query = Vendor.findOne({ userId });
  if (query && typeof query.select === 'function') {
    return query.select('status');
  }
  return query;
};

const resolveTokenUser = async (req) => {
  const authHeader = req.headers?.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { tokenPresent: false, tokenValid: false, user: null };
  }
  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user) return { tokenPresent: true, tokenValid: false, user: null };
    return { tokenPresent: true, tokenValid: true, user };
  } catch (err) {
    return { tokenPresent: true, tokenValid: false, user: null };
  }
};

const getBusinessDisplayName = (vendor, user) =>
  vendor?.businessInfo?.tradingName ||
  vendor?.businessInfo?.legalName ||
  user?.name ||
  'Vendor Partner';

const getVendorPhoneNumber = (vendor, user) =>
  String(
    vendor?.kycInfo?.contactNumber ||
    user?.phone ||
    user?.phoneNumber ||
    ''
  ).trim();

const getVendorContactName = (vendor, user, fallback = 'Vendor Partner') =>
  String(
    user?.name ||
    vendor?.kycInfo?.directorName ||
    fallback
  ).trim();

const buildVendorSummaryTableHtml = ({ vendorName, businessName, email, phone, vendorTypeLabel, categories }) => {
  const rows = [
    ['Vendor Name', vendorName || '-'],
    ['Business / Trading Name', businessName || '-'],
    ['Email Address', email || '-'],
    ['Phone Number', phone || 'Not provided'],
    ...(vendorTypeLabel ? [['Application Path', vendorTypeLabel]] : []),
    ...(categories ? [['Categories', categories]] : []),
  ];

  const rowsHtml = rows.map(([label, val], idx) => {
    const borderBottom = idx < rows.length - 1 ? 'border-bottom: 1px solid #ece7dc;' : '';
    return `
      <tr>
        <td style="padding: 10px 14px; color: #78716c; font-size: 13px; width: 38%; ${borderBottom}">${escapeHtml(label)}</td>
        <td style="padding: 10px 14px; color: #1c1917; font-size: 13px; font-weight: 600; text-align: right; ${borderBottom}">${escapeHtml(val)}</td>
      </tr>`;
  }).join('');

  return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; background-color: #faf8f5; border: 1px solid #e7e0d4; margin: 16px 0 20px 0;">
      ${rowsHtml}
    </table>
  `;
};

const getFrontendBaseUrl = () => process.env.FRONTEND_URL || 'http://localhost:5173';

/** Sends a vendor-channel email safely without throwing on SMTP errors. */
const safeSendVendorEmail = async ({ to, subject, heading, bodyHtml }) => {
  if (!to) return;
  try {
    await sendVendorEmail({
      to,
      subject,
      html: cleanStandardEmailTemplate(
        subject,
        `<h2 style="margin-top:0;color:#111;">${escapeHtml(heading)}</h2>${bodyHtml}`
      ),
    });
  } catch (err) {
    console.error(`Failed to send vendor notification email (${subject}):`, err.message);
  }
};

/** Notifies both the applicant vendor and admins when a vendor application is submitted. */
const notifyVendorApplicationSubmitted = async ({ user, vendor }) => {
  const businessName = getBusinessDisplayName(vendor, user);
  const applicantName = getVendorContactName(vendor, user, businessName);
  const vendorPhone = getVendorPhoneNumber(vendor, user);
  const vendorEmail = user?.email || '-';
  const vendorTypeLabel = vendor?.vendorType === 'international' ? 'International Exporter' : 'Local South Africa';
  const categoriesLabel = (vendor?.productCategories || []).join(', ') || 'None specified';
  const adminPortalUrl = `${getFrontendBaseUrl()}/admin/vendors/${vendor._id}`;
  const adminSummaryTable = buildVendorSummaryTableHtml({
    vendorName: applicantName,
    businessName,
    email: vendorEmail,
    phone: vendorPhone,
    vendorTypeLabel,
    categories: categoriesLabel,
  });
  const vendorSummaryTable = buildVendorSummaryTableHtml({
    vendorName: applicantName,
    businessName,
    email: vendorEmail,
    phone: vendorPhone,
    vendorTypeLabel,
  });

  await Promise.all([
    createInAppNotification({
      recipient: null,
      recipientType: 'admin',
      title: 'New Vendor Application Submitted',
      message: `${applicantName} (${businessName}${vendorPhone ? ` · ${vendorPhone}` : ''}) submitted a ${vendorTypeLabel} vendor application.`,
      type: 'system',
      link: `/admin/vendors/${vendor._id}`,
      metadata: { vendorId: vendor._id, vendorType: vendor?.vendorType || 'local' },
    }),
    createInAppNotification({
      recipient: user?._id,
      recipientType: 'vendor',
      title: 'Application Submitted for Review',
      message: `Your vendor application for ${businessName} has been received and is now under review.`,
      type: 'system',
      link: '/vendor/onboarding',
      metadata: { vendorId: vendor._id },
    }),
    safeSendVendorEmail({
      to: getAdminEmail(),
      subject: `New Vendor Application: ${businessName} (${vendorTypeLabel})`,
      heading: 'New Vendor Application Received',
      bodyHtml: `
        <p>A new vendor partner has completed and submitted their onboarding application.</p>
        ${adminSummaryTable}
        <p><a href="${escapeHtml(adminPortalUrl)}" style="display:inline-block;padding:10px 18px;background:#1c1917;color:#ffffff;text-decoration:none;border-radius:4px;font-size:13px;font-weight:600;">Review Vendor Application</a></p>
      `,
    }),
    safeSendVendorEmail({
      to: user?.email,
      subject: 'Vendor Application Received — The Grand Store',
      heading: 'Application Submitted Successfully',
      bodyHtml: `
        <p>Dear ${escapeHtml(applicantName)},</p>
        <p>Thank you for applying to become a partner on The Grand Store for <strong>${escapeHtml(businessName)}</strong>. A summary of your submitted contact details is below:</p>
        ${vendorSummaryTable}
        <p>Our compliance team will review your submitted documentation and notify you by email once your application is approved, together with your onboarding activation instructions.</p>
      `,
    }),
  ]);
};

exports.checkVendorAccount = async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    const tokenState = await resolveTokenUser(req);
    const sessionExpired = Boolean(tokenState.tokenPresent && !tokenState.tokenValid);

    if (tokenState.user && normalizeEmail(tokenState.user.email) === cleanEmail) {
      const existingVendor = await findExistingVendorStatus(tokenState.user._id);
      const conflict = getVendorAccountConflict(tokenState.user, existingVendor);
      if (conflict) {
        return res.json({
          exists: true,
          authenticated: true,
          canApply: false,
          status: conflict.code === 'STAFF_ACCOUNT' ? 'staff_account' : 'existing_vendor',
          message: conflict.message,
        });
      }
      return res.json({
        exists: true,
        authenticated: true,
        canApply: true,
        status: 'authenticated',
        hasPassword: Boolean(tokenState.user.password),
        hasGoogle: Boolean(tokenState.user.googleId),
      });
    }

    const user = await findUserByEmailCaseInsensitive(User, cleanEmail);
    if (!user) {
      return res.json({
        exists: false,
        authenticated: false,
        canApply: true,
        status: 'new',
        sessionExpired,
      });
    }

    const existingVendor = await findExistingVendorStatus(user._id);
    const conflict = getVendorAccountConflict(user, existingVendor);
    if (conflict) {
      return res.json({
        exists: true,
        authenticated: false,
        canApply: false,
        status: conflict.code === 'STAFF_ACCOUNT' ? 'staff_account' : 'existing_vendor',
        message: conflict.message,
        sessionExpired,
      });
    }

    const hasPassword = Boolean(user.password);
    const isLegacyOrImported = Boolean(
      user.legacySource ||
      user.crmSource === 'import_csv' ||
      (user.password && /^[a-f0-9]{32}$/i.test(user.password))
    );

    return res.json({
      exists: true,
      authenticated: false,
      canApply: true,
      hasPassword,
      hasGoogle: Boolean(user.googleId),
      isLegacyOrImported,
      sessionExpired,
      status: hasPassword ? 'existing_account' : 'passwordless_account',
      message: hasPassword
        ? 'An account with this email already exists on The Grand Store (for example from a retail customer account, wishlist, or earlier site import). Enter your existing password, or verify with a 6-digit email code to set a new password.'
        : 'An existing profile was found for this email without a password (for example from Google Sign-In or an imported customer record). Verify your email with a 6-digit code to set your password and continue.',
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to check account status', error: error.message });
  }
};

exports.verifyExistingVendorAccount = async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');

    if (!cleanEmail || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await findUserByEmailCaseInsensitive(User, cleanEmail);
    if (!user) {
      return res.status(404).json({ message: 'No existing account was found for this email.' });
    }

    const existingVendor = await findExistingVendorStatus(user._id);
    const conflict = getVendorAccountConflict(user, existingVendor);
    if (conflict) {
      return res.status(conflict.status).json({ code: conflict.code, message: conflict.message });
    }

    if (!user.password) {
      return res.status(400).json({
        code: 'ACCOUNT_NEEDS_VERIFICATION',
        message: 'This profile has no password yet. Please verify with a 6-digit email code or Continue with Google.',
      });
    }

    const { isMatch, needsUpgrade } = await verifyPasswordAndCheckUpgrade(password, user);
    if (!isMatch) {
      return res.status(400).json({
        code: 'EXISTING_ACCOUNT_WRONG_PASSWORD',
        message: 'Password did not match the existing account. Re-enter your existing password or verify via a 6-digit email code to set a new password.',
      });
    }

    if (needsUpgrade) {
      user.password = await bcrypt.hash(password, 10);
    }
    user.isEmailVerified = true;
    await user.save();

    return res.json(buildVendorAuthPayload(user));
  } catch (error) {
    res.status(500).json({ message: 'Unable to verify existing account', error: error.message });
  }
};

exports.sendVendorVerificationCode = async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    const user = await findUserByEmailCaseInsensitive(User, cleanEmail);
    if (!user) {
      return res.status(404).json({ message: 'No existing account found for this email. You can create a new password directly in Step 1.' });
    }

    const existingVendor = await findExistingVendorStatus(user._id);
    const conflict = getVendorAccountConflict(user, existingVendor);
    if (conflict) {
      return res.status(conflict.status).json({ code: conflict.code, message: conflict.message });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    user.vendorOtpHash = hashVendorOtp(cleanEmail, code);
    user.vendorOtpExpires = new Date(Date.now() + VENDOR_OTP_TTL_MS);
    user.vendorOtpAttempts = 0;
    await user.save();

    try {
      await sendVendorEmail({
        to: user.email,
        subject: `${code} is your Grand Store Vendor Verification Code`,
        html: cleanStandardEmailTemplate(
          'Verify Your Email — Grand Store Vendor Onboarding',
          `
            <h2 style="margin-top:0;color:#111;">Vendor Onboarding Email Verification</h2>
            <p>Use the 6-digit verification code below to confirm ownership of <strong>${escapeHtml(user.email)}</strong> and continue your Grand Store vendor application. This code expires in 10 minutes.</p>
            <div style="margin:24px 0;padding:18px;background:#111;color:#e1bd70;text-align:center;border-radius:8px;font-size:32px;font-weight:700;letter-spacing:8px;font-family:monospace;">${escapeHtml(code)}</div>
            <p style="font-size:12px;color:#666;">If you did not request this verification code, you can ignore this email.</p>
          `
        ),
      });
    } catch (mailErr) {
      console.error('Failed to send vendor verification code email:', mailErr.message);
      return res.status(502).json({
        message: 'Could not send the verification email right now. Please try again in a moment or use Continue with Google.',
      });
    }

    return res.json({
      success: true,
      message: `A 6-digit verification code has been sent to ${user.email}.`,
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to send verification code', error: error.message });
  }
};

exports.verifyVendorAccountCode = async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const cleanCode = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const contactName = String(req.body?.name || '').trim();

    if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ message: 'Please enter a valid email and 6-digit verification code.' });
    }

    const user = await findUserByEmailCaseInsensitive(User, cleanEmail);
    if (!user) {
      return res.status(404).json({ message: 'Account not found for this email.' });
    }

    const existingVendor = await findExistingVendorStatus(user._id);
    const conflict = getVendorAccountConflict(user, existingVendor);
    if (conflict) {
      return res.status(conflict.status).json({ code: conflict.code, message: conflict.message });
    }

    if (!user.vendorOtpHash || !user.vendorOtpExpires || new Date(user.vendorOtpExpires).getTime() <= Date.now()) {
      return res.status(400).json({ message: 'This verification code has expired or is invalid. Please request a new code.' });
    }

    if ((user.vendorOtpAttempts || 0) >= MAX_VENDOR_OTP_ATTEMPTS) {
      user.vendorOtpHash = undefined;
      user.vendorOtpExpires = undefined;
      await user.save();
      return res.status(429).json({ message: 'Too many incorrect verification attempts. Please request a new code.' });
    }

    const expectedHex = String(user.vendorOtpHash);
    const candidateHex = hashVendorOtp(cleanEmail, cleanCode);
    const hashesMatch =
      expectedHex.length === candidateHex.length &&
      crypto.timingSafeEqual(Buffer.from(expectedHex, 'utf8'), Buffer.from(candidateHex, 'utf8'));

    if (!hashesMatch) {
      user.vendorOtpAttempts = (user.vendorOtpAttempts || 0) + 1;
      if (user.vendorOtpAttempts >= MAX_VENDOR_OTP_ATTEMPTS) {
        user.vendorOtpHash = undefined;
        user.vendorOtpExpires = undefined;
      }
      await user.save();
      return res.status(400).json({ message: 'Invalid verification code. Please check your email and try again.' });
    }

    if (!user.password && !newPassword.trim()) {
      return res.status(400).json({ message: 'Please enter a password for your vendor account.' });
    }

    if (newPassword.trim()) {
      user.password = await bcrypt.hash(newPassword, 10);
    }
    if (contactName && (!user.name || user.name === 'Valued Patron')) {
      user.name = contactName;
    }
    user.vendorOtpHash = undefined;
    user.vendorOtpExpires = undefined;
    user.vendorOtpAttempts = 0;
    user.isEmailVerified = true;
    await user.save();

    return res.json(buildVendorAuthPayload(user));
  } catch (error) {
    res.status(500).json({ message: 'Unable to verify email code', error: error.message });
  }
};

exports.registerFullVendor = async (req, res) => {
  try {
    const { 
      vendorType, 
      sellingCapabilities,
      exportProfile,
      accountInfo, 
      businessInfo, 
      kycInfo, 
      taxInfo, 
      licenceInfo, 
      customsInfo, 
      bankingInfo, 
      productCategories, 
      deliveryInfo, 
      agreements, 
      credentialsInfo, 
      marketInfo, 
      logisticsInfo, 
      storyInfo 
    } = req.body;

    const tokenState = await resolveTokenUser(req);
    let user = tokenState.user;
    let existingVendor = user ? await Vendor.findOne({ userId: user._id }) : null;

    if (!user) {
      if (tokenState.tokenPresent && !tokenState.tokenValid && !accountInfo?.password) {
        return res.status(401).json({
          code: 'SESSION_EXPIRED',
          message: 'Your session expired before submitting. Please verify your email on Step 1 — your application progress has been preserved.',
        });
      }

      if (!accountInfo || !accountInfo.email) {
        return res.status(400).json({ message: 'Account information is required' });
      }

      const cleanEmail = normalizeEmail(accountInfo.email);
      const cleanPhone = String(accountInfo.phone || kycInfo?.contactNumber || '').trim();
      user = await findUserByEmailCaseInsensitive(User, cleanEmail);

      if (!user) {
        if (!accountInfo.password) {
          return res.status(400).json({ message: 'Password is required for new accounts' });
        }
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(accountInfo.password, salt);

        user = await User.create({
          name: String(accountInfo.name || '').trim() || cleanEmail.split('@')[0],
          email: cleanEmail,
          phone: cleanPhone,
          phoneNumber: cleanPhone,
          password: hashedPassword,
          role: 'vendor_pending',
          isEmailVerified: true
        });
      } else {
        existingVendor = await Vendor.findOne({ userId: user._id });
        const conflict = getVendorAccountConflict(user, existingVendor);
        if (conflict) {
          return res.status(conflict.status).json({ code: conflict.code, message: conflict.message });
        }

        if (!user.password) {
          return res.status(401).json({
            code: 'ACCOUNT_NEEDS_VERIFICATION',
            message: 'An existing profile was found for this email without a password (e.g., Google Sign-In or imported customer record). Please verify your email with a 6-digit code on Step 1.',
          });
        }

        if (!accountInfo.password) {
          return res.status(401).json({
            code: 'EXISTING_ACCOUNT_PASSWORD_REQUIRED',
            message: 'Account already exists. Please sign in or verify your email with a 6-digit code on Step 1.',
          });
        }

        const { isMatch, needsUpgrade } = await verifyPasswordAndCheckUpgrade(accountInfo.password, user);
        if (!isMatch) {
          return res.status(401).json({
            code: 'EXISTING_ACCOUNT_WRONG_PASSWORD',
            message: 'Account already exists. Invalid password provided. Please sign in or verify your email on Step 1 to set a new password.',
          });
        }

        if (needsUpgrade) {
          user.password = await bcrypt.hash(accountInfo.password, 10);
        }
        if (accountInfo.name && (!user.name || user.name === 'Valued Patron')) {
          user.name = String(accountInfo.name).trim();
        }
        if (cleanPhone) {
          user.phone = cleanPhone;
          user.phoneNumber = cleanPhone;
        }
        user.role = 'vendor_pending';
        user.isEmailVerified = true;
        await user.save();
      }
    } else {
      const conflict = getVendorAccountConflict(user, existingVendor);
      if (conflict) {
        return res.status(conflict.status).json({ code: conflict.code, message: conflict.message });
      }
      const cleanPhone = String(accountInfo?.phone || kycInfo?.contactNumber || '').trim();
      if (accountInfo?.name && (!user.name || user.name === 'Valued Patron')) {
        user.name = String(accountInfo.name).trim();
      }
      if (cleanPhone) {
        user.phone = cleanPhone;
        user.phoneNumber = cleanPhone;
      }
      user.role = 'vendor_pending';
      user.isEmailVerified = true;
      await user.save();
    }

    // Ensure local KYC contact number is retained even when collected at Step 1
    const submittedPhone = String(accountInfo?.phone || kycInfo?.contactNumber || user?.phone || user?.phoneNumber || '').trim();
    const normalizedKycInfo = {
      ...(kycInfo || {}),
      ...(submittedPhone && !kycInfo?.contactNumber ? { contactNumber: submittedPhone } : {}),
    };

    // Determine selling capability
    const resolvedCapabilities = sellingCapabilities || (vendorType === 'international' ? 'international' : 'domestic');

    // Check if vendor application already exists for this user
    let vendor = existingVendor || await Vendor.findOne({ userId: user._id });
    if (vendor) {
      // Overwrite existing application
      vendor.vendorType = vendorType || 'local';
      vendor.sellingCapabilities = resolvedCapabilities;
      vendor.businessInfo = businessInfo || {};
      vendor.bankingInfo = bankingInfo || {};
      vendor.productCategories = productCategories || [];
      vendor.agreements = { ...agreements, acceptedAt: Date.now() };

      if (exportProfile) {
        vendor.exportProfile = {
          ...vendor.exportProfile?.toObject?.() || {},
          ...exportProfile
        };
      }
      
      if (vendorType === 'international') {
        vendor.credentialsInfo = credentialsInfo || {};
        vendor.marketInfo = marketInfo || {};
        vendor.logisticsInfo = logisticsInfo || {};
        vendor.storyInfo = storyInfo || {};
      } else {
        vendor.kycInfo = normalizedKycInfo;
        vendor.taxInfo = taxInfo || {};
        vendor.licenceInfo = licenceInfo || {};
        vendor.customsInfo = customsInfo || {};
        vendor.deliveryInfo = deliveryInfo || {};
      }
      
      vendor.status = 'pending_approval';
      vendor.onboardingStep = vendorType === 'international' ? 9 : 10;
      await vendor.save();
    } else {
      // Create new vendor application
      const vendorData = {
        userId: user._id,
        vendorType: vendorType || 'local',
        sellingCapabilities: resolvedCapabilities,
        businessInfo: businessInfo || {},
        bankingInfo: bankingInfo || {},
        productCategories: productCategories || [],
        agreements: { ...agreements, acceptedAt: Date.now() },
        status: 'pending_approval',
        onboardingStep: vendorType === 'international' ? 9 : 10
      };

      if (exportProfile) {
        vendorData.exportProfile = exportProfile;
      }
      
      if (vendorType === 'international') {
        vendorData.credentialsInfo = credentialsInfo || {};
        vendorData.marketInfo = marketInfo || {};
        vendorData.logisticsInfo = logisticsInfo || {};
        vendorData.storyInfo = storyInfo || {};
      } else {
        vendorData.kycInfo = normalizedKycInfo;
        vendorData.taxInfo = taxInfo || {};
        vendorData.licenceInfo = licenceInfo || {};
        vendorData.customsInfo = customsInfo || {};
        vendorData.deliveryInfo = deliveryInfo || {};
      }
      
      vendor = await Vendor.create(vendorData);
    }

    await notifyVendorApplicationSubmitted({ user, vendor });

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      token: generateToken(user._id),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getOnboardingProgress = async (req, res) => {
  try {
    let vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      // Create initial draft if not exists
      vendor = await Vendor.create({ userId: req.user._id, status: 'draft' });
    }
    const platformConfig = await getVendorPlatformConfig();
    const vendorObj = typeof vendor.toObject === 'function' ? vendor.toObject() : vendor;
    res.json({
      ...vendorObj,
      configuredRegistrationFee: platformConfig.vendorRegistrationFee,
      bankDetails: platformConfig.bankDetails,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.saveOnboardingProgress = async (req, res) => {
  try {
    const { step, data } = req.body;
    let vendor = await Vendor.findOne({ userId: req.user._id });
    
    if (!vendor) {
      vendor = new Vendor({ userId: req.user._id });
    }

    // Determine which nested object to update based on the step
    switch (step) {
      case 2:
        vendor.businessInfo = { ...vendor.businessInfo, ...data };
        break;
      case 3:
        vendor.kycInfo = { ...vendor.kycInfo, ...data };
        break;
      case 4:
        vendor.taxInfo = { ...vendor.taxInfo, ...data };
        break;
      case 5:
        vendor.licenceInfo = { ...vendor.licenceInfo, ...data };
        break;
      case 6:
        vendor.customsInfo = { ...vendor.customsInfo, ...data };
        break;
      case 7:
        vendor.bankingInfo = { ...vendor.bankingInfo, ...data };
        break;
      case 8:
        vendor.productCategories = data.categories || [];
        break;
      case 9:
        vendor.deliveryInfo = { ...vendor.deliveryInfo, ...data };
        break;
      case 10:
        vendor.agreements = { ...vendor.agreements, ...data, acceptedAt: Date.now() };
        break;
    }

    vendor.onboardingStep = Math.max(vendor.onboardingStep, step + 1);
    await vendor.save();
    
    res.json(vendor);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.uploadDocument = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }
    // Include file metadata so the onboarding UI can identify and label the
    // selected document without relying only on the generated Cloudinary URL.
    res.json({
      url: req.file.path,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.submitApplication = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor application not found' });
    }

    if (vendor.status === 'approved') {
      return res.status(400).json({ message: 'Vendor is already approved' });
    }

    vendor.status = 'pending_approval';
    await vendor.save();

    // Update the user's role to indicate they are pending
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { role: 'vendor_pending' },
      { new: true }
    );

    await notifyVendorApplicationSubmitted({ user: user || req.user, vendor });

    res.json({ message: 'Application submitted successfully', vendor });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.applyCoupon = async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ message: 'Coupon code is required' });

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (user.role !== 'vendor_approved_unpaid') {
      return res.status(400).json({ message: 'User is not in the correct state to apply a coupon' });
    }

    const VendorCoupon = require('../models/VendorCoupon');
    const coupon = await VendorCoupon.findOne({ code: code.toUpperCase(), isActive: true });
    
    if (!coupon) {
      return res.status(400).json({ message: 'Invalid or inactive coupon code' });
    }

    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      return res.status(400).json({ message: 'Coupon usage limit reached' });
    }

    // Update Vendor
    const vendor = await Vendor.findOne({ userId: user._id });
    if (!vendor) return res.status(404).json({ message: 'Vendor profile not found' });

    const freeMonths = coupon.freeMonths || 1;
    const expiryDate = new Date();
    expiryDate.setMonth(expiryDate.getMonth() + freeMonths);

    vendor.couponUsed = coupon.code;
    vendor.couponRedeemedAt = new Date();
    vendor.freeTrialExpiry = expiryDate;
    vendor.trialStatus = 'active';
    vendor.paymentStatus = 'paid'; // Treat as paid while trial is active
    await vendor.save();

    // Update User Role
    user.role = 'vendor_active';
    await user.save();

    // Increment coupon usage
    coupon.usedCount += 1;
    await coupon.save();

    const businessName = getBusinessDisplayName(vendor, user);
    await Promise.all([
      createInAppNotification({
        recipient: user._id,
        recipientType: 'vendor',
        title: 'Vendor Account Activated',
        message: `Coupon ${coupon.code} applied! Your vendor storefront for ${businessName} is now active.`,
        type: 'maintenance_fee',
        link: '/vendor/dashboard',
      }),
      createInAppNotification({
        recipient: null,
        recipientType: 'admin',
        title: 'Vendor Activated via Coupon',
        message: `${businessName} redeemed registration coupon ${coupon.code} and is now active.`,
        type: 'maintenance_fee',
        link: `/admin/vendors/${vendor._id}`,
      }),
      safeSendVendorEmail({
        to: user.email,
        subject: 'Your Vendor Storefront Is Now Active — The Grand Store',
        heading: 'Welcome to The Grand Store Vendor Portal',
        bodyHtml: `
          <p>Dear ${escapeHtml(user.name || businessName)},</p>
          <p>Your registration coupon (<strong>${escapeHtml(coupon.code)}</strong>) has been applied and your storefront for <strong>${escapeHtml(businessName)}</strong> is now live.</p>
          <p><a href="${escapeHtml(getFrontendBaseUrl())}/vendor/dashboard" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:4px;">Open Vendor Dashboard</a></p>
        `,
      }),
    ]);

    res.json({ message: 'Coupon applied successfully. Trial is now active.', freeTrialExpiry: expiryDate });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.processVendorPayment = async (vendorId) => {
  try {
    const vendor = await Vendor.findById(vendorId);
    if (!vendor) {
      console.error(`Vendor not found for payment processing: ${vendorId}`);
      return;
    }

    if (vendor.paymentStatus === 'paid') {
      console.log(`processVendorPayment: Vendor ${vendorId} registration fee already paid (idempotent)`);
      return vendor;
    }

    vendor.paymentStatus = 'paid';
    vendor.paidAt = new Date();

    // Initialize Monthly Maintenance & Registration Fees from PlatformSettings
    const platformConfig = await getVendorPlatformConfig();
    const monthlyFee = platformConfig.vendorMonthlyMaintenanceFee;
    const regFee = resolveExpectedRegistrationFee(vendor, platformConfig);
    if (!vendor.registrationFee || vendor.registrationFee <= 0) {
      vendor.registrationFee = regFee;
    }
    const regRef = `REG-${vendor._id}`;
    const gsRef = `GS-${new Date().getFullYear().toString().slice(-2)}-VND-REG-${vendor._id}-${Date.now().toString().slice(-6)}`;

    vendor.maintenanceFee = {
      amount: monthlyFee,
      status: 'paid',
      lastPaidAt: new Date(),
      nextDueAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      paymentHistory: [{
        amount: regFee,
        paidAt: new Date(),
        paymentMethod: 'PayFast',
        reference: regRef,
        gsReference: gsRef,
        status: 'cleared'
      }]
    };

    await vendor.save();

    const user = await User.findById(vendor.userId);
    if (user && user.role === 'vendor_approved_unpaid') {
      user.role = 'vendor_active';
      await user.save();
    }
    
    // Create Transaction record
    const Transaction = require('../models/Transaction');
    if (Transaction) {
      try {
        await Transaction.create({
          gsReference: gsRef,
          type: 'payment',
          module: 'vendor',
          amount: regFee,
          netAmount: regFee,
          currency: 'ZAR',
          customer: vendor.userId,
          vendor: vendor.userId,
          gateway: 'PayFast',
          gatewayTransactionId: regRef,
          status: 'cleared',
          description: `Vendor Registration Fee - ${vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor'}`
        });
      } catch (txnErr) {
        console.error('Failed to create Transaction record for vendor registration payment:', txnErr);
      }
    }

    // In-app notification for vendor
    await createInAppNotification({
      recipient: vendor.userId,
      recipientType: 'vendor',
      title: 'Vendor Account Activated',
      message: `Registration fee received! Your vendor privileges and storefront are now active. Your first monthly maintenance fee of R ${monthlyFee} will be due in 30 days.`,
      type: 'maintenance_fee',
      link: '/vendor/dashboard'
    });

    // In-app notification for admin
    await createInAppNotification({
      recipient: null,
      recipientType: 'admin',
      title: 'Vendor Registration Fee Received',
      message: `${vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor'} paid R ${regFee} registration fee. Account is now active.`,
      type: 'maintenance_fee',
      link: `/admin/vendors/${vendor._id}`
    });

    const businessName = getBusinessDisplayName(vendor, user);
    await Promise.all([
      safeSendVendorEmail({
        to: user?.email,
        subject: 'Vendor Activation Confirmed — The Grand Store',
        heading: 'Your Vendor Account Is Now Active',
        bodyHtml: `
          <p>Dear ${escapeHtml(user?.name || businessName)},</p>
          <p>Your registration payment of <strong>R ${escapeHtml(regFee.toFixed(2))}</strong> for <strong>${escapeHtml(businessName)}</strong> has been confirmed.</p>
          <p>Your vendor portal and storefront privileges are now unlocked. Your first recurring monthly maintenance fee of R ${escapeHtml(Number(monthlyFee).toFixed(2))} will be due in 30 days.</p>
          <p><a href="${escapeHtml(getFrontendBaseUrl())}/vendor/dashboard" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:4px;">Open Vendor Dashboard</a></p>
        `,
      }),
      safeSendVendorEmail({
        to: getAdminEmail(),
        subject: `Vendor Registration Paid: ${businessName} (R ${regFee})`,
        heading: 'Vendor Registration Fee Received',
        bodyHtml: `
          <p><strong>${escapeHtml(businessName)}</strong> completed PayFast registration payment of <strong>R ${escapeHtml(regFee.toFixed(2))}</strong> and has been activated as a live vendor.</p>
          <p><a href="${escapeHtml(getFrontendBaseUrl())}/admin/vendors/${vendor._id}">View Vendor Profile</a></p>
        `,
      }),
    ]);

  } catch (error) {
    console.error('Error processing vendor payment:', error);
  }
};

exports.getStoreProfile = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor application not found' });
    }
    res.json({
      businessName: vendor.businessInfo?.legalName || '',
      logoUrl: vendor.businessInfo?.logoUrl || '',
      bannerUrl: vendor.businessInfo?.bannerUrl || '',
      story: vendor.businessInfo?.story || '',
      vendorId: vendor.userId
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updateStoreProfile = async (req, res) => {
  try {
    const { businessName, logoUrl, bannerUrl, story } = req.body;
    let vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor application not found' });
    }

    if (!vendor.businessInfo) vendor.businessInfo = {};
    if (businessName !== undefined) vendor.businessInfo.legalName = businessName;
    if (logoUrl !== undefined) vendor.businessInfo.logoUrl = logoUrl;
    if (bannerUrl !== undefined) vendor.businessInfo.bannerUrl = bannerUrl;
    if (story !== undefined) vendor.businessInfo.story = story;

    await vendor.save();
    res.json({ message: 'Store profile updated successfully', businessInfo: vendor.businessInfo });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.submitProof = async (req, res) => {
  try {
    const { proofUrl } = req.body;
    if (!proofUrl) {
      return res.status(400).json({ message: 'No proof URL provided' });
    }
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor application not found' });
    }
    vendor.proofOfPaymentUrl = proofUrl;
    vendor.paymentStatus = 'awaiting_verification';
    await vendor.save();

    const [user, platformConfig] = await Promise.all([
      User.findById(req.user._id),
      getVendorPlatformConfig(),
    ]);
    const businessName = getBusinessDisplayName(vendor, user);
    const contactName = getVendorContactName(vendor, user, businessName);
    const contactPhone = getVendorPhoneNumber(vendor, user);
    const expectedFee = resolveExpectedRegistrationFee(vendor, platformConfig);
    const adminPortalUrl = `${getFrontendBaseUrl()}/admin/vendors/${vendor._id}`;
    const proofSummaryTable = buildVendorSummaryTableHtml({
      vendorName: contactName,
      businessName,
      email: user?.email || req.user?.email || '-',
      phone: contactPhone,
    });

    await Promise.all([
      createInAppNotification({
        recipient: null,
        recipientType: 'admin',
        title: 'Vendor Registration EFT Proof Uploaded',
        message: `${businessName} uploaded EFT proof of payment for registration fee (R ${expectedFee}). Review and verify in Admin Portal.`,
        type: 'maintenance_fee',
        link: `/admin/vendors/${vendor._id}`,
        metadata: { vendorId: vendor._id, proofUrl, expectedFee },
      }),
      createInAppNotification({
        recipient: req.user._id,
        recipientType: 'vendor',
        title: 'Proof of Payment Submitted',
        message: 'Your EFT proof of payment has been received and is awaiting admin verification.',
        type: 'maintenance_fee',
        link: '/vendor/payment',
      }),
      safeSendVendorEmail({
        to: getAdminEmail(),
        subject: `Vendor EFT Proof Uploaded: ${businessName}`,
        heading: 'Registration EFT Proof Ready for Verification',
        bodyHtml: `
          <p><strong>${escapeHtml(businessName)}</strong> uploaded a proof of payment for their vendor registration fee (expected <strong>R ${escapeHtml(expectedFee.toFixed(2))}</strong>).</p>
          ${proofSummaryTable}
          <p><a href="${escapeHtml(proofUrl)}" target="_blank" rel="noopener noreferrer">Open Uploaded Proof Document</a></p>
          <p><a href="${escapeHtml(adminPortalUrl)}" style="display:inline-block;padding:10px 18px;background:#1c1917;color:#ffffff;text-decoration:none;border-radius:4px;font-size:13px;font-weight:600;">Verify Payment in Admin Portal</a></p>
        `,
      }),
    ]);

    res.json({ message: 'Proof submitted successfully', vendor });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getMaintenanceFeeStatus = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor application not found' });
    }

    const platformConfig = await getVendorPlatformConfig();
    const defaultMonthlyFee = platformConfig.vendorMonthlyMaintenanceFee;
    const graceDays = platformConfig.vendorMaintenanceGraceDays;

    // If maintenanceFee subdocument is not yet initialized, initialize with defaults
    if (!vendor.maintenanceFee || !vendor.maintenanceFee.nextDueAt) {
      vendor.maintenanceFee = {
        amount: defaultMonthlyFee,
        status: 'paid',
        lastPaidAt: vendor.createdAt || new Date(),
        nextDueAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        paymentHistory: []
      };
      await vendor.save();
    }

    const now = new Date();
    const nextDue = new Date(vendor.maintenanceFee.nextDueAt);
    const msDiff = nextDue.getTime() - now.getTime();
    const daysRemaining = Math.ceil(msDiff / (1000 * 60 * 60 * 24));

    // Evaluate live status (preserve awaiting_verification if manual EFT proof submitted)
    let currentStatus = vendor.maintenanceFee.status === 'awaiting_verification' ? 'awaiting_verification' : 'paid';
    if (currentStatus !== 'awaiting_verification') {
      if (daysRemaining <= 0) {
        if (Math.abs(daysRemaining) <= graceDays) {
          currentStatus = 'due';
        } else {
          currentStatus = 'overdue';
        }
      } else if (daysRemaining <= 5) {
        currentStatus = 'due';
      } else {
        currentStatus = 'paid';
      }
    }

    if (vendor.maintenanceFee.status !== currentStatus) {
      vendor.maintenanceFee.status = currentStatus;
      await vendor.save();
    }

    const bankDetails = platformConfig.bankDetails;

    res.json({
      vendorId: vendor._id,
      reference: `MNF-${vendor._id.toString().slice(-6).toUpperCase()}`,
      amount: vendor.maintenanceFee.amount || defaultMonthlyFee,
      configuredMonthlyFee: defaultMonthlyFee,
      status: currentStatus,
      proofOfPaymentUrl: vendor.maintenanceFee.proofOfPaymentUrl || null,
      lastPaidAt: vendor.maintenanceFee.lastPaidAt,
      nextDueAt: vendor.maintenanceFee.nextDueAt,
      daysRemaining,
      graceDays,
      bankDetails,
      paymentHistory: vendor.maintenanceFee.paymentHistory || []
    });
  } catch (error) {
    console.error('Error fetching maintenance fee status:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

const processMaintenanceFeePayment = async (vendorId, { paymentMethod = 'PayFast / Card', reference = null, amount = null } = {}) => {
  const vendor = await Vendor.findById(vendorId);
  if (!vendor) throw new Error('Vendor not found');

  let defaultMonthlyFee = 500;
  try {
    const PlatformSettings = require('../models/PlatformSettings');
    const settings = await PlatformSettings.findOne();
    if (settings && settings.vendorMonthlyMaintenanceFee !== undefined) {
      defaultMonthlyFee = settings.vendorMonthlyMaintenanceFee;
    }
  } catch (e) {
    console.error("Error reading platform settings", e);
  }

  const feeAmount = amount || vendor.maintenanceFee?.amount || defaultMonthlyFee;
  const payRef = reference || `MNF-${vendor._id}-${Date.now().toString().slice(-6)}`;
  const gsRef = `GS-${new Date().getFullYear().toString().slice(-2)}-VND-MNF-${Date.now()}`;

  // Idempotency check: if this payment reference was already recorded, skip duplicate advance
  if (Array.isArray(vendor.maintenanceFee?.paymentHistory)) {
    const isAlreadyRecorded = vendor.maintenanceFee.paymentHistory.some(
      (h) => (reference && h.reference === reference) || (payRef && h.reference === payRef)
    );
    if (isAlreadyRecorded) {
      console.log(`processMaintenanceFeePayment: Payment ${payRef} already recorded for vendor ${vendorId} (idempotent duplicate)`);
      return vendor;
    }
  }

  // Advance nextDueAt by 30 days
  const currentDue = (vendor.maintenanceFee?.nextDueAt && new Date(vendor.maintenanceFee.nextDueAt) > new Date())
    ? new Date(vendor.maintenanceFee.nextDueAt)
    : new Date();
  const newNextDue = new Date(currentDue.getTime() + 30 * 24 * 60 * 60 * 1000);

  if (!vendor.maintenanceFee) vendor.maintenanceFee = {};
  vendor.maintenanceFee.amount = feeAmount;
  vendor.maintenanceFee.status = 'paid';
  vendor.maintenanceFee.lastPaidAt = new Date();
  vendor.maintenanceFee.nextDueAt = newNextDue;
  vendor.paymentStatus = 'paid';
  if (!vendor.paidAt) {
    vendor.paidAt = new Date();
  }

  if (!Array.isArray(vendor.maintenanceFee.paymentHistory)) {
    vendor.maintenanceFee.paymentHistory = [];
  }

  vendor.maintenanceFee.paymentHistory.unshift({
    amount: feeAmount,
    paidAt: new Date(),
    paymentMethod,
    reference: payRef,
    gsReference: gsRef,
    status: 'cleared'
  });

  await vendor.save();

  // Create Transaction Record
  try {
    const Transaction = require('../models/Transaction');
    await Transaction.create({
      gsReference: gsRef,
      type: 'payment',
      module: 'vendor',
      amount: Number(feeAmount),
      netAmount: Number(feeAmount),
      currency: 'ZAR',
      customer: vendor.userId,
      vendor: vendor.userId,
      gateway: paymentMethod,
      gatewayTransactionId: payRef,
      status: 'cleared',
      description: `Monthly Maintenance Fee - ${vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor'}`
    });
  } catch (txnErr) {
    console.error('Failed to create Transaction record for maintenance fee:', txnErr);
  }

  // Ensure user has vendor_active role if approved
  const User = require('../models/User');
  const user = await User.findById(vendor.userId);
  if (user && (user.role === 'vendor_approved_unpaid' || user.role === 'vendor_suspended')) {
    user.role = 'vendor_active';
    await user.save();
  }

  // In-app notification for vendor
  await createInAppNotification({
    recipient: vendor.userId,
    recipientType: 'vendor',
    title: 'Monthly Maintenance Fee Paid',
    message: `Your monthly maintenance fee of R ${feeAmount} has been processed successfully. Store privileges are active through ${newNextDue.toLocaleDateString()}.`,
    type: 'maintenance_fee',
    link: '/vendor/dashboard'
  });

  // In-app notification for admin
  await createInAppNotification({
    recipient: null,
    recipientType: 'admin',
    title: 'Vendor Maintenance Fee Received',
    message: `${vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor'} paid R ${feeAmount} maintenance renewal (${payRef}).`,
    type: 'maintenance_fee',
    link: `/admin/vendors/${vendor._id}`
  });

  // Automated email receipt to vendor (with BCC to admin if configured)
  try {
    const { sendEmail } = require('../utils/emailService');
    const { vendorMaintenanceFeePaidTemplate } = require('../utils/emailTemplates');
    if (user && user.email) {
      const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_USER;
      await sendEmail({
        to: user.email,
        bcc: adminEmail && adminEmail !== user.email ? adminEmail : undefined,
        subject: `Monthly Maintenance Fee Receipt - R ${Number(feeAmount).toFixed(2)} (${payRef})`,
        html: vendorMaintenanceFeePaidTemplate({
          vendorName: user.name || 'Vendor Partner',
          businessName: vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName,
          amount: feeAmount,
          paymentMethod,
          reference: payRef,
          paidAt: new Date(),
          nextDueAt: newNextDue
        })
      });
      console.log(`Automated maintenance fee receipt email sent to ${user.email} (${payRef})`);
    }
  } catch (emailErr) {
    console.error('Failed to send vendor maintenance fee automated email:', emailErr);
  }

  return vendor;
};

exports.processMaintenanceFeePayment = processMaintenanceFeePayment;

exports.payMaintenanceFee = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor application not found' });
    }

    const paymentMethod = req.body.paymentMethod || 'PayFast / Card';
    const reference = req.body.reference || `MNF-${vendor._id}-${Date.now().toString().slice(-6)}`;

    const updatedVendor = await processMaintenanceFeePayment(vendor._id, {
      paymentMethod,
      reference
    });

    res.json({
      message: 'Monthly maintenance fee paid successfully',
      maintenanceFee: updatedVendor.maintenanceFee
    });
  } catch (error) {
    console.error('Error paying maintenance fee:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.submitMaintenanceFeeProof = async (req, res) => {
  try {
    const { proofUrl, reference, amount } = req.body;
    if (!proofUrl) {
      return res.status(400).json({ message: 'No proof of payment document provided' });
    }
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor application not found' });
    }

    const payRef = reference || `EFT-MNF-${vendor._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`;

    if (!vendor.maintenanceFee) vendor.maintenanceFee = {};
    vendor.maintenanceFee.proofOfPaymentUrl = proofUrl;
    vendor.maintenanceFee.status = 'awaiting_verification';

    if (!Array.isArray(vendor.maintenanceFee.paymentHistory)) {
      vendor.maintenanceFee.paymentHistory = [];
    }

    vendor.maintenanceFee.paymentHistory.unshift({
      amount: amount || vendor.maintenanceFee.amount || 500,
      paidAt: new Date(),
      paymentMethod: 'Manual EFT / Bank Transfer',
      reference: payRef,
      status: 'pending_verification',
      proofUrl
    });

    await vendor.save();

    await createInAppNotification({
      recipient: null,
      recipientType: 'admin',
      title: 'Vendor Maintenance Fee EFT Submitted',
      message: `${vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor'} submitted EFT proof of payment (${payRef}) for monthly maintenance fee.`,
      type: 'maintenance_fee',
      link: `/admin/vendors/${vendor._id}`
    });

    await createInAppNotification({
      recipient: vendor.userId,
      recipientType: 'vendor',
      title: 'EFT Proof of Payment Received',
      message: `Your proof of payment (${payRef}) for the monthly maintenance fee has been submitted and is awaiting admin verification.`,
      type: 'maintenance_fee',
      link: '/vendor/dashboard'
    });

    res.json({
      message: 'Proof of payment submitted successfully. Your payment is awaiting admin verification.',
      vendor
    });
  } catch (error) {
    console.error('Error submitting maintenance fee proof:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// @desc    Get Vendor Banking Information
// @route   GET /api/vendor/banking
// @access  Private/Vendor
exports.getVendorBanking = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor profile not found' });
    }

    const Wallet = require('../models/Wallet');
    const wallet = await Wallet.findOne({ vendorId: req.user._id });

    // Fall back to wallet payoutDetails if vendor.bankingInfo has missing values
    const bankingInfo = vendor.bankingInfo || wallet?.payoutDetails || {
      bankName: '',
      accountName: '',
      accountNumber: '',
      branchCode: '',
      accountType: 'Cheque / Current',
      swiftCode: '',
      bankConfirmationUrl: '',
      payoutPreference: 'Monthly',
      isVerified: false
    };

    res.json({
      bankingInfo: {
        bankName: bankingInfo.bankName || '',
        accountName: bankingInfo.accountName || vendor.businessInfo?.legalName || vendor.businessInfo?.tradingName || req.user.name || '',
        accountNumber: bankingInfo.accountNumber || '',
        branchCode: bankingInfo.branchCode || '',
        accountType: bankingInfo.accountType || 'Cheque / Current',
        swiftCode: bankingInfo.swiftCode || '',
        bankConfirmationUrl: bankingInfo.bankConfirmationUrl || '',
        payoutPreference: bankingInfo.payoutPreference || 'Monthly',
        isVerified: Boolean(bankingInfo.isVerified),
        verifiedAt: bankingInfo.verifiedAt || null,
        updatedAt: bankingInfo.updatedAt || vendor.updatedAt || null
      },
      businessName: vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || ''
    });
  } catch (error) {
    console.error('Get Vendor Banking Error:', error);
    res.status(500).json({ message: 'Server error fetching bank details', error: error.message });
  }
};

// @desc    Update Vendor Banking Information
// @route   PUT /api/vendor/banking
// @access  Private/Vendor
exports.updateVendorBanking = async (req, res) => {
  try {
    const { bankName, accountName, accountNumber, branchCode, accountType, swiftCode, bankConfirmationUrl, payoutPreference } = req.body;

    if (!bankName || !accountName || !accountNumber || !branchCode) {
      return res.status(400).json({ message: 'Bank Name, Account Holder Name, Account Number, and Branch Code are required.' });
    }

    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ message: 'Vendor profile not found' });
    }

    const cleanBank = {
      bankName: String(bankName).trim(),
      accountName: String(accountName).trim(),
      accountNumber: String(accountNumber).trim(),
      branchCode: String(branchCode).trim(),
      accountType: accountType ? String(accountType).trim() : 'Cheque / Current',
      swiftCode: swiftCode ? String(swiftCode).trim() : '',
      bankConfirmationUrl: bankConfirmationUrl ? String(bankConfirmationUrl).trim() : (vendor.bankingInfo?.bankConfirmationUrl || ''),
      payoutPreference: ['Weekly', 'Fortnightly', 'Monthly'].includes(payoutPreference) ? payoutPreference : (vendor.bankingInfo?.payoutPreference || 'Monthly'),
      isVerified: vendor.bankingInfo?.isVerified ?? false,
      updatedAt: new Date()
    };

    vendor.bankingInfo = {
      ...vendor.bankingInfo,
      ...cleanBank
    };
    await vendor.save();

    // Synchronize to Wallet
    const Wallet = require('../models/Wallet');
    await Wallet.findOneAndUpdate(
      { vendorId: req.user._id },
      {
        $set: {
          'payoutDetails.bankName': cleanBank.bankName,
          'payoutDetails.accountName': cleanBank.accountName,
          'payoutDetails.accountNumber': cleanBank.accountNumber,
          'payoutDetails.branchCode': cleanBank.branchCode,
          'payoutDetails.accountType': cleanBank.accountType,
          'payoutDetails.swiftCode': cleanBank.swiftCode,
          'payoutDetails.bankConfirmationUrl': cleanBank.bankConfirmationUrl,
          'payoutDetails.updatedAt': new Date()
        }
      },
      { upsert: true, new: true }
    );

    // Synchronize to User account
    await User.findByIdAndUpdate(req.user._id, {
      $set: {
        'bankAccountDetails.bankName': cleanBank.bankName,
        'bankAccountDetails.accountHolder': cleanBank.accountName,
        'bankAccountDetails.accountNumber': cleanBank.accountNumber,
        'bankAccountDetails.branchCode': cleanBank.branchCode,
        'bankAccountDetails.updatedAt': new Date()
      }
    });

    // Notify Admin of banking update
    try {
      await createInAppNotification({
        recipient: null,
        recipientType: 'admin',
        title: 'Vendor Bank Details Updated',
        message: `${vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || req.user.name} updated settlement banking details (${cleanBank.bankName} - ***${cleanBank.accountNumber.slice(-4)}).`,
        type: 'vendor_banking',
        link: `/admin/vendors/${vendor._id}`
      });
    } catch (notifErr) {
      console.warn('Failed to send admin notification for bank update:', notifErr.message);
    }

    res.json({
      message: 'Bank details saved successfully',
      bankingInfo: vendor.bankingInfo
    });
  } catch (error) {
    console.error('Update Vendor Banking Error:', error);
    res.status(500).json({ message: 'Failed to update bank details', error: error.message });
  }
};

// --- B2B International Trade: Export Capability Profile ---
exports.getExportProfile = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor account not found' });
    }

    res.json({
      success: true,
      sellingCapabilities: vendor.sellingCapabilities || 'domestic',
      exportProfile: vendor.exportProfile || {
        approvalStatus: 'not_applied',
        businessType: vendor.businessInfo?.businessType || 'winery',
        exportExperience: 'first_time',
        supplyCapacity: {},
        logisticsCapabilities: {},
        markets: {},
        tradeTerms: {},
        documents: []
      }
    });
  } catch (err) {
    console.error('Error fetching export profile:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch export profile', error: err.message });
  }
};

exports.updateExportProfile = async (req, res) => {
  try {
    const { sellingCapabilities, exportProfile } = req.body;
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor account not found' });
    }

    if (sellingCapabilities) {
      vendor.sellingCapabilities = sellingCapabilities;
    }

    if (exportProfile) {
      const existingStatus = vendor.exportProfile?.approvalStatus || 'not_applied';
      const newStatus = (sellingCapabilities === 'international' || sellingCapabilities === 'both') && existingStatus === 'not_applied'
        ? 'pending_approval'
        : existingStatus;

      vendor.exportProfile = {
        ...(vendor.exportProfile?.toObject ? vendor.exportProfile.toObject() : vendor.exportProfile || {}),
        ...exportProfile,
        approvalStatus: newStatus
      };
    }

    await vendor.save();

    res.json({
      success: true,
      message: 'Export capability profile saved successfully',
      sellingCapabilities: vendor.sellingCapabilities,
      exportProfile: vendor.exportProfile
    });
  } catch (err) {
    console.error('Error updating export profile:', err);
    res.status(500).json({ success: false, message: 'Failed to update export profile', error: err.message });
  }
};

exports.getVendorTradeRfqs = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    const Product = require('../models/Product');
    const ExportEnquiry = require('../models/ExportEnquiry');

    // Vendor identifier can be stored as either vendor._id or vendor.userId
    const vendorIds = [vendor._id, vendor.userId].filter(Boolean);

    const vendorProducts = await Product.find({ vendorId: { $in: vendorIds } }).select('_id');
    const productIds = vendorProducts.map(p => p._id);

    // Identify parents that have child split RFQs so vendors only see their clean assigned RFQs
    const childEnquiries = await ExportEnquiry.find({
      parentEnquiryId: { $ne: null }
    }).select('parentEnquiryId');
    const parentIdsWithChildren = childEnquiries.map(c => c.parentEnquiryId).filter(Boolean);

    const rfqs = await ExportEnquiry.find({
      _id: { $nin: parentIdsWithChildren },
      $or: [
        { vendorId: { $in: vendorIds } },
        { 'vendorQuotes.vendorId': { $in: vendorIds } },
        { 'itemsRequested.vendorId': { $in: vendorIds } },
        { 'itemsRequested.productId': { $in: productIds } }
      ]
    }).sort({ createdAt: -1 });

    return res.json({ success: true, rfqs });
  } catch (err) {
    console.error('Error fetching vendor trade RFQs:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve trade RFQs', error: err.message });
  }
};

exports.submitVendorQuote = async (req, res) => {
  try {
    const { id } = req.params;
    const { quotedPricePerUnit, currency, leadTimeDays, notes } = req.body;

    const vendor = await Vendor.findOne({ userId: req.user._id });
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    const ExportEnquiry = require('../models/ExportEnquiry');
    const enquiry = await ExportEnquiry.findById(id);
    if (!enquiry) return res.status(404).json({ success: false, message: 'Export enquiry not found' });

    if (!enquiry.vendorQuotes) enquiry.vendorQuotes = [];
    
    const vendorIdStrings = [String(vendor._id), String(vendor.userId)];
    const existingQuoteIndex = enquiry.vendorQuotes.findIndex(q => vendorIdStrings.includes(String(q.vendorId)));
    const quoteData = {
      vendorId: vendor._id,
      quotedPricePerUnit: Number(quotedPricePerUnit),
      currency: currency || enquiry.currency || 'USD',
      leadTimeDays: Number(leadTimeDays) || 14,
      notes: notes || '',
      submittedAt: new Date(),
      status: 'submitted'
    };

    if (existingQuoteIndex >= 0) {
      enquiry.vendorQuotes[existingQuoteIndex] = quoteData;
    } else {
      enquiry.vendorQuotes.push(quoteData);
    }

    if (enquiry.stage === 'enquiry_received') {
      enquiry.stage = 'quote_pending';
    }

    await enquiry.save();

    return res.json({ success: true, message: 'Quotation submitted successfully to Grand Store Trade Directorate', quote: quoteData });
  } catch (err) {
    console.error('Error submitting vendor quote:', err);
    res.status(500).json({ success: false, message: 'Failed to submit quote', error: err.message });
  }
};


