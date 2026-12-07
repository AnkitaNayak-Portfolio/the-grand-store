const PlatformSettings = require('../models/PlatformSettings');

const DEFAULT_VENDOR_REGISTRATION_FEE = 2500;
const DEFAULT_VENDOR_MONTHLY_FEE = 500;
const DEFAULT_VENDOR_GRACE_DAYS = 7;

const DEFAULT_BANK_DETAILS = {
  bankName: 'Standard Bank',
  accountName: 'The Grand Store PTY LTD',
  accountNumber: '0123456789',
  branchCode: '051001',
  accountType: 'Business Cheque',
  swiftCode: 'SBZAJJ',
  referenceNote: 'Use Order ID or Bidder Number as deposit reference',
};

/**
 * Extracts normalized platform bank details from settings, honoring customized
 * bankDetailsList entries first and falling back to bankDetails and defaults.
 */
function extractBankDetails(settings) {
  const fromObject = settings?.bankDetails || {};
  const listResolved = {};

  if (Array.isArray(settings?.bankDetailsList)) {
    for (const item of settings.bankDetailsList) {
      if (!item || !item.key || !item.value) continue;
      const k = String(item.key).toLowerCase().replace(/[^a-z0-9]/g, '');
      const val = String(item.value).trim();
      if (!val) continue;
      if (k.includes('bankname') || k === 'bank') listResolved.bankName = val;
      else if (k.includes('accountname') || k.includes('accountholder') || k.includes('holder') || k.includes('beneficiary')) listResolved.accountName = val;
      else if (k.includes('accountnumber') || k.includes('accountno') || k === 'account') listResolved.accountNumber = val;
      else if (k.includes('branchcode') || k.includes('branch') || k.includes('clearingcode')) listResolved.branchCode = val;
      else if (k.includes('accounttype') || k === 'type') listResolved.accountType = val;
      else if (k.includes('swift') || k.includes('bic')) listResolved.swiftCode = val;
      else if (k.includes('reference') || k === 'ref') listResolved.referenceNote = val;
    }
  }

  return {
    bankName: listResolved.bankName || fromObject.bankName || DEFAULT_BANK_DETAILS.bankName,
    accountName: listResolved.accountName || fromObject.accountName || DEFAULT_BANK_DETAILS.accountName,
    accountNumber: listResolved.accountNumber || fromObject.accountNumber || DEFAULT_BANK_DETAILS.accountNumber,
    branchCode: listResolved.branchCode || fromObject.branchCode || DEFAULT_BANK_DETAILS.branchCode,
    accountType: listResolved.accountType || fromObject.accountType || DEFAULT_BANK_DETAILS.accountType,
    swiftCode: listResolved.swiftCode || fromObject.swiftCode || DEFAULT_BANK_DETAILS.swiftCode,
    referenceNote: listResolved.referenceNote || fromObject.referenceNote || DEFAULT_BANK_DETAILS.referenceNote,
  };
}

/**
 * Resolves normalized vendor fee settings and bank details from a settings document.
 */
function resolveVendorPlatformConfig(settings) {
  const regFeeNum = Number(settings?.vendorRegistrationFee);
  const monthlyNum = settings?.vendorMonthlyMaintenanceFee;
  const graceNum = settings?.vendorMaintenanceGraceDays;

  return {
    vendorRegistrationFee: Number.isFinite(regFeeNum) && regFeeNum > 0
      ? regFeeNum
      : DEFAULT_VENDOR_REGISTRATION_FEE,
    vendorMonthlyMaintenanceFee: monthlyNum !== undefined && monthlyNum !== null && Number.isFinite(Number(monthlyNum))
      ? Number(monthlyNum)
      : DEFAULT_VENDOR_MONTHLY_FEE,
    vendorMaintenanceGraceDays: graceNum !== undefined && graceNum !== null && Number.isFinite(Number(graceNum))
      ? Number(graceNum)
      : DEFAULT_VENDOR_GRACE_DAYS,
    bankDetails: extractBankDetails(settings),
  };
}

/**
 * Fetches PlatformSettings safely and returns normalized vendor fees & bank details.
 */
async function getVendorPlatformConfig() {
  try {
    const settings = await PlatformSettings.findOne().lean();
    return resolveVendorPlatformConfig(settings);
  } catch (err) {
    console.error('Error loading vendor platform settings:', err.message);
    return resolveVendorPlatformConfig(null);
  }
}

/**
 * Resolves the effective registration fee for a vendor, falling back to platform config when unset or 0.
 */
function resolveExpectedRegistrationFee(vendor, settings) {
  const vendorFee = Number(vendor?.registrationFee || 0);
  if (Number.isFinite(vendorFee) && vendorFee > 0) {
    return vendorFee;
  }
  return resolveVendorPlatformConfig(settings).vendorRegistrationFee;
}

/**
 * Escapes HTML special characters in dynamic strings interpolated into email HTML.
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

module.exports = {
  DEFAULT_VENDOR_REGISTRATION_FEE,
  DEFAULT_VENDOR_MONTHLY_FEE,
  DEFAULT_VENDOR_GRACE_DAYS,
  DEFAULT_BANK_DETAILS,
  escapeHtml,
  extractBankDetails,
  resolveVendorPlatformConfig,
  getVendorPlatformConfig,
  resolveExpectedRegistrationFee,
};
