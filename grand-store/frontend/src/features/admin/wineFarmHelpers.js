const COUNTRY_FLAGS = {
  'south africa': '🇿🇦',
  france: '🇫🇷',
  italy: '🇮🇹',
  spain: '🇪🇸',
  portugal: '🇵🇹',
  germany: '🇩🇪',
  'united states': '🇺🇸',
  usa: '🇺🇸',
  argentina: '🇦🇷',
  chile: '🇨🇱',
  australia: '🇦🇺',
  'new zealand': '🇳🇿',
  'united kingdom': '🇬🇧',
  uk: '🇬🇧',
};

const EXPORT_STATUS_BADGES = {
  approved: {
    label: 'EXPORT READY',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  pending_approval: {
    label: 'PENDING EXPORT',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  rejected: {
    label: 'EXPORT REJECTED',
    className: 'bg-red-500/15 text-red-300 border-red-500/30',
  },
  not_applied: {
    label: 'DOMESTIC / NOT APPLIED',
    className: 'bg-white/5 text-white/55 border-white/15',
  },
};

/**
 * Returns a flag emoji for a wine estate country name, falling back to a wine glass.
 */
export const getCountryFlag = (country) => {
  const key = String(country || '').trim().toLowerCase();
  return COUNTRY_FLAGS[key] || '🍷';
};

/**
 * Returns display label and styling classes for a vendor export approval status.
 */
export const getExportStatusBadge = (exportStatus) => {
  const key = String(exportStatus || 'not_applied').trim().toLowerCase();
  return EXPORT_STATUS_BADGES[key] || EXPORT_STATUS_BADGES.not_applied;
};

/**
 * Resolves a published wine farm entry matching a URL query parameter (slug, vendorUserId, or name).
 */
export const findWineFarmByParam = (param, wineFarms = []) => {
  const needle = String(param || '').trim().toLowerCase();
  if (!needle || !Array.isArray(wineFarms)) return null;
  return (
    wineFarms.find((farm) => {
      const candidates = [
        farm.vendorUserId,
        farm.slug,
        farm.id,
        farm.estateName,
        farm.name,
        farm.legalName,
      ];
      return candidates.some((value) => String(value || '').trim().toLowerCase() === needle);
    }) || null
  );
};

/**
 * Finds the published estate associated with a product via its vendorId.
 */
export const findWineFarmForProduct = (product, wineFarms = []) => {
  if (!product?.vendorId || !Array.isArray(wineFarms)) return null;
  const productVendorId = String(product.vendorId?._id || product.vendorId);
  return wineFarms.find((farm) => farm.vendorUserId && String(farm.vendorUserId) === productVendorId) || null;
};
