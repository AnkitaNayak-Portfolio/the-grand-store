const PUBLIC_SUPPLIER_FIELDS = ['supplierName', 'supplierUrl', 'supplierSku', 'supplierNotes'];

/**
 * Resolve internal supplier info for a product (used for Admin Panel & Admin Order Emails only).
 * Falls back to sourceUrl / id prefix / workbook / brand heuristics when supplierName isn't explicitly set.
 */
function inferSupplier(product = {}, vendorMap = null) {
  if (!product) {
    return { supplierName: 'The Grand Store Vault', supplierUrl: '' };
  }

  // Partner vendor product
  if (product.vendorId) {
    const vId = typeof product.vendorId === 'object'
      ? String(product.vendorId._id || product.vendorId.userId || product.vendorId)
      : String(product.vendorId);
    const vendor = vendorMap ? vendorMap.get(vId) : null;
    const vendorName =
      product.vendorName ||
      vendor?.businessInfo?.tradingName ||
      vendor?.businessInfo?.legalName ||
      (typeof product.vendorId === 'object' ? (product.vendorId.storeName || product.vendorId.name) : '') ||
      product.storeName ||
      'Partner Vendor';
    return {
      supplierName: String(vendorName).trim(),
      supplierUrl: product.supplierUrl || '',
    };
  }

  // Explicit admin-assigned supplier takes priority
  if (product.supplierName && String(product.supplierName).trim()) {
    return {
      supplierName: String(product.supplierName).trim(),
      supplierUrl: String(product.supplierUrl || product.sourceUrl || '').trim(),
    };
  }

  const id = String(product.id || '');
  const sourceUrl = String(product.sourceUrl || '').trim();
  const sourceLower = sourceUrl.toLowerCase();
  const imgSourceLower = String(product.imageSource || '').toLowerCase();
  const imgSourceUrlLower = String(product.imageSourceUrl || '').toLowerCase();
  const workbooks = Array.isArray(product.sourceWorkbooks) ? product.sourceWorkbooks.join(' ').toLowerCase() : '';
  const brand = String(product.brand || '').trim();
  const name = String(product.name || '').trim();

  if (/^ws[-_]/i.test(id) || sourceLower.includes('whiskyshop')) {
    return {
      supplierName: 'WhiskyShop',
      supplierUrl: sourceUrl || 'https://whiskyshop.co.za/',
    };
  }

  if (sourceLower.includes('depizan') || /de\s*pizan/i.test(brand) || /de\s*pizan/i.test(name)) {
    return {
      supplierName: 'De Pizan',
      supplierUrl: sourceUrl || 'https://depizan.com/',
    };
  }

  if (
    sourceLower.includes('ngf') ||
    imgSourceLower.includes('ngf') ||
    imgSourceUrlLower.includes('ngf') ||
    workbooks.includes('ngf')
  ) {
    return {
      supplierName: 'NGF',
      supplierUrl: sourceUrl || '',
    };
  }

  if (/luc\s*mo/i.test(brand) || /luc\s*mo|tshireletso|makhosonke|moremoholo|sekhothali|queen mother/i.test(name)) {
    return {
      supplierName: 'Lucmo Wines',
      supplierUrl: sourceUrl || '',
    };
  }

  if (/mosi/i.test(brand) || /mosi/i.test(name)) {
    return {
      supplierName: 'Mosi Oa Tunya',
      supplierUrl: sourceUrl || '',
    };
  }

  if (workbooks.includes('seedwine') || sourceLower.includes('grandstore.co.za')) {
    return {
      supplierName: 'Grand Store Catalog (Check Source)',
      supplierUrl: sourceUrl || '',
    };
  }

  return {
    supplierName: 'Unassigned (Check Source)',
    supplierUrl: sourceUrl || '',
  };
}

/**
 * Strip internal supplier fields from any object before returning to public/customer APIs.
 */
function stripSupplierFields(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const copy = { ...obj };
  for (const field of PUBLIC_SUPPLIER_FIELDS) {
    delete copy[field];
  }
  return copy;
}

/**
 * Strip internal supplier fields from customer-facing order payloads.
 */
function stripOrderSupplierFields(order) {
  if (!order || typeof order !== 'object') return order;
  const copy = { ...order };
  if (Array.isArray(copy.orderItems)) {
    copy.orderItems = copy.orderItems.map((it) => {
      const plain = it && typeof it.toObject === 'function' ? it.toObject() : it;
      return stripSupplierFields(plain);
    });
  }
  return copy;
}

module.exports = {
  PUBLIC_SUPPLIER_FIELDS,
  inferSupplier,
  stripSupplierFields,
  stripOrderSupplierFields,
};
