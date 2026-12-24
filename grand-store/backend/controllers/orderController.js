const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const SystemCode = require('../models/SystemCode');
const PlatformSettings = require('../models/PlatformSettings');
const { getNextSequence } = require('../utils/sequenceGenerator');
const Transaction = require('../models/Transaction');
const Wallet = require('../models/Wallet');
const { resolveCaseItemPricing } = require('../utils/casePricing');
const { inferSupplier, stripOrderSupplierFields } = require('../utils/supplierHelper');

// Batch-attach internal supplierName & supplierUrl onto orderItems (and optional shipment items) for Admin use only
const attachSuppliersToOrders = async (ordersInput) => {
  const ordersList = Array.isArray(ordersInput) ? ordersInput : (ordersInput ? [ordersInput] : []);
  if (!ordersList.length) return ordersInput;

  const productKeys = new Set();
  const productObjectIds = [];
  const productNames = new Set();
  const vendorIds = new Set();

  const collectFromItems = (items) => {
    if (!Array.isArray(items)) return;
    for (const it of items) {
      if (it.product) {
        const key = String(it.product);
        productKeys.add(key);
        if (/^[0-9a-fA-F]{24}$/.test(key)) productObjectIds.push(key);
      }
      if (it.name) productNames.add(String(it.name));
      if (it.vendorId) {
        const vId = typeof it.vendorId === 'object' ? String(it.vendorId._id || it.vendorId.userId || it.vendorId) : String(it.vendorId);
        if (/^[0-9a-fA-F]{24}$/.test(vId)) vendorIds.add(vId);
      }
    }
  };

  for (const ord of ordersList) {
    collectFromItems(ord?.orderItems);
    if (Array.isArray(ord?.shipments)) {
      for (const s of ord.shipments) collectFromItems(s?.items);
    }
  }

  const orClauses = [];
  if (productKeys.size) orClauses.push({ id: { $in: [...productKeys] } });
  if (productObjectIds.length) orClauses.push({ _id: { $in: productObjectIds } });
  if (productNames.size) orClauses.push({ name: { $in: [...productNames] } });

  const [products, vendors] = await Promise.all([
    orClauses.length
      ? Product.find({ $or: orClauses })
          .select('_id id name brand vendorId supplierName supplierUrl sourceUrl sourceWorkbooks imageSource imageSourceUrl')
          .lean()
      : [],
    vendorIds.size
      ? require('../models/Vendor').find({ userId: { $in: [...vendorIds] } }).select('userId businessInfo').lean()
      : []
  ]);

  const byId = new Map();
  const byObjectId = new Map();
  const byName = new Map();
  for (const p of products) {
    if (p.id) byId.set(String(p.id), p);
    if (p._id) byObjectId.set(String(p._id), p);
    if (p.name) byName.set(String(p.name).toLowerCase(), p);
  }
  const vendorMap = new Map(vendors.map((v) => [String(v.userId), v]));

  const enrichItem = (it) => {
    const key = it.product ? String(it.product) : '';
    const matched = byId.get(key) || byObjectId.get(key) || (it.name ? byName.get(String(it.name).toLowerCase()) : null);
    if (it.supplierName && String(it.supplierName).trim()) {
      return {
        ...it,
        supplierName: it.supplierName,
        supplierUrl: it.supplierUrl || matched?.supplierUrl || matched?.sourceUrl || ''
      };
    }
    const sourceObj = matched || it;
    const { supplierName, supplierUrl } = inferSupplier(
      {
        ...sourceObj,
        vendorId: it.vendorId || sourceObj.vendorId,
        storeName: it.storeName || it.vendorName
      },
      vendorMap
    );
    return {
      ...it,
      supplierName,
      supplierUrl
    };
  };

  for (const ord of ordersList) {
    if (Array.isArray(ord?.orderItems)) {
      ord.orderItems = ord.orderItems.map(enrichItem);
    }
    if (Array.isArray(ord?.shipments)) {
      for (const s of ord.shipments) {
        if (Array.isArray(s?.items)) {
          s.items = s.items.map(enrichItem);
        }
      }
    }
  }
  return ordersInput;
};

// @desc    Create new order (Pending Payment)
// @route   POST /api/orders
// @access  Private
const addOrderItems = async (req, res) => {
  try {
    const { quote, shippingAddress, paymentMethod, isGift, giftRecipientName, giftMessage } = req.body;

    if (shippingAddress?.phoneCountry || shippingAddress?.phoneCountryCode) {
      const { phoneCountry, phoneCountryCode } = shippingAddress;
      const { isSupportedCountry, getCountryCallingCode } = require('libphonenumber-js/min');
      if (phoneCountry && !isSupportedCountry(phoneCountry)) {
        return res.status(400).json({ message: 'Invalid phone country code' });
      }
      if (phoneCountry && phoneCountryCode) {
        try {
          const expectedCode = `+${getCountryCallingCode(phoneCountry)}`;
          if (phoneCountryCode !== expectedCode) {
            return res.status(400).json({ message: 'Invalid phone country code' });
          }
        } catch {
          return res.status(400).json({ message: 'Invalid phone country code' });
        }
      }
    }

    if (!quote || !quote.shipments || quote.shipments.length === 0) {
      return res.status(400).json({ message: 'Valid quote with shipments is required' });
    }

    const effectivePostnetStore = req.body.selectedPostnetStore ||
      req.body.preferredPostnetStore ||
      quote.selectedPostnetStore ||
      (quote.shipments || []).find((s) => s.selectedPickupStore)?.selectedPickupStore || null;

    const effectiveLocker = req.body.selectedLocker ||
      req.body.preferredLocker ||
      req.body.selectedPickupPoint ||
      quote.selectedLocker ||
      (quote.shipments || []).find((s) => s.selectedLocker)?.selectedLocker || null;

    const isPudoShipment = (shp) => {
      const code = shp.selectedCourier?.serviceCode;
      const courier = (shp.selectedCourier?.courierName || '').toLowerCase();
      const service = (shp.selectedCourier?.serviceLevel || '').toLowerCase();
      return code === 'D2L' || courier.includes('pudo') || service.includes('pudo') || service.includes('smart locker');
    };

    const isPostnetShipment = (shp) => {
      const courier = (shp.selectedCourier?.courierName || '').toLowerCase();
      const type = (shp.selectedCourier?.deliveryType || '').toLowerCase();
      const service = (shp.selectedCourier?.serviceLevel || '').toLowerCase();
      return courier.includes('postnet') && (type === 'pickup' || service.includes('collection') || service.includes('store'));
    };

    const isPostnetOrder = req.body.deliveryPreference === 'postnet' || (quote.shipments || []).some(isPostnetShipment);
    const isPudoOrder = req.body.deliveryPreference === 'pudo' || req.body.deliveryPreference === 'locker' || (quote.shipments || []).some(isPudoShipment);

    if (isPostnetOrder && effectivePostnetStore) {
      quote.shipments.forEach((shp) => {
        if (isPostnetShipment(shp) || req.body.deliveryPreference === 'postnet') {
          if (!shp.selectedPickupStore) {
            shp.selectedPickupStore = effectivePostnetStore;
          }
        }
      });
    }

    if (isPudoOrder && effectiveLocker) {
      quote.shipments.forEach((shp) => {
        if (isPudoShipment(shp) || req.body.deliveryPreference === 'pudo' || req.body.deliveryPreference === 'locker') {
          if (!shp.selectedLocker) {
            shp.selectedLocker = effectiveLocker;
          }
        }
      });
    }

    if (isPostnetOrder) {
      const missingPostnet = quote.shipments.some((shp) => {
        if (isPostnetShipment(shp) || req.body.deliveryPreference === 'postnet') {
          return !shp.selectedPickupStore;
        }
        return false;
      });
      if (missingPostnet) {
        return res.status(400).json({ message: 'A PostNet branch must be selected for PostNet store collection' });
      }
    }

    if (isPudoOrder) {
      const missingLocker = quote.shipments.some((shp) => {
        if (isPudoShipment(shp) || req.body.deliveryPreference === 'pudo' || req.body.deliveryPreference === 'locker') {
          return !shp.selectedLocker;
        }
        return false;
      });
      if (missingLocker) {
        return res.status(400).json({ message: 'A PUDO smart locker station must be selected for locker collection' });
      }
    }
    
    // Check expiration
    if (new Date(quote.expiresAt) < new Date()) {
       return res.status(400).json({ message: 'Quote has expired. Please refresh the quote.' });
    }

    // Fetch fee settings from DB for GS Commission
    let settings = await PlatformSettings.findOne();
    if (!settings) settings = await PlatformSettings.create({});

    // Fetch module code for Shop
    const shopCodeDoc = await SystemCode.findOne({ code: 'SHP' });
    const moduleCode = shopCodeDoc ? shopCodeDoc.code : 'SHP';

    // Generate atomic sequence
    const year = new Date().getFullYear().toString().slice(-2);
    const seqNum = await getNextSequence('shopOrder');
    const sequence = seqNum.toString().padStart(6, '0');

    const transactionId = `GS-${year}-${moduleCode}-TXN-${sequence}`;
    const orderId = `GS-${year}-${moduleCode}-ORD-${sequence}`;
    const paymentId = `GS-${year}-${moduleCode}-PAY-${sequence}`;
    const invoiceNumber = `GS-${year}-${moduleCode}-INV-${sequence}`;
    const depositReference = `GS-${sequence}`;

    const commissionPct = settings.marketplaceCommissionPct || 15;
    const gatewayFeePct = settings.gatewayFeePct || 2.5;

    // === VALIDATE AND RECONSTRUCT ACCOUNTING FROM DATABASE (PRICE INTEGRITY) ===
    const Vendor = require('../models/Vendor');
    const vendorTypeCache = new Map();
    const getProductVendorType = async (vId) => {
      if (!vId) return 'local';
      const key = vId.toString();
      if (vendorTypeCache.has(key)) return vendorTypeCache.get(key);
      const v = await Vendor.findOne({ userId: vId }).select('vendorType').lean().catch(() => null);
      const vt = v?.vendorType || 'local';
      vendorTypeCache.set(key, vt);
      return vt;
    };

    let calculatedServerSubtotal = 0;
    for (const shp of quote.shipments) {
      let shipmentSubtotal = 0;
      if (Array.isArray(shp.items)) {
        for (const item of shp.items) {
          const productId = item.product || item.id || item._id;
          let product = null;
          if (productId) {
            product = await Product.findOne({ id: productId });
            if (!product && /^[0-9a-fA-F]{24}$/.test(productId.toString())) {
              product = await Product.findById(productId);
            }
          }
          if (!product && item.name) {
            product = await Product.findOne({ name: item.name });
          }
          if (!product) {
            return res.status(404).json({ message: `Product not found in catalog: ${item.name || productId}` });
          }
          const productVendorType = await getProductVendorType(product.vendorId);
          const casePricing = resolveCaseItemPricing(item, product, {
            vendorType: productVendorType,
            internationalCaseDiscountPct: settings.internationalCaseDiscountPct
          });
          const authoritativePrice = Number(casePricing.unitPrice);
          if (isNaN(authoritativePrice) || authoritativePrice < 0) {
            return res.status(400).json({ message: `Invalid catalog price for ${product.name}` });
          }
          // Enforce authoritative catalog price and case metadata on item
          item.price = authoritativePrice;
          item.isCase = casePricing.isCase;
          item.bottlesPerCase = casePricing.bottlesPerCase;
          const qty = Math.max(1, Number(item.quantity) || 1);
          const requiredBottles = qty * casePricing.bottlesPerCase;
          if (product.stock !== undefined && product.stock !== null && product.stock < requiredBottles) {
            return res.status(400).json({ 
              message: casePricing.isCase
                ? `Insufficient stock for ${product.name} (${qty} case × ${casePricing.bottlesPerCase} bottles = ${requiredBottles} bottles). Available: ${product.stock}`
                : `Insufficient stock for product ${product.name}. Available: ${product.stock}, requested: ${qty}`
            });
          }
          const lineSubtotal = parseFloat((authoritativePrice * qty).toFixed(2));
          shipmentSubtotal += lineSubtotal;
          calculatedServerSubtotal += lineSubtotal;
        }
      }
      shp.subtotal = parseFloat(shipmentSubtotal.toFixed(2));
    }

    const subTotal = parseFloat(calculatedServerSubtotal.toFixed(2));
    const rawShipping = Number(quote.aggregatedTotals?.shipping || quote.shippingCost || 0);
    const shippingCost = rawShipping <= 0.01 ? 0 : rawShipping;
    const vatAmount = Number(quote.aggregatedTotals?.vat || quote.vatAmount || 0);
    const importDuties = Number(quote.aggregatedTotals?.estimatedImportDuties || quote.importDuties || 0);
    const importTaxes = Number(quote.aggregatedTotals?.estimatedImportTaxes || quote.importTaxes || 0);
    const customsFees = Number(quote.aggregatedTotals?.estimatedCustomsFees || quote.customsFees || 0);
    
    // Fragile Transit & Breakage Insurance (1.5% premium protection, minimum R50)
    const transitInsuranceOptIn = Boolean(
      req.body.transitInsurance?.optIn !== undefined 
        ? req.body.transitInsurance.optIn 
        : (req.body.requiresInsurance ?? quote.transitInsurance?.optIn ?? false)
    );
    const transitInsuranceRatePct = 1.5;
    const transitInsuranceAmount = transitInsuranceOptIn
      ? Math.max(50, parseFloat((subTotal * (transitInsuranceRatePct / 100)).toFixed(2)))
      : 0;

    const calculatedTotal = parseFloat((subTotal + shippingCost + transitInsuranceAmount).toFixed(2));
    const vendorSubTotal = (quote.shipments || [])
      .filter(s => Boolean(s.vendorId))
      .reduce((sum, s) => sum + Number(s.subtotal || 0), 0);
    const commissionAmount = parseFloat(((vendorSubTotal * commissionPct) / 100).toFixed(2));
    const gatewayFeeAmount = parseFloat((calculatedTotal * gatewayFeePct / 100).toFixed(2));

    // Calculate Referral/Rewards discounts
    const crypto = require('crypto');
    const isGuest = !req.user || Boolean(req.body.isGuest);
    const guestEmail = (req.body.guestEmail || shippingAddress?.email || '').trim().toLowerCase();
    const guestName = (req.body.guestName || shippingAddress?.name || shippingAddress?.fullName || 'Guest Customer').trim();
    const guestPhone = (req.body.guestPhone || shippingAddress?.phone || shippingAddress?.phoneNumber || '').trim();
    const guestAccessToken = isGuest ? crypto.randomBytes(24).toString('hex') : null;
    const isAgeConfirmed = req.body.isAgeConfirmed !== undefined ? Boolean(req.body.isAgeConfirmed) : true;
    // Guest 18+ KYC and Document Verification (Optional / Preserved if provided)
    const guestKycData = req.body.guestKyc || {};
    const guestDob = guestKycData.dateOfBirth || guestKycData.dob || req.body.dateOfBirth || req.body.dob;
    const guestIdNumber = (guestKycData.idNumber || req.body.idNumber || '').trim();
    const guestIdType = guestKycData.idType || req.body.idType || 'national_id';
    const guestDocUrl = (guestKycData.documentUrl || req.body.documentUrl || req.body.idDocumentUrl || '').trim();
    let guestBirthDate = guestDob ? new Date(guestDob) : null;

    /*
    ========================================================================================
    [COMMENTED OUT FOR NOW - 18+ DOCUMENT VERIFICATION IS ONLY REQUIRED FOR AUCTIONS, NOT NORMAL CHECKOUT]
    ========================================================================================
    if (!isAgeConfirmed) {
      return res.status(400).json({ message: '18+ age verification is legally required to purchase alcoholic products.' });
    }
    if (isGuest) {
      if (!guestDocUrl) {
        return res.status(400).json({
          message: 'Legal identification document upload (National ID, Passport, or Driver\'s License) is required for guest checkout.'
        });
      }
      if (!guestDob) {
        return res.status(400).json({
          message: 'Date of birth is required for 18+ age verification.'
        });
      }
      guestBirthDate = new Date(guestDob);
      if (isNaN(guestBirthDate.getTime())) {
        return res.status(400).json({ message: 'Valid date of birth is required for 18+ age verification.' });
      }
      const today = new Date();
      let age = today.getFullYear() - guestBirthDate.getFullYear();
      const m = today.getMonth() - guestBirthDate.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < guestBirthDate.getDate())) {
        age--;
      }
      if (age < 18) {
        return res.status(403).json({
          message: 'You must be at least 18 years of age to purchase products on The Grand Store.'
        });
      }
    }
    ========================================================================================
    */

    const User = require('../models/User');
    let user = req.user ? await User.findById(req.user._id) : null;
    let isGuestLinkedToExistingAccount = false;

    // If guest checkout, check if the email belongs to an existing registered user
    if (!user && isGuest && guestEmail) {
      const existingUser = await User.findOne({ email: guestEmail });
      if (existingUser) {
        user = existingUser;
        isGuestLinkedToExistingAccount = true;
      }
    }

    const previousOrders = user ? await Order.countDocuments({ user: user._id }) : 0;

    // If authenticated user also attached KYC document during checkout, update profile
    if (user && (guestDocUrl || req.body.idDocumentUrl)) {
      user.idDocumentUrl = guestDocUrl || req.body.idDocumentUrl;
      if (guestIdType) user.idType = guestIdType;
      if (guestIdNumber) user.idNumber = guestIdNumber;
      if (guestDob) user.dateOfBirth = guestBirthDate || new Date(guestDob);
      if (user.bidderApprovalStatus === 'approved') {
        user.isAgeVerified = true;
      } else {
        user.isAgeVerified = false;
        user.bidderApprovalStatus = 'pending_approval';
      }
      await user.save().catch(err => console.warn('Error saving user KYC from checkout:', err.message));
    }

    let appliedWelcomeDiscount = 0;
    // Refer & earn rewards the referrer who shared the link unless welcome discount is explicitly enabled
    if (settings && settings.referralWelcomeDiscountEnabled && (settings.referralWelcomeDiscount || 0) > 0 && previousOrders === 0 && user && user.referredBy) {
        if (settings.referralWelcomeDiscountType === 'percentage') {
            appliedWelcomeDiscount = parseFloat(((subTotal * (settings.referralWelcomeDiscount || 5)) / 100).toFixed(2));
        } else {
            appliedWelcomeDiscount = settings.referralWelcomeDiscount || 50;
        }
    }

    const superCoinEligibleSubtotal = Number(
      quote.superCoinEligibleSubtotal !== undefined 
        ? quote.superCoinEligibleSubtotal 
        : (quote.superCoins?.eligibleSubtotal !== undefined ? quote.superCoins.eligibleSubtotal : subTotal)
    );
    const referralEligibleSubtotal = Number(
      quote.referralEligibleSubtotal !== undefined ? quote.referralEligibleSubtotal : subTotal
    );

    let appliedRewards = 0;
    if (req.body.applyRewards && user && user.rewardBalance > 0) {
        // Can only apply up to eligible referral total
        appliedRewards = Math.min(user.rewardBalance, Math.max(0, referralEligibleSubtotal - appliedWelcomeDiscount));
        user.rewardBalance -= appliedRewards;
        await user.save();
    }

    // === SUPER COINS MARGIN-PROTECTION REDEMPTION ===
    const SuperCoinEngine = require('../engines/superCoinEngine');
    const SuperCoinLedger = require('../models/SuperCoinLedger');

    let superCoinsUsed = 0;
    let superCoinsDiscount = 0;
    let superCoinsEarned = 0;

    if (req.body.useSuperCoins && user && (user.superCoinsBalance || 0) > 0) {
      const redemptionCheck = SuperCoinEngine.calculateAllowedRedemption({
        userCoins: user.superCoinsBalance || 0,
        eligibleSubtotal: superCoinEligibleSubtotal,
        shippingCost,
        commissionPct,
        gatewayFeePct,
        settings
      });

      superCoinsUsed = redemptionCheck.maxRedeemableCoins;
      superCoinsDiscount = redemptionCheck.maxDiscountRand;

      user.superCoinsBalance = Math.max(0, (user.superCoinsBalance || 0) - superCoinsUsed);
      await user.save();
    }

    // Calculate potential coins earned on eligible product subtotal (credited upon payment confirmation)
    superCoinsEarned = SuperCoinEngine.calculateEarnedCoins(superCoinEligibleSubtotal, settings);

    if (shippingAddress && (shippingAddress.phone || shippingAddress.phoneNumber) && user && !user.phone) {
      user.phone = (shippingAddress.phone || shippingAddress.phoneNumber).trim();
      user.phoneNumber = user.phone;
      await user.save();
    }

    // If user registered via phone (has auto-generated placeholder email), update account to their real email from checkout
    const isAutoPlaceholderEmail = !user?.email || /^customer_.*@grandstore\.co\.za$/i.test(user.email);
    if (user && isAutoPlaceholderEmail && shippingAddress?.email) {
      const checkoutEmail = String(shippingAddress.email).trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (emailRegex.test(checkoutEmail)) {
        const emailTaken = await User.findOne({ email: checkoutEmail, _id: { $ne: user._id } });
        if (!emailTaken) {
          user.email = checkoutEmail;
          await user.save();
        }
      }
    }

    if (user && superCoinsEarned > 0) {
      user.pendingSuperCoins = (user.pendingSuperCoins || 0) + superCoinsEarned;
      await user.save().catch(err => console.warn('Error updating pendingSuperCoins on order creation:', err.message));
    }

    // Product Voucher / Coupon Application (Exclusively for Admin Products)
    let appliedCoupon = { code: '', couponRef: null, discountAmount: 0, discountType: 'percentage', appliedProductId: '' };
    let couponDiscount = 0;

    const rawCouponCode = req.body.couponCode || req.body.voucherCode;
    if (rawCouponCode && typeof rawCouponCode === 'string') {
      try {
        const ProductCoupon = require('../models/ProductCoupon');
        const cleanCode = rawCouponCode.trim().toUpperCase();
        const couponDoc = await ProductCoupon.findOne({ code: cleanCode, isActive: true });
        if (couponDoc && couponDoc.isValid()) {
          let allCartItems = [];
          (quote.shipments || []).forEach(s => {
            if (Array.isArray(s.items)) allCartItems.push(...s.items);
          });

          const targetProductIds = new Set(
            (couponDoc.applicableProducts || []).flatMap(p => [
              p.productId ? String(p.productId) : null,
              p.productRef ? String(p.productRef) : null,
              p._id ? String(p._id) : null,
              p.id ? String(p.id) : null
            ]).filter(Boolean)
          );
          const targetProductNames = new Set(
            (couponDoc.applicableProducts || []).map(p => (p.name || '').trim().toLowerCase()).filter(Boolean)
          );
          let matchingLineTotal = 0;
          let matchedProductId = '';

          for (const item of allCartItems) {
            const itemIds = [
              item.product ? String(item.product) : null,
              item.id ? String(item.id) : null,
              item._id ? String(item._id) : null,
              item.productId ? String(item.productId) : null
            ].filter(Boolean);
            const itemName = (item.name || item.fullName || '').trim().toLowerCase();

            const isMatch = (targetProductIds.size === 0 && targetProductNames.size === 0) ||
                            itemIds.some(id => targetProductIds.has(id)) ||
                            (itemName && targetProductNames.has(itemName));

            if (isMatch) {
              const itemPrice = Number(item.price) || 0;
              const itemQty = Number(item.quantity) || 1;
              matchingLineTotal += itemPrice * itemQty;
              matchedProductId = itemIds[0] || '';
            }
          }

          if (matchingLineTotal > 0 && (!couponDoc.minSpendZar || subTotal >= couponDoc.minSpendZar)) {
            if (couponDoc.discountType === 'percentage') {
              couponDiscount = parseFloat(((matchingLineTotal * couponDoc.discountValue) / 100).toFixed(2));
            } else {
              couponDiscount = Math.min(matchingLineTotal, couponDoc.discountValue);
            }

            appliedCoupon = {
              code: couponDoc.code,
              couponRef: couponDoc._id,
              discountAmount: couponDiscount,
              discountType: couponDoc.discountType,
              appliedProductId: matchedProductId
            };

            couponDoc.usedCount = (couponDoc.usedCount || 0) + 1;
            couponDoc.redeemedBy.push({
              userId: user ? user._id : null,
              userEmail: user ? user.email : guestEmail,
              orderId: orderId,
              discountApplied: couponDiscount,
              redeemedAt: new Date()
            });
            await couponDoc.save().catch(e => console.warn('Could not record coupon redemption:', e.message));
          }
        }
      } catch (couponErr) {
        console.warn('Error processing product coupon during checkout:', couponErr.message);
      }
    }

    const finalTotal = parseFloat(Math.max(0, calculatedTotal - appliedWelcomeDiscount - appliedRewards - superCoinsDiscount - couponDiscount).toFixed(2));

    let allOrderItems = [];
    let vendorPayables = [];

    const isPickupSelected = (quote.shipments || []).some(shp => {
      const type = (shp.selectedCourier?.deliveryType || '').toLowerCase();
      const service = (shp.selectedCourier?.serviceLevel || '').toLowerCase();
      if (type === 'home' || service.includes('door') || service.includes('standard delivery') || service.includes('express delivery')) return false;
      return type === 'pickup' || service.includes('collection') || service.includes('pudo');
    });

    let resolvedDeliveryPreference = 'home';
    if (isPudoOrder) resolvedDeliveryPreference = 'pudo';
    else if (isPostnetOrder) resolvedDeliveryPreference = 'postnet';
    else if (req.body.deliveryPreference) resolvedDeliveryPreference = req.body.deliveryPreference;

    // Create the master order with isPaid: false
    const order = new Order({
      user: user ? user._id : null,
      isGuest: isGuest,
      guestInfo: isGuest ? {
        name: guestName,
        email: guestEmail,
        phone: guestPhone,
        isLinkedToAccount: Boolean(isGuestLinkedToExistingAccount)
      } : undefined,
      guestAccessToken: isGuest ? guestAccessToken : undefined,
      isAgeConfirmed: isAgeConfirmed,
      guestKyc: isGuest ? {
        idType: guestIdType,
        idNumber: guestIdNumber,
        dateOfBirth: guestBirthDate,
        documentUrl: guestDocUrl,
        documentType: guestKycData.documentType || '',
        status: 'pending_review',
        submittedAt: new Date()
      } : {
        status: 'not_required'
      },
      ageVerification: {
        isVerified: true,
        verifiedVia: isGuest ? 'guest_document' : (user?.kycVerified ? 'account_kyc' : (guestDocUrl ? 'guest_document' : 'self_declaration')),
        confirmedAt: new Date()
      },
      shippingAddress,
      deliveryPreference: resolvedDeliveryPreference,
      selectedPostnetStore: isPostnetOrder ? effectivePostnetStore : null,
      selectedLocker: isPudoOrder ? effectiveLocker : null,
      paymentMethod,
      // Fragile Transit Insurance & Export Commercial Invoice
      transitInsurance: {
        optIn: transitInsuranceOptIn,
        ratePct: transitInsuranceRatePct,
        amount: transitInsuranceAmount
      },
      commercialInvoiceAcknowledged: Boolean(req.body.commercialInvoiceAcknowledged || req.body.commercialInvoiceNoticeAcknowledged),
      isGift: isGift || false,
      giftRecipientName: giftRecipientName || "",
      giftMessage: giftMessage || "",
      subTotal,
      shippingCost,
      vatAmount,
      importDuties,
      importTaxes,
      customsFees,
      commissionPct,
      commissionAmount,
      gatewayFeePct,
      gatewayFeeAmount,
      appliedWelcomeDiscount,
      appliedRewards,
      superCoinsUsed,
      superCoinsDiscount,
      superCoinsEarned,
      appliedCoupon,
      couponDiscount,
      totalPrice: finalTotal,
      transactionId,
      orderId,
      paymentId,
      invoiceNumber,
      depositReference,
      isPaid: false, // Changed for PayFast integration
      paymentStatus: 'Pending', // Changed for PayFast integration
      orderItems: [],
      shipments: [],
      vendorPayables: []
    });

    // Process Shipments
    const Shipment = require('../models/Shipment');
    let shipmentSeqCounter = 1;

    for (const shp of quote.shipments) {
      if (Array.isArray(shp.items)) {
        const Product = require('../models/Product');
        const Vendor = require('../models/Vendor');
        const vendorIds = [...new Set(shp.items.filter(i => i.vendorId).map(i => String(i.vendorId)))];
        const vendors = vendorIds.length
          ? await Vendor.find({ userId: { $in: vendorIds } }).select('userId businessInfo').lean()
          : [];
        const vendorMap = new Map(vendors.map(v => [String(v.userId), v]));
        for (const item of shp.items) {
          const prod = await Product.findOne({
            $or: [
              { id: item.product },
              { _id: /^[0-9a-fA-F]{24}$/.test(item.product?.toString()) ? item.product : null },
              { name: item.name }
            ].filter(Boolean)
          }).select('image gallery imageSourceUrl imageSource supplierName supplierUrl sourceUrl sourceWorkbooks brand name id vendorId').lean();
          if (prod) {
            if (!item.image || typeof item.image !== 'string' || item.image.trim() === '') {
              item.image = prod.image || (Array.isArray(prod.gallery) && prod.gallery[0]) || prod.imageSourceUrl || '';
            }
            const { supplierName, supplierUrl } = inferSupplier(
              { ...prod, vendorId: item.vendorId || prod.vendorId },
              vendorMap
            );
            item.supplierName = supplierName;
            item.supplierUrl = supplierUrl;
          } else {
            const { supplierName, supplierUrl } = inferSupplier(item, vendorMap);
            item.supplierName = supplierName;
            item.supplierUrl = supplierUrl;
          }
        }
      }
      allOrderItems = allOrderItems.concat(shp.items || []);
      
      const isVendorShipment = Boolean(shp.vendorId);
      const vendorGross = Number(shp.subtotal || 0);
      const vendorCommission = isVendorShipment ? parseFloat(((vendorGross * commissionPct) / 100).toFixed(2)) : 0;
      const vendorVat = Number(shp.taxData?.vatAmount || 0);
      const courierShippingCost = (shp.selectedCourier && Number(shp.selectedCourier.cost) > 0) ? Number(shp.selectedCourier.cost) : 0;

      // Document Section 5 Tripartite Accounting:
      // Product price minus Grand Store commission = Vendor Product Proceeds
      const vendorNetProceeds = isVendorShipment ? parseFloat(Math.max(0, vendorGross - vendorCommission).toFixed(2)) : 0;
      const vendorNet = vendorNetProceeds;

      // Calculate pro-rata insurance share for this consignment
      const totalInsuranceAmount = Number(order.transitInsurance?.amount || 0);
      const proRataInsurance = totalInsuranceAmount > 0 && calculatedSubTotal > 0
        ? parseFloat(((vendorGross / calculatedSubTotal) * totalInsuranceAmount).toFixed(2))
        : 0;

      if (isVendorShipment) {
        vendorPayables.push({
          vendorId: shp.vendorId,
          grossAmount: vendorGross,
          commission: vendorCommission,
          vatDeducted: vendorVat,
          netPayable: vendorNet,
          shippingAllocated: courierShippingCost,
          insuranceShare: proRataInsurance
        });
      }

      const shipmentSeqString = `${sequence}-${shipmentSeqCounter.toString().padStart(2, '0')}`;
      const shipmentId = `GS-${year}-${moduleCode}-SHP-${shipmentSeqString}`;
      const subOrderRef = `${order.orderId}-S${shipmentSeqCounter.toString().padStart(2, '0')}`;

      let internalLegs = [];
      let actualCost = 0;
      if (shp.selectedCourier && shp.selectedCourier.legs) {
        internalLegs = shp.selectedCourier.legs.map(leg => ({
          courierName: leg.courierName,
          origin: leg.origin,
          destination: leg.destination,
          cost: leg.cost,
          status: 'Pending'
        }));
        actualCost = internalLegs.reduce((sum, leg) => sum + leg.cost, 0);
      }

      const isShipmentPudo = shp.selectedCourier?.serviceCode === 'D2L' ||
        (shp.selectedCourier?.courierName || '').toLowerCase().includes('pudo') ||
        (shp.selectedCourier?.serviceLevel || '').toLowerCase().includes('pudo');
      const isShipmentPostnet = (shp.selectedCourier?.courierName || '').toLowerCase().includes('postnet') &&
        ((shp.selectedCourier?.deliveryType || '') === 'pickup' || (shp.selectedCourier?.serviceLevel || '').toLowerCase().includes('collection'));

      let shipmentDeliveryMethod = 'home_delivery';
      if (shp.isInternational) {
        shipmentDeliveryMethod = 'international_courier';
      } else if (isShipmentPudo || resolvedDeliveryPreference === 'pudo') {
        shipmentDeliveryMethod = 'pudo_locker';
      } else if (isShipmentPostnet || resolvedDeliveryPreference === 'postnet') {
        shipmentDeliveryMethod = 'postnet_pickup';
      }

      const activeLocker = (shipmentDeliveryMethod === 'pudo_locker') ? (shp.selectedLocker || effectiveLocker) : null;
      const activePostnet = (shipmentDeliveryMethod === 'postnet_pickup') ? (shp.selectedPickupStore || effectivePostnetStore) : null;

      const activePickupLocation = activeLocker
        ? {
            locationId: activeLocker.id || activeLocker.pickupPointId,
            name: activeLocker.name,
            address: activeLocker.address,
            provider: 'tcg-locker'
          }
        : (activePostnet
          ? {
              locationId: activePostnet.id,
              name: activePostnet.name,
              address: activePostnet.address,
              provider: 'postnet'
            }
          : undefined);

      const subOrderItems = (shp.items || []).map(it => ({
        product: String(it.product || it.id || it._id || ''),
        name: it.name || 'Fine Spirits / Wine Item',
        category: it.category || 'Luxury Goods',
        quantity: Number(it.quantity || 1),
        price: Number(it.price || 0),
        option: it.option || '',
        isCase: Boolean(it.isCase),
        bottlesPerCase: Math.max(1, Number(it.bottlesPerCase || 1)),
        image: it.image || '',
        country: it.country || shp.originCountry || 'South Africa',
        hsCode: it.shipping?.hs_code || (shp.isInternational ? '2204.21' : '2208.30')
      }));

      const newShipment = new Shipment({
        shipmentId,
        subOrderRef,
        orderId: order._id,
        orderRef: order.orderId,
        vendorId: shp.vendorId,
        vendorName: shp.vendorName || 'The Grand Store Flagship Vaults',
        customerId: user ? user._id : null,
        originCountry: shp.originCountry || 'South Africa',
        destCountry: shp.destCountry || shippingAddress.country || 'South Africa',
        isInternational: Boolean(shp.isInternational),
        courierName: shp.selectedCourier?.courierName || 'Vendor Managed',
        serviceLevel: shp.selectedCourier?.serviceLevel || 'Standard Express Delivery',
        pickupAddress: { country: shp.originCountry || 'South Africa' },
        deliveryAddress: activePickupLocation
          ? { ...shippingAddress, address: activePickupLocation.address }
          : shippingAddress,
        deliveryMethod: shipmentDeliveryMethod,
        pickupLocation: activePickupLocation,
        customerShippingCharge: courierShippingCost,
        actualShippingCost: actualCost,
        legs: internalLegs,
        status: order.isPaid ? 'Order Confirmed' : 'Payment Pending',
        items: subOrderItems,
        financialSplit: {
          merchandiseSubtotal: vendorGross,
          commissionRatePct: commissionPct,
          commissionAmount: vendorCommission,
          vendorNetProceeds: vendorNetProceeds,
          courierShippingCost: courierShippingCost,
          transitInsuranceCost: proRataInsurance,
          payoutStatus: order.isPaid ? 'Eligible' : 'Pending'
        },
        customsCompliance: {
          terms: 'DAP',
          commercialInvoiceRef: `CI-${order.orderId}-${shipmentSeqCounter.toString().padStart(2, '0')}`,
          hsCode: (subOrderItems[0]?.hsCode) || '2204.21',
          declaredValue: vendorGross
        }
      });

      await newShipment.save();
      order.shipments.push(newShipment._id);
      shipmentSeqCounter++;
    }

    order.orderItems = allOrderItems;
    order.vendorPayables = vendorPayables;

    // Capture Immutable Financial Snapshot (Costing GS Understanding Section 14 & 251)
    const CostingEngine = require('../engines/costingEngine');
    order.financialSnapshot = CostingEngine.calculateOrderFinancialSnapshot(order, settings);

    await order.save();

    // Record Super Coin Ledger entries
    if (superCoinsUsed > 0 && user) {
      await SuperCoinLedger.create({
        userId: user._id,
        amount: -superCoinsUsed,
        type: 'redeemed',
        activity: 'order_discount',
        status: 'completed',
        orderId: order._id,
        orderRef: order.invoiceNumber || order.orderId,
        description: `Redeemed ${superCoinsUsed} Super Coins (-R${superCoinsDiscount.toFixed(2)}) on order #${order.invoiceNumber || order.orderId}`,
        balanceSnapshot: user.superCoinsBalance
      }).catch(err => console.error('Error logging SuperCoin redemption ledger:', err));
    }

    // Note: superCoinsEarned will be credited and logged to ledger once payment is confirmed in processOrderPayment
    const createdOrder = order;
    
    // === EVENT SOURCING: Log the initial sequence of events ===
    const CheckoutEngine = require('../services/CheckoutEngine');
    const actorId = user ? user._id : null;
    
    await CheckoutEngine.appendEvent(createdOrder._id.toString(), 'CheckoutInitiated', {
      customer: user ? user._id : 'guest',
      items: allOrderItems
    }, actorId);

    await CheckoutEngine.appendEvent(createdOrder._id.toString(), 'DeliveryCalculated', {
      shipments: quote.shipments,
      totalShippingCost: shippingCost
    }, actorId);

    await CheckoutEngine.appendEvent(createdOrder._id.toString(), 'PaymentMethodSelected', {
      method: paymentMethod
    }, actorId);

    await CheckoutEngine.appendEvent(createdOrder._id.toString(), 'OrderPlaced', {
      orderId: createdOrder.orderId,
      transactionId: createdOrder.transactionId,
      totals: {
        subTotal,
        shippingCost,
        vatAmount,
        totalPrice: calculatedTotal
      }
    }, actorId);

    // Send admin notification for guest 18+ verification document review
    if (isGuest && createdOrder.guestKyc?.documentUrl) {
      try {
        const { createInAppNotification } = require('./notificationController');
        const admins = await User.find({ role: { $in: ['admin', 'super_admin'] } }).select('_id');
        for (const adm of admins) {
          await createInAppNotification({
            recipient: adm._id,
            recipientType: 'admin',
            title: '🛡️ Guest 18+ ID Document Submitted',
            message: `Guest ${guestName} submitted 18+ identification document for Order #${createdOrder.orderId || createdOrder.invoiceNumber || createdOrder._id}. Compliance clearance pending.`,
            type: 'order',
            link: '/admin/orders',
            metadata: { orderId: createdOrder._id, documentUrl: createdOrder.guestKyc.documentUrl }
          });
        }
      } catch (notifErr) {
        console.warn('Failed to notify admins of guest KYC document:', notifErr.message);
      }
    }

    // Send admin notification and email alert if order is marked as a gift
    if (createdOrder.isGift) {
      try {
        const { createInAppNotification } = require('./notificationController');
        const admins = await User.find({ role: { $in: ['admin', 'super_admin'] } }).select('_id');
        for (const adm of admins) {
          await createInAppNotification({
            recipient: adm._id,
            recipientType: 'admin',
            title: `🎁 Gift Order #${createdOrder.orderId || createdOrder.invoiceNumber || createdOrder._id}`,
            message: `Special gift delivery requested for "${createdOrder.giftRecipientName || 'Recipient'}". Message: "${createdOrder.giftMessage || 'No personal message'}". Please prepare luxury packaging & card.`,
            type: 'order',
            link: '/admin/orders',
            metadata: {
              orderId: createdOrder._id,
              isGift: true,
              giftRecipientName: createdOrder.giftRecipientName,
              giftMessage: createdOrder.giftMessage
            }
          });
        }
      } catch (notifErr) {
        console.warn('Failed to notify admins of gift order:', notifErr.message);
      }

      try {
        const { sendEmail } = require('../utils/emailService');
        const { giftOrderAdminNotificationTemplate } = require('../utils/emailTemplates');
        const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_USER;
        if (adminEmail) {
          await sendEmail({
            to: adminEmail,
            subject: `🎁 [ADMIN ALERT] New Gift Order #${createdOrder.orderId || createdOrder.invoiceNumber || createdOrder._id} for ${createdOrder.giftRecipientName || 'Recipient'}`,
            html: giftOrderAdminNotificationTemplate(createdOrder)
          });
        }
      } catch (adminEmailErr) {
        console.warn('Failed to send admin gift order email:', adminEmailErr.message);
      }
    }

    // Send emails based on checkout creation
    try {
      const { sendEmail, getAdminEmail } = require('../utils/emailService');
      const {
        bankTransferInstructionsTemplate,
        newOrderAdminNotificationTemplate
      } = require('../utils/emailTemplates');
      const { getOrderDepositReference } = require('../utils/referenceHelper');
      const recipientEmail = user ? user.email : guestEmail;
      const adminEmail = (typeof getAdminEmail === 'function' ? getAdminEmail() : null) || process.env.ORDERS_ADMIN_EMAIL || process.env.ADMIN_EMAIL || process.env.INFO_SMTP_USER || 'info@grandstoreglobal.com';

      // 1. If Bank Transfer: Send payment instructions to customer + BCC admin
      if (recipientEmail && paymentMethod === 'Bank Transfer') {
        const depositRef = getOrderDepositReference(createdOrder);
        const resolvedBankDetails = {
          bankName: settings?.bankDetails?.bankName || 'FNB',
          accountName: settings?.bankDetails?.accountName || 'The Grand Store',
          accountNumber: settings?.bankDetails?.accountNumber || '62000000000',
          branchCode: settings?.bankDetails?.branchCode || '250655',
          accountType: settings?.bankDetails?.accountType || 'Business Cheque',
          swiftCode: settings?.bankDetails?.swiftCode || ''
        };
        await sendEmail({
          to: recipientEmail,
          bcc: adminEmail,
          type: 'billing',
          subject: `Payment Instructions - Order ${depositRef} (The Grand Store)`,
          html: bankTransferInstructionsTemplate(createdOrder, resolvedBankDetails)
        });
      }

      // 2. Dedicated New Order Alert dispatched directly to the store admin mailbox
      if (adminEmail) {
        try {
          const { generateOrderReceiptBuffer } = require('../utils/pdfService');
          const destCountry = (createdOrder.shippingAddress?.country || 'South Africa').trim();
          const isLocal = ['south africa', 'za', 'rsa'].includes(destCountry.toLowerCase());
          const scopeLabel = isLocal ? 'LOCAL' : 'INTERNATIONAL';
          const orderCode = createdOrder.invoiceNumber || createdOrder.orderId || createdOrder._id;

          const customerMock = user || {
            name: createdOrder.guestInfo?.name || createdOrder.shippingAddress?.name || 'Customer',
            email: recipientEmail || 'admin@grandstoreglobal.com',
            phone: createdOrder.guestInfo?.phone || createdOrder.shippingAddress?.phone || ''
          };

          let pdfBuffer = null;
          try {
            pdfBuffer = await generateOrderReceiptBuffer(createdOrder, customerMock);
          } catch (pdfErr) {
            console.warn('Could not generate PDF receipt for new order alert:', pdfErr.message);
          }

          const attachments = pdfBuffer ? [{
            filename: `Tax-Invoice-${orderCode}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf'
          }] : [];

          await sendEmail({
            to: adminEmail,
            type: 'billing',
            subject: `🔔 [NEW ORDER - ${scopeLabel}] #${orderCode} - ${paymentMethod} (${createdOrder.isPaid ? 'PAID' : 'Awaiting Payment'})`,
            html: newOrderAdminNotificationTemplate(createdOrder, paymentMethod),
            attachments
          });
        } catch (adminErr) {
          console.warn('Failed to send new order alert to admin:', adminErr.message);
        }
      }
    } catch (err) {
      console.error('Failed to send checkout email:', err);
    }

    res.status(201).json(stripOrderSupplierFields(createdOrder.toObject ? createdOrder.toObject() : createdOrder));
  } catch (error) {
    console.error('Add Order Error:', error);
    res.status(500).json({ message: 'Server Error adding order', error: error.message });
  }
};

/**
 * Process the ledger transactions and wallet updates after a successful payment
 * This function will be called by the PayFast ITN Webhook Controller
 */
const processOrderPayment = async (orderId) => {
  let order = null;
  if (mongoose.Types.ObjectId.isValid(orderId)) {
    order = await Order.findById(orderId);
  }
  if (!order) {
    order = await Order.findOne({
      $or: [
        { orderId: orderId },
        { invoiceNumber: orderId },
        { depositReference: orderId },
        { transactionId: orderId }
      ]
    });
  }
  if (!order) throw new Error(`Order not found for identifier: ${orderId}`);
  if (order.isPaid) return true; // Already paid, idempotent
  if (order.paymentStatus === 'Cancelled' || order.paymentStatus === 'Failed') {
    throw new Error(`Cannot process payment for ${order.paymentStatus.toLowerCase()} order`);
  }

  // Update order status
  order.isPaid = true;
  order.paidAt = Date.now();
  order.paymentStatus = 'Paid';
  await order.save();

  // Transition all associated shipments to 'Order Confirmed' now that payment is cleared
  if (Array.isArray(order.shipments) && order.shipments.length > 0) {
    const Shipment = require('../models/Shipment');
    await Shipment.updateMany(
      { _id: { $in: order.shipments } },
      { status: 'Order Confirmed' }
    ).catch(err => console.error('Error updating shipment status to Order Confirmed:', err));
  }

  // Atomically decrement stock for all purchased items
  if (Array.isArray(order.orderItems)) {
    for (const item of order.orderItems) {
      const productId = item.product || item.id || item._id;
      const qty = Number(item.quantity) || 1;
      if (productId) {
        try {
          const isOid = /^[0-9a-fA-F]{24}$/.test(productId.toString());
          await Product.updateOne(
            {
              $or: [
                ...(isOid ? [{ _id: productId }] : []),
                { id: productId.toString() }
              ],
              stock: { $gte: qty }
            },
            { $inc: { stock: -qty } }
          );
        } catch (stockErr) {
          console.error(`Error decrementing stock for product ${productId}:`, stockErr);
        }
      }
    }
  }
  
  // Reward the referrer if this was the customer's first order
  try {
    const User = require('../models/User');
    const user = order.user ? await User.findById(order.user) : null;
    
    // Check if previous paid orders exist (excluding this one)
    const previousPaidOrders = order.user ? await Order.countDocuments({ user: order.user, isPaid: true, _id: { $ne: order._id } }) : 0;
    
    if (previousPaidOrders === 0 && user && user.referredBy) {
      const PlatformSettings = require('../models/PlatformSettings');
      const settings = await PlatformSettings.findOne();
      
      const referringUser = await User.findById(user.referredBy);
      if (referringUser) {
        // Admin configurable cap on how many people a referrer can earn R50 from (0 = unlimited)
        const maxRewarded = settings?.referralMaxRewardedUsers !== undefined 
          ? Number(settings.referralMaxRewardedUsers) 
          : 5;
        
        const currentRewardedCount = Number(referringUser.totalReferrals) || 0;

        if (maxRewarded === 0 || currentRewardedCount < maxRewarded) {
          let reward = 50;
          if (settings) {
            if (settings.referralRewardType === 'percentage') {
              reward = parseFloat(((order.subTotal * (settings.referralRewardAmount || 5)) / 100).toFixed(2));
            } else {
              reward = Number(settings.referralRewardAmount) !== undefined ? Number(settings.referralRewardAmount) : 50;
            }
          } else {
            reward = 50;
          }
      
          referringUser.rewardBalance = (Number(referringUser.rewardBalance) || 0) + reward;
          referringUser.totalReferrals = currentRewardedCount + 1;
          await referringUser.save();
          console.log(`Credited R${reward} to referrer ${referringUser.email} (Referral ${referringUser.totalReferrals}/${maxRewarded === 0 ? 'Unlimited' : maxRewarded})`);
        } else {
          console.log(`Referrer ${referringUser.email} reached max reward cap of ${maxRewarded} people. No reward credited.`);
        }
      }
    }
  } catch (err) {
    console.error('Error rewarding referrer:', err);
  }
  
  // Credit Super Coins immediately upon payment
  try {
    if (order.superCoinsEarned > 0 && order.user) {
      const User = require('../models/User');
      const user = await User.findById(order.user);
      if (user) {
        user.pendingSuperCoins = Math.max(0, (user.pendingSuperCoins || 0) - order.superCoinsEarned);
        user.superCoinsBalance = (user.superCoinsBalance || 0) + order.superCoinsEarned;
        await user.save();
        console.log(`Credited ${order.superCoinsEarned} Super Coins to user ${user.email} after payment.`);
        
        // Ledger entry update or insert
        const SuperCoinLedger = require('../models/SuperCoinLedger');
        const existingEarnLedger = await SuperCoinLedger.findOne({ orderId: order._id, type: 'earned' });
        if (existingEarnLedger) {
          existingEarnLedger.status = 'completed';
          existingEarnLedger.amount = order.superCoinsEarned;
          existingEarnLedger.description = `Earned ${order.superCoinsEarned} Super Coins on order #${order.invoiceNumber || order.orderId} (Payment Confirmed)`;
          existingEarnLedger.balanceSnapshot = user.superCoinsBalance;
          await existingEarnLedger.save();
        } else {
          await SuperCoinLedger.create({
            userId: user._id,
            amount: order.superCoinsEarned,
            type: 'earned',
            activity: 'purchase',
            status: 'completed',
            orderId: order._id,
            orderRef: order.invoiceNumber || order.orderId,
            description: `Earned ${order.superCoinsEarned} Super Coins on order #${order.invoiceNumber || order.orderId} (Payment Confirmed)`,
            balanceSnapshot: user.superCoinsBalance
          });
        }
      }
    }
  } catch (err) {
    console.error('Error crediting super coins on payment:', err);
  }

  // === EVENT SOURCING: Append PaymentVerified Event ===
  const CheckoutEngine = require('../services/CheckoutEngine');
  await CheckoutEngine.appendEvent(order._id.toString(), 'PaymentVerified', {
    method: 'PayFast / Gateway',
    timestamp: new Date()
  }, null);

  // Send Order Confirmation Email
  try {
    const { sendEmail, getAdminEmail } = require('../utils/emailService');
    const {
      orderConfirmationTemplate,
      orderPaidAdminNotificationTemplate,
      giftOrderAdminNotificationTemplate
    } = require('../utils/emailTemplates');
    const { generateOrderReceiptBuffer } = require('../utils/pdfService');
    // We need user email, so let's populate user if not already
    const User = require('../models/User');
    const user = order.user ? await User.findById(order.user) : null;
    const recipientEmail = user ? user.email : order.guestInfo?.email;
    const adminEmail = (typeof getAdminEmail === 'function' ? getAdminEmail() : null) || process.env.ORDERS_ADMIN_EMAIL || process.env.ADMIN_EMAIL || process.env.INFO_SMTP_USER || 'info@grandstoreglobal.com';

    if (recipientEmail) {
      const customerMock = user || {
        name: order.guestInfo?.name || 'Customer',
        email: recipientEmail,
        phone: order.guestInfo?.phone || ''
      };
      const pdfBuffer = await generateOrderReceiptBuffer(order, customerMock);
      await sendEmail({
        to: recipientEmail,
        bcc: adminEmail,
        type: 'billing',
        subject: `Payment Receipt #${order.invoiceNumber || order.orderId || order._id}`,
        html: orderConfirmationTemplate(order),
        attachments: [
          {
            filename: `Receipt-${order.invoiceNumber || order._id}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf'
          }
        ]
      });

      // Dedicated payment confirmation alert dispatched to store admin mailbox
      if (adminEmail) {
        try {
          const destCountry = (order.shippingAddress?.country || 'South Africa').trim();
          const isLocal = ['south africa', 'za', 'rsa'].includes(destCountry.toLowerCase());
          const scopeLabel = isLocal ? 'LOCAL' : 'INTERNATIONAL';
          const orderCode = order.invoiceNumber || order.orderId || order._id;

          const orderForAdminEmail = order.toObject ? order.toObject() : { ...order };
          await attachSuppliersToOrders(orderForAdminEmail);

          await sendEmail({
            to: adminEmail,
            type: 'billing',
            subject: `💰 [PAYMENT RECEIVED - ${scopeLabel}] Order #${orderCode} Paid (${order.paymentMethod || 'Online'})`,
            html: orderPaidAdminNotificationTemplate(orderForAdminEmail),
            attachments: [
              {
                filename: `Tax-Invoice-${orderCode}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf'
              }
            ]
          });
        } catch (adminPaidErr) {
          console.warn('Failed to send paid order alert to admin:', adminPaidErr.message);
        }
      }

      // Send admin gift packaging alert if this order is a gift
      if (order.isGift && adminEmail) {
        try {
          await sendEmail({
            to: adminEmail,
            type: 'billing',
            subject: `🎁 [GIFT DISPATCH READY] Order #${order.invoiceNumber || order.orderId || order._id} Paid - Prepare Gift Packaging`,
            html: giftOrderAdminNotificationTemplate(order),
            attachments: [
              {
                filename: `Receipt-${order.invoiceNumber || order._id}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf'
              }
            ]
          });
        } catch (adminGiftErr) {
          console.warn('Failed to send paid gift alert to admin:', adminGiftErr.message);
        }
      }
    }
  } catch (err) {
    console.error('Failed to send order confirmation email:', err);
  }

  // === GENERATE ACCOUNTING LEDGER ===
  const shopCodeDoc = await SystemCode.findOne({ code: 'SHP' });
  const moduleCode = shopCodeDoc ? shopCodeDoc.code : 'SHP';
  const year = new Date().getFullYear().toString().slice(-2);
  const isAuctionOrder = (order.orderItems || []).some(i => i.category === 'Auction');

  // 1. Customer Payment Transaction
  let customerPaymentTxn = await Transaction.findOne({ gsReference: order.transactionId });
  if (!customerPaymentTxn) {
    customerPaymentTxn = new Transaction({
      gsReference: order.transactionId,
      type: 'payment',
      module: isAuctionOrder ? 'auction' : 'shop',
      amount: order.totalPrice,
      netAmount: parseFloat((order.totalPrice - (order.gatewayFeeAmount || 0)).toFixed(2)),
      customer: order.user,
      order: order._id,
      status: 'cleared',
      description: isAuctionOrder ? `Auction Payment - Order ${order.orderId || ''}` : 'Customer order payment'
    });
    await customerPaymentTxn.save();
  } else {
    customerPaymentTxn.status = 'cleared';
    customerPaymentTxn.amount = order.totalPrice;
    customerPaymentTxn.netAmount = parseFloat((order.totalPrice - (order.gatewayFeeAmount || 0)).toFixed(2));
    if (order.user) customerPaymentTxn.customer = order.user;
    if (order._id) customerPaymentTxn.order = order._id;
    await customerPaymentTxn.save();
  }

  // 2. Grand Store Commission Transaction
  if (order.commissionAmount > 0) {
    let commissionTxn = await Transaction.findOne({ order: order._id, type: 'commission' });
    if (!commissionTxn) {
      const gsCommSeqNum = await getNextSequence('shopOrder');
      commissionTxn = new Transaction({
        gsReference: `GS-${year}-${moduleCode}-COM-${gsCommSeqNum.toString().padStart(6, '0')}`,
        type: 'commission',
        module: isAuctionOrder ? 'auction' : 'shop',
        amount: order.commissionAmount,
        netAmount: order.commissionAmount,
        order: order._id,
        status: 'cleared',
        description: 'Marketplace commission from order'
      });
      await commissionTxn.save();
    }
  }

  // 2.5 VAT Transaction
  if (order.vatAmount > 0) {
    let vatTxn = await Transaction.findOne({ order: order._id, type: 'vat' });
    if (!vatTxn) {
      const gsVatSeqNum = await getNextSequence('shopOrder');
      vatTxn = new Transaction({
        gsReference: `GS-${year}-${moduleCode}-VAT-${gsVatSeqNum.toString().padStart(6, '0')}`,
        type: 'vat',
        module: isAuctionOrder ? 'auction' : 'shop',
        amount: order.vatAmount,
        netAmount: order.vatAmount,
        order: order._id,
        status: 'cleared',
        description: 'VAT collected from order'
      });
      await vatTxn.save();
    }
  }

  // 3. Vendor Payable Transactions & Wallet Updates
  for (const payable of (order.vendorPayables || [])) {
    if (!payable.vendorId) continue; // Skip admin-owned items

    let payableTxn = await Transaction.findOne({ order: order._id, type: 'payout', vendor: payable.vendorId });
    if (!payableTxn) {
      const vendorSeqNum = await getNextSequence('shopOrder');
      payableTxn = new Transaction({
        gsReference: `GS-${year}-${moduleCode}-PAYABLE-${vendorSeqNum.toString().padStart(6, '0')}`,
        type: 'payout',
        module: isAuctionOrder ? 'auction' : 'shop',
        amount: payable.netPayable,
        netAmount: payable.netPayable,
        vendor: payable.vendorId,
        order: order._id,
        status: 'pending', // Pending until payout is cleared
        description: 'Vendor payable from order'
      });
      await payableTxn.save();

      // Update Vendor Wallet
      let wallet = await Wallet.findOne({ vendorId: payable.vendorId });
      if (!wallet) {
        wallet = new Wallet({ vendorId: payable.vendorId });
      }
      wallet.pendingBalance += payable.netPayable;
      wallet.totalEarned += payable.netPayable; // Total earned tracks gross earnings
      await wallet.save();
    }
  }

  // 4. Update AuctionLot if this order contains an auction lot
  try {
    const AuctionLot = require('../models/AuctionLot');
    for (const item of order.orderItems) {
      if (item.product && mongoose.Types.ObjectId.isValid(item.product)) {
        const lot = await AuctionLot.findById(item.product);
        if (lot) {
          lot.paymentStatus = 'Paid';
          lot.status = 'sold';
          await lot.save();
        }
      }
    }
  } catch (auctionSyncErr) {
    console.error('Error syncing auction lot status in processOrderPayment:', auctionSyncErr);
  }

  // 5. Update CPA Section 45 compliant Auction Trust Ledger
  try {
    const AuctionLedger = require('../models/AuctionLedger');
    for (const item of order.orderItems) {
      if (item.product && mongoose.Types.ObjectId.isValid(item.product)) {
        const ledger = await AuctionLedger.findOne({ lot: item.product });
        if (ledger) {
          ledger.settlementStatus = 'HELD_IN_ESCROW';
          ledger.settlementClearedAt = new Date();
          await ledger.save();
        }
      }
    }
  } catch (ledgerErr) {
    console.warn('AuctionLedger sync warning in processOrderPayment:', ledgerErr.message);
  }

  return true;
};

/**
 * Global cancellation of an unpaid order payment
 * Can be invoked by PayFast ITN (CANCELLED/FAILED), customer aborting on gateway, or admin.
 */
const cancelOrderPayment = async (orderId, reason = 'Payment cancelled', forceRefund = false) => {
  const mongoose = require('mongoose');
  const Order = require('../models/Order');
  const Shipment = require('../models/Shipment');
  const User = require('../models/User');
  const SuperCoinLedger = require('../models/SuperCoinLedger');
  const CheckoutEngine = require('../services/CheckoutEngine');

  let order = null;
  if (mongoose.Types.ObjectId.isValid(orderId)) {
    order = await Order.findById(orderId);
  }
  if (!order) {
    order = await Order.findOne({ $or: [{ orderId: orderId }, { invoiceNumber: orderId }] });
  }
  if (!order) {
    console.warn(`cancelOrderPayment: Order ${orderId} not found`);
    return null;
  }

  // Idempotent & safety guard: If order is already paid, do NOT cancel it unless forceRefund is explicitly requested
  if ((order.isPaid || order.paymentStatus === 'Paid') && !forceRefund) {
    console.warn(`cancelOrderPayment: Order ${order._id} is already paid. Cancellation skipped.`);
    return order;
  }

  // If order was paid, restore product stock
  if (order.isPaid && Array.isArray(order.orderItems)) {
    for (const item of order.orderItems) {
      const productId = item.product || item.id || item._id;
      const qty = Number(item.quantity) || 1;
      if (productId) {
        try {
          const isOid = /^[0-9a-fA-F]{24}$/.test(productId.toString());
          await Product.updateOne(
            {
              $or: [
                ...(isOid ? [{ _id: productId }] : []),
                { id: productId.toString() }
              ]
            },
            { $inc: { stock: qty } }
          );
        } catch (stockErr) {
          console.error(`Error restoring stock for product ${productId}:`, stockErr);
        }
      }
    }
  }

  order.paymentStatus = 'Cancelled';
  order.deliveryStatusText = 'Cancelled';
  await order.save();

  // 1. Transition all associated shipments to 'Cancelled'
  if (Array.isArray(order.shipments) && order.shipments.length > 0) {
    await Shipment.updateMany(
      { _id: { $in: order.shipments } },
      { $set: { status: 'Cancelled' } }
    ).catch(err => console.error('Error updating shipments to Cancelled:', err));
  }

  // 2. Refund any SuperCoins redeemed by the user and reverse any pending earned coins
  if (order.user) {
    try {
      const user = await User.findById(order.user);
      if (user) {
        let userModified = false;

        // Refund redeemed SuperCoins if not yet refunded
        if (order.superCoinsUsed > 0 && !order.superCoinsRefunded) {
          user.superCoinsBalance = (user.superCoinsBalance || 0) + order.superCoinsUsed;
          order.superCoinsRefunded = true;
          userModified = true;

          await SuperCoinLedger.create({
            userId: user._id,
            amount: order.superCoinsUsed,
            type: 'earned',
            activity: 'order_discount',
            status: 'completed',
            orderId: order._id,
            orderRef: order.invoiceNumber || order.orderId,
            description: `Refunded ${order.superCoinsUsed} Super Coins for cancelled order #${order.invoiceNumber || order.orderId}`,
            balanceSnapshot: user.superCoinsBalance
          }).catch(err => console.error('Error recording SuperCoin refund ledger:', err));
        }

        // Deduct any pending earned coins from this cancelled order
        if (order.superCoinsEarned > 0 && (user.pendingSuperCoins || 0) > 0) {
          user.pendingSuperCoins = Math.max(0, (user.pendingSuperCoins || 0) - order.superCoinsEarned);
          userModified = true;
        }

        if (userModified) {
          await user.save();
          await order.save();
        }

        // Mark any pending earned ledger entries for this cancelled order as cancelled
        await SuperCoinLedger.updateMany(
          { orderId: order._id, status: 'pending' },
          { $set: { status: 'cancelled' } }
        ).catch(err => console.error('Error cancelling pending SuperCoin ledger:', err));
      }
    } catch (scErr) {
      console.error('Error refunding Super Coins on order cancellation:', scErr);
    }
  }

  // 3. Append Event Sourcing: OrderCancelled
  try {
    await CheckoutEngine.appendEvent(order._id.toString(), 'OrderCancelled', {
      reason,
      cancelledAt: new Date()
    }, order.user || null);
  } catch (evErr) {
    console.warn('CheckoutEngine appendEvent OrderCancelled warning:', evErr.message);
  }

  // 4. Dispatch Payment Failed / Cancelled Notification to Customer's Gmail
  if (!order.failureEmailDispatched) {
    try {
      const { sendEmail } = require('../utils/emailService');
      const { paymentFailedEmailTemplate } = require('../utils/emailTemplates');
      const user = order.user ? await User.findById(order.user) : null;
      const customerEmail = user?.email || order.guestInfo?.email || order.shippingAddress?.email;
      const customerName = user?.name || order.guestInfo?.name || order.shippingAddress?.fullName || 'Valued Patron';

      if (customerEmail) {
        const storeUrl = process.env.FRONTEND_URL || 'https://grandstoreglobal.com';
        const isAuctionOrder = Boolean(
          (order.transactionId && order.transactionId.includes('AUC')) ||
          (order.orderItems || []).some(it => it.category === 'Auction' || (it.name && it.name.toLowerCase().includes('auction')))
        );
        const auctionLotId = isAuctionOrder && order.orderItems?.[0]?.product ? String(order.orderItems[0].product) : null;

        let retryUrl = '';
        let itemName = '';
        let subject = '';

        if (isAuctionOrder && auctionLotId) {
          itemName = order.orderItems?.[0]?.name || 'Won Auction Lot';
          retryUrl = `${storeUrl}/auction/checkout/${auctionLotId}?payment=cancel`;
          subject = `Payment Notice • ${itemName} Checkout Unsuccessful`;
        } else {
          itemName = `Shop Order (${(order.orderItems || []).length} item${(order.orderItems || []).length === 1 ? '' : 's'})`;
          retryUrl = order.isGuest
            ? `${storeUrl}/order-success/${order._id}?payment=cancel&guest=true`
            : `${storeUrl}/customer/order/${order._id}?payment=cancel`;
          subject = `Payment Notice: Order #${order.invoiceNumber || order.orderId} Unsuccessful`;
        }

        await sendEmail({
          to: customerEmail,
          subject,
          html: paymentFailedEmailTemplate({
            customerName,
            reference: order.orderId || order.invoiceNumber || String(order._id),
            itemName,
            amount: order.totalPrice,
            retryUrl,
            reason: reason || 'Your payment attempt was cancelled or could not be verified by PayFast. No funds were debited.'
          })
        });
        order.failureEmailDispatched = true;
        await order.save();
      }
    } catch (emailErr) {
      console.warn('cancelOrderPayment: failed to send payment failure email:', emailErr.message);
    }
  }

  console.log(`Order ${order._id} successfully marked Cancelled. Reason: ${reason}`);
  return order;
};

// Route controller for POST /api/orders/:id/cancel-payment
const cancelOrderPaymentHandler = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const order = await cancelOrderPayment(id, reason || 'Customer cancelled payment on gateway');
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    res.json({ success: true, message: 'Order payment cancelled successfully', order });
  } catch (error) {
    console.error('Error in cancelOrderPaymentHandler:', error);
    res.status(500).json({ message: 'Failed to cancel order payment', error: error.message });
  }
};

// Helper to guarantee all order items have product images populated
const ensureOrderItemsImages = async (ordersList) => {
  if (!ordersList) return ordersList;
  const isArray = Array.isArray(ordersList);
  const list = isArray ? ordersList : [ordersList];
  const Product = require('../models/Product');

  const missingKeys = new Set();
  const missingNames = new Set();

  for (const ord of list) {
    if (!ord || !Array.isArray(ord.orderItems)) continue;
    for (const it of ord.orderItems) {
      if (!it.image || typeof it.image !== 'string' || it.image.trim() === '') {
        if (it.product) missingKeys.add(it.product.toString());
        if (it.name) missingNames.add(it.name.trim());
      }
    }
  }

  if (missingKeys.size === 0 && missingNames.size === 0) return ordersList;

  const keyList = Array.from(missingKeys);
  const nameList = Array.from(missingNames);

  const orConditions = [];
  if (keyList.length > 0) {
    orConditions.push({ id: { $in: keyList } });
    const objectIds = keyList.filter(k => /^[0-9a-fA-F]{24}$/.test(k));
    if (objectIds.length > 0) {
      orConditions.push({ _id: { $in: objectIds } });
    }
  }
  if (nameList.length > 0) {
    orConditions.push({ name: { $in: nameList } });
  }

  const matched = await Product.find({ $or: orConditions })
    .select('id _id name image gallery imageSourceUrl')
    .lean();

  const imgMap = new Map();
  for (const p of matched) {
    const img = p.image || (Array.isArray(p.gallery) && p.gallery[0]) || p.imageSourceUrl || '';
    if (img) {
      if (p.id) imgMap.set(p.id.toString(), img);
      if (p._id) imgMap.set(p._id.toString(), img);
      if (p.name) imgMap.set(p.name.toLowerCase().trim(), img);
    }
  }

  for (const ord of list) {
    if (!ord || !Array.isArray(ord.orderItems)) continue;
    for (const it of ord.orderItems) {
      if (!it.image || typeof it.image !== 'string' || it.image.trim() === '') {
        const k = it.product ? it.product.toString() : '';
        const nameK = it.name ? it.name.toLowerCase().trim() : '';
        const resolved = (k && imgMap.get(k)) || (nameK && imgMap.get(nameK)) || '';
        if (resolved) {
          it.image = resolved;
        }
      }
    }
  }

  return ordersList;
};

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = async (req, res) => {
  try {
    const rawOrders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
    
    // Deduplicate any race-condition auction orders for the same lot
    const seenAuctionLots = new Map();
    const orders = [];

    for (const order of rawOrders) {
      const auctionItem = order.orderItems?.find(item => item.product && (
        item.category === 'Auction' || 
        item.name?.toLowerCase().includes('auction lot') ||
        order.transactionId?.includes('-AUC-')
      ));
      
      if (auctionItem && auctionItem.product) {
        const lotId = auctionItem.product.toString();
        if (seenAuctionLots.has(lotId)) {
          const existingIdx = seenAuctionLots.get(lotId);
          const existingOrder = orders[existingIdx];
          // If this order is paid and existing wasn't, prioritize the paid order
          if ((order.isPaid || order.paymentStatus === 'Paid') && !(existingOrder.isPaid || existingOrder.paymentStatus === 'Paid')) {
            orders[existingIdx] = order;
          }
          // Discard the duplicate ghost order
          continue;
        } else {
          seenAuctionLots.set(lotId, orders.length);
          orders.push(order);
        }
      } else {
        orders.push(order);
      }
    }

    // Safety Net: Reconcile any unrefunded SuperCoins on cancelled/failed orders
    try {
      const User = require('../models/User');
      const SuperCoinLedger = require('../models/SuperCoinLedger');
      let coinsToRefund = 0;

      for (const ord of orders) {
        const isCancelled = ['cancelled', 'failed'].includes((ord.paymentStatus || '').toLowerCase());
        if (isCancelled && ord.superCoinsUsed > 0 && !ord.superCoinsRefunded) {
          ord.superCoinsRefunded = true;
          coinsToRefund += ord.superCoinsUsed;
          await ord.save();

          await SuperCoinLedger.create({
            userId: req.user._id,
            amount: ord.superCoinsUsed,
            type: 'earned',
            activity: 'order_discount',
            status: 'completed',
            orderId: ord._id,
            orderRef: ord.invoiceNumber || ord.orderId,
            description: `Refunded ${ord.superCoinsUsed} Super Coins for cancelled order #${ord.invoiceNumber || ord.orderId}`,
          }).catch(() => {});
        }
      }

      if (coinsToRefund > 0) {
        await User.findByIdAndUpdate(req.user._id, {
          $inc: { superCoinsBalance: coinsToRefund }
        });
      }
    } catch (scCheckErr) {
      console.warn('SuperCoin auto-reconcile in getMyOrders warning:', scCheckErr.message);
    }

    await ensureOrderItemsImages(orders);
    res.json(orders.map((o) => stripOrderSupplierFields(o.toObject ? o.toObject() : o)));
  } catch (error) {
    console.error('Get My Orders Error:', error);
    res.status(500).json({ message: 'Server Error getting my orders' });
  }
};

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = async (req, res) => {
  try {
    const lookupId = req.params.id;
    let order = null;

    if (mongoose.Types.ObjectId.isValid(lookupId)) {
      order = await Order.findById(lookupId)
        .populate('user', 'name email')
        .populate('shipments');
    }

    if (!order && lookupId) {
      order = await Order.findOne({
        $or: [
          { orderId: lookupId },
          { depositReference: lookupId },
          { invoiceNumber: lookupId }
        ]
      })
      .populate('user', 'name email')
      .populate('shipments');
    }

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Access control:
    const isOwner = order.user && req.user && (order.user._id ? order.user._id.toString() : order.user.toString()) === req.user._id.toString();
    const isAdmin = req.user && ['admin', 'super_admin', 'product_manager', 'finance_staff', 'accountant'].includes(req.user.role);
    const providedGuestToken = req.headers['x-guest-access-token'] || req.query.token || req.query.guestAccessToken;
    const isAuthorizedGuest = order.isGuest && order.guestAccessToken && providedGuestToken && order.guestAccessToken === providedGuestToken;
    const isVendorForShipment = req.user && (order.shipments || []).some(s => s.vendorId && s.vendorId.toString() === req.user._id.toString());

    if (!isOwner && !isAdmin && !isAuthorizedGuest && !isVendorForShipment) {
      return res.status(403).json({ message: 'Not authorized to view this order' });
    }

    await ensureOrderItemsImages(order);
    const plainOrder = order.toObject ? order.toObject() : order;
    if (isAdmin) {
      await attachSuppliersToOrders(plainOrder);
      return res.json(plainOrder);
    }
    res.json(stripOrderSupplierFields(plainOrder));
  } catch (error) {
    console.error('Get Order Error:', error);
    res.status(500).json({ message: 'Server Error getting order' });
  }
};

// @desc    Get logged in vendor orders/sales (Shipments)
// @route   GET /api/orders/vendor/sales
// @access  Private (Vendor only)
const getVendorOrders = async (req, res) => {
  try {
    const Shipment = require('../models/Shipment');
    const Order = require('../models/Order');
    
    const managesInternalOrders = ['admin', 'super_admin', 'product_manager'].includes(req.user.role);
    const filter = managesInternalOrders ? {} : { vendorId: req.user._id };
    const shipments = await Shipment.find(filter)
      .sort({ createdAt: -1 })
      .populate('customerId', 'name email');

    // Attach items from the master order
    const populatedShipmentsRaw = await Promise.all(shipments.map(async (shp) => {
      const masterOrder = await Order.findById(shp.orderId);
      
      // === EVENT SOURCING: Filter out unapproved / unpaid orders ===
      if (!masterOrder || (!masterOrder.isPaid && masterOrder.paymentStatus !== 'Paid')) {
        return null;
      }

      let items = masterOrder.orderItems.filter(item => {
        if (managesInternalOrders) {
          return !shp.vendorId ? !item.vendorId : (item.vendorId && item.vendorId.toString() === shp.vendorId.toString());
        }
        return item.vendorId && item.vendorId.toString() === req.user._id.toString();
      });
      
      const vendorGross = items.reduce((acc, item) => acc + (item.price * item.quantity), 0);
      const commissionAmount = parseFloat(((vendorGross * 15) / 100).toFixed(2));
      const vendorNet = parseFloat((vendorGross - commissionAmount).toFixed(2));

      return {
        _id: shp._id,
        shipmentId: shp.shipmentId,
        subOrderRef: shp.subOrderRef || `${shp.orderRef}-S01`,
        orderId: shp.orderId,
        orderRef: shp.orderRef,
        originCountry: shp.originCountry || 'South Africa',
        destCountry: shp.destCountry || masterOrder.shippingAddress?.country || 'South Africa',
        isInternational: Boolean(shp.isInternational),
        createdAt: shp.createdAt,
        status: shp.status,
        courierName: shp.courierName || (shp.legs && shp.legs.length > 0 ? shp.legs[0].courierName : 'Vendor Managed'),
        serviceLevel: shp.serviceLevel || 'Standard Express Delivery',
        shippingCost: shp.customerShippingCharge,
        trackingNumber: shp.mainTrackingNumber || shp.aramexWaybillNumber || shp.tcgWaybillNumber,
        deliveryAddress: shp.deliveryAddress,
        customerName: shp.customerId ? shp.customerId.name : (masterOrder.shippingAddress?.fullName || masterOrder.guestInfo?.name || 'Customer'),
        customerEmail: shp.customerId ? shp.customerId.email : (masterOrder.shippingAddress?.email || masterOrder.guestInfo?.email || ''),
        customerPhone: masterOrder.shippingAddress?.phone || masterOrder.shippingAddress?.phoneNumber || masterOrder.guestInfo?.phone || '',
        adminMessages: masterOrder.adminMessages || [],
        latestAdminMessage: masterOrder.latestAdminMessage || null,
        items: items,
        vendorTotal: vendorGross,
        financialSplit: shp.financialSplit || {
          merchandiseSubtotal: vendorGross,
          commissionRatePct: 15,
          commissionAmount: commissionAmount,
          vendorNetProceeds: vendorNet,
          courierShippingCost: shp.customerShippingCharge || 0
        },
        customsCompliance: shp.customsCompliance || { terms: 'DAP' }
      };
    }));

    // Remove nulls (unpaid/unapproved orders)
    const populatedShipments = populatedShipmentsRaw.filter(shp => shp !== null);

    res.json(populatedShipments);
  } catch (error) {
    console.error('Get Vendor Orders Error:', error);
    res.status(500).json({ message: 'Server Error getting vendor orders' });
  }
};

// @desc    Get single vendor shipment/order detail
// @route   GET /api/orders/vendor/sales/:shipmentId
// @access  Private (Vendor/Product Staff)
const getVendorOrderById = async (req, res) => {
  try {
    const Shipment = require('../models/Shipment');
    const Order = require('../models/Order');
    const mongoose = require('mongoose');

    const { shipmentId } = req.params;
    let shipment = null;
    if (mongoose.Types.ObjectId.isValid(shipmentId)) {
      shipment = await Shipment.findById(shipmentId);
    }
    if (!shipment) {
      shipment = await Shipment.findOne({ shipmentId });
    }
    if (!shipment) {
      return res.status(404).json({ message: 'Shipment not found' });
    }

    const managesInternalOrders = ['admin', 'super_admin', 'product_manager'].includes(req.user.role);
    const ownsShipment = shipment.vendorId && shipment.vendorId.toString() === req.user._id.toString();
    if ((!shipment.vendorId && !managesInternalOrders) || (shipment.vendorId && !ownsShipment && !managesInternalOrders)) {
      return res.status(403).json({ message: 'Not authorized to view this shipment' });
    }

    const masterOrder = await Order.findById(shipment.orderId).populate('customerId', 'name email');
    if (!masterOrder) {
      return res.status(404).json({ message: 'Master order not found' });
    }

    let items = masterOrder.orderItems.filter(item => {
      if (managesInternalOrders) return !item.vendorId;
      return item.vendorId && item.vendorId.toString() === req.user._id.toString();
    });

    const vendorGross = items.reduce((acc, item) => acc + (item.price * item.quantity), 0);
    const commissionAmount = parseFloat(((vendorGross * 15) / 100).toFixed(2));
    const vendorNet = parseFloat((vendorGross - commissionAmount).toFixed(2));

    const result = {
      _id: shipment._id,
      shipmentId: shipment.shipmentId,
      subOrderRef: shipment.subOrderRef || `${shipment.orderRef || masterOrder.orderId}-S01`,
      orderId: shipment.orderId,
      orderRef: shipment.orderRef || masterOrder.invoiceNumber || masterOrder.orderId,
      originCountry: shipment.originCountry || 'South Africa',
      destCountry: shipment.destCountry || masterOrder.shippingAddress?.country || 'South Africa',
      isInternational: Boolean(shipment.isInternational),
      createdAt: shipment.createdAt,
      status: shipment.status,
      courierName: shipment.courierName || (shipment.legs && shipment.legs.length > 0 ? shipment.legs[0].courierName : 'Vendor Managed'),
      serviceLevel: shipment.serviceLevel || 'Standard Express Delivery',
      shippingCost: shipment.customerShippingCharge,
      trackingNumber: shipment.mainTrackingNumber || shipment.aramexWaybillNumber || shipment.tcgWaybillNumber,
      deliveryAddress: shipment.deliveryAddress || masterOrder.shippingAddress,
      deliveryPreference: masterOrder.deliveryPreference,
      selectedPostnetStore: masterOrder.selectedPostnetStore,
      customerName: masterOrder.customerId ? masterOrder.customerId.name : (masterOrder.shippingAddress?.fullName || masterOrder.guestInfo?.name || 'Customer'),
      customerEmail: masterOrder.customerId ? masterOrder.customerId.email : (masterOrder.shippingAddress?.email || masterOrder.guestInfo?.email || ''),
      customerPhone: masterOrder.shippingAddress?.phone || masterOrder.shippingAddress?.phoneNumber || masterOrder.guestInfo?.phone || '',
      adminMessages: masterOrder.adminMessages || [],
      latestAdminMessage: masterOrder.latestAdminMessage || null,
      packaging: masterOrder.packaging || null,
      driver: masterOrder.driver || null,
      aramexWaybillNumber: masterOrder.aramexWaybillNumber || shipment.aramexWaybillNumber || (masterOrder.driver && masterOrder.driver.waybillNumber) || null,
      aramexCollectionRef: masterOrder.driver?.collectionRef || shipment.aramexCollectionRef || null,
      isPaid: masterOrder.isPaid,
      paymentMethod: masterOrder.paymentMethod,
      items: items,
      vendorTotal: vendorGross,
      financialSplit: shipment.financialSplit || {
        merchandiseSubtotal: vendorGross,
        commissionRatePct: 15,
        commissionAmount: commissionAmount,
        vendorNetProceeds: vendorNet,
        courierShippingCost: shipment.customerShippingCharge || 0
      },
      customsCompliance: shipment.customsCompliance || { terms: 'DAP' }
    };

    res.json(result);
  } catch (error) {
    console.error('Get Vendor Order Detail Error:', error);
    res.status(500).json({ message: 'Server error retrieving shipment details' });
  }
};

// @desc    Update a retail shipment's fulfilment status
// @route   PATCH /api/orders/vendor/sales/:shipmentId/status
// @access  Private (Vendor/Product Staff)
const updateShipmentStatus = async (req, res) => {
  try {
    const Shipment = require('../models/Shipment');
    const Order = require('../models/Order');
    const mongoose = require('mongoose');

    const allowedStatuses = [
      'Order Confirmed',
      'Preparing',
      'Collected',
      'In Transit',
      'Out for Delivery',
      'Delivered',
      'Delayed',
      'Failed',
    ];
    const status = String(req.body.status || '');
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid shipment status' });
    }

    let shipment = null;
    if (mongoose.Types.ObjectId.isValid(req.params.shipmentId)) {
      shipment = await Shipment.findById(req.params.shipmentId);
    }
    if (!shipment) {
      shipment = await Shipment.findOne({ shipmentId: req.params.shipmentId });
    }
    if (!shipment) {
      return res.status(404).json({ message: 'Shipment not found' });
    }

    const managesInternalOrders = ['admin', 'super_admin', 'product_manager'].includes(req.user.role);
    const ownsShipment = shipment.vendorId?.toString() === req.user._id.toString();
    if ((!shipment.vendorId && !managesInternalOrders) || (shipment.vendorId && !ownsShipment && !managesInternalOrders)) {
      return res.status(403).json({ message: 'Not authorized to update this shipment' });
    }

    shipment.status = status;
    if (req.body.trackingNumber) {
      shipment.mainTrackingNumber = String(req.body.trackingNumber).trim();
    }
    shipment.actualDeliveryDate = status === 'Delivered' ? new Date() : shipment.actualDeliveryDate;
    await shipment.save();

    // Synchronize delivery status on Master Order
    if (shipment.orderId) {
      const order = await Order.findById(shipment.orderId);
      if (order) {
        order.deliveryStatusText = status;
        if (status === 'Delivered') {
          const allShipments = await Shipment.find({ orderId: order._id });
          const allDelivered = allShipments.length > 0 && allShipments.every(s => s._id.toString() === shipment._id.toString() ? true : s.status === 'Delivered');
          if (allDelivered) {
            order.isDelivered = true;
            order.deliveredAt = new Date();
          }
        }
        await order.save();
      }
    }

    res.json({ _id: shipment._id, status: shipment.status, actualDeliveryDate: shipment.actualDeliveryDate, trackingNumber: shipment.mainTrackingNumber });
  } catch (error) {
    console.error('Update Shipment Status Error:', error);
    res.status(500).json({ message: 'Server Error updating shipment status' });
  }
};

// @desc    Send custom / advisory notice from Vendor to customer for a shipment / order
// @route   POST /api/orders/vendor/sales/:shipmentId/message
// @access  Private (Vendor / Admin Staff)
const sendVendorOrderMessage = async (req, res) => {
  try {
    const Shipment = require('../models/Shipment');
    const Order = require('../models/Order');
    const mongoose = require('mongoose');

    const { shipmentId } = req.params;
    const { message, type = 'info', shipmentStatus, trackingNumber } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({ message: 'Message content is required' });
    }

    let shipment = null;
    if (mongoose.Types.ObjectId.isValid(shipmentId)) {
      shipment = await Shipment.findById(shipmentId);
    }
    if (!shipment) {
      shipment = await Shipment.findOne({ shipmentId });
    }
    if (!shipment) {
      return res.status(404).json({ message: 'Shipment not found' });
    }

    const managesInternalOrders = ['admin', 'super_admin', 'product_manager'].includes(req.user.role);
    const ownsShipment = shipment.vendorId && shipment.vendorId.toString() === req.user._id.toString();
    if ((!shipment.vendorId && !managesInternalOrders) || (shipment.vendorId && !ownsShipment && !managesInternalOrders)) {
      return res.status(403).json({ message: 'Not authorized to send notice for this shipment' });
    }

    const order = await Order.findById(shipment.orderId).populate('user', 'name email');
    if (!order) {
      return res.status(404).json({ message: 'Master order not found' });
    }

    // Determine vendor display name
    const senderName = req.user.vendorProfile?.storeName || req.user.vendorProfile?.companyName || req.user.name || 'Grand Store Partner';
    const messageObj = {
      message: message.trim(),
      type: ['info', 'warning', 'emergency', 'stock_issue'].includes(type) ? type : 'info',
      sentAt: new Date(),
      sentBy: req.user._id,
      sentByName: senderName,
      isVendor: true,
      shipmentId: shipment.shipmentId || shipment._id
    };

    if (!Array.isArray(order.adminMessages)) {
      order.adminMessages = [];
    }
    order.adminMessages.push(messageObj);
    order.latestAdminMessage = messageObj;

    // Optional status update
    const allowedStatuses = [
      'Order Confirmed',
      'Preparing',
      'Collected',
      'In Transit',
      'Out for Delivery',
      'Delivered',
      'Delayed',
      'Failed',
    ];
    if (shipmentStatus && allowedStatuses.includes(shipmentStatus)) {
      shipment.status = shipmentStatus;
      shipment.actualDeliveryDate = shipmentStatus === 'Delivered' ? new Date() : shipment.actualDeliveryDate;
      order.deliveryStatusText = shipmentStatus;

      if (shipmentStatus === 'Delivered') {
        const allShipments = await Shipment.find({ orderId: order._id });
        const allDelivered = allShipments.length > 0 && allShipments.every(s => s._id.toString() === shipment._id.toString() ? true : s.status === 'Delivered');
        if (allDelivered) {
          order.isDelivered = true;
          order.deliveredAt = new Date();
        }
      }
    }

    if (trackingNumber && typeof trackingNumber === 'string') {
      shipment.mainTrackingNumber = trackingNumber.trim();
    }

    await shipment.save();
    await order.save();

    // 1. In-app + push notification for registered customer
    if (order.user && order.user._id) {
      try {
        const { createInAppNotification } = require('./notificationController');
        await createInAppNotification({
          recipient: order.user._id,
          recipientType: 'customer',
          title: `Order Advisory from ${senderName}: #${order.invoiceNumber || order.orderId}`,
          message: messageObj.message,
          type: 'order',
          link: '/customer/orders',
          metadata: {
            orderId: order._id,
            shipmentId: shipment._id,
            orderReference: order.invoiceNumber || order.orderId,
            type: messageObj.type
          }
        });
      } catch (notifErr) {
        console.error('Failed to create in-app notification for vendor message:', notifErr.message);
      }
    }

    // 2. Email notification to customer
    const customerEmail = order.guestInfo?.email || order.shippingAddress?.email || (order.user && order.user.email);
    const customerName = order.guestInfo?.name || order.shippingAddress?.fullName || (order.user && order.user.name) || 'Valued Customer';

    if (customerEmail) {
      try {
        const { sendEmail } = require('../utils/emailService');
        const { adminOrderMessageEmailTemplate } = require('../utils/emailTemplates');
        await sendEmail({
          to: customerEmail,
          subject: `[Order #${order.invoiceNumber || order.orderId}] Notice from ${senderName}`,
          html: adminOrderMessageEmailTemplate({
            customerName,
            orderReference: order.invoiceNumber || order.orderId || order._id,
            message: messageObj.message,
            type: messageObj.type,
            storeUrl: process.env.FRONTEND_URL || 'https://grandstoreglobal.com'
          })
        });
      } catch (emailErr) {
        console.error('Failed to send vendor order message email:', emailErr.message);
      }
    }

    res.json({
      success: true,
      message: 'Notice sent to customer successfully',
      adminMessage: messageObj,
      shipmentStatus: shipment.status,
      trackingNumber: shipment.mainTrackingNumber,
      orderAdminMessages: order.adminMessages
    });
  } catch (error) {
    console.error('Send Vendor Order Message Error:', error);
    res.status(500).json({ message: 'Server error sending notice to customer' });
  }
};

// @desc    Mark order as paid (from client payment gateway / PayFast callback)
// @route   PUT /api/orders/:id/pay
// @access  Private
const markOrderAsPaid = async (req, res) => {
  try {
    const id = req.params.id;
    const mongoose = require('mongoose');
    let order = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      order = await Order.findById(id);
    }
    if (!order) {
      order = await Order.findOne({ orderId: id });
    }
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Verify staff/admin authorization (strictly restricted to finance and admin staff)
    const isAdmin = req.user && ['admin', 'super_admin', 'product_manager', 'finance_staff', 'accountant'].includes(req.user?.role);
    if (!isAdmin) {
      return res.status(403).json({ message: 'Only authorized administrative finance staff can manually confirm order payment.' });
    }

    if (order.isPaid) {
      return res.json(order);
    }

    if (order.paymentStatus === 'Cancelled' || order.paymentStatus === 'Failed') {
      return res.status(400).json({ message: `Cannot mark a ${order.paymentStatus.toLowerCase()} order as paid` });
    }

    // Process ledger, wallet, referrer rewards, events, and set isPaid=true
    await processOrderPayment(order._id);

    const updated = await Order.findById(order._id);
    res.json(updated);
  } catch (error) {
    console.error('Mark order as paid error:', error);
    res.status(500).json({ message: 'Server error updating order to paid', error: error.message });
  }
};


// @desc    Get all orders for Admin with breakdown by retail and vendor products
// @route   GET /api/orders/admin/all?tab=all|retail|vendor&search=...
// @access  Private (Admin / Super Admin / Product Manager)
const getAdminOrders = async (req, res) => {
  try {
    const { tab = 'all', search = '', limit = 100 } = req.query;
    const Order = require('../models/Order');

    let query = {};
    if (search && search.trim()) {
      const term = search.trim();
      query.$or = [
        { orderId: { $regex: term, $options: 'i' } },
        { invoiceNumber: { $regex: term, $options: 'i' } },
        { 'guestInfo.name': { $regex: term, $options: 'i' } },
        { 'guestInfo.email': { $regex: term, $options: 'i' } },
        { 'shippingAddress.fullName': { $regex: term, $options: 'i' } },
        { 'shippingAddress.email': { $regex: term, $options: 'i' } },
        { 'shippingAddress.city': { $regex: term, $options: 'i' } },
        { 'orderItems.name': { $regex: term, $options: 'i' } }
      ];
    }

    // Strictly exclude cancelled, failed, aborted, and pending/unpaid orders from admin order list
    query.paymentStatus = { $nin: ['Cancelled', 'Failed', 'cancelled', 'failed', 'Pending', 'pending'] };
    query.$or = [
      { isPaid: true },
      { paymentStatus: { $in: ['Paid', 'Allocated', 'Settled', 'Authorised', 'Awaiting_Approval'] } }
    ];

    const rawOrders = await Order.find(query)
      .sort({ createdAt: -1 })
      .limit(Math.min(200, Number(limit) || 100))
      .populate('user', 'name email phoneNumber')
      .lean();

    // Admin Master Order List: Include both retail and partner vendor orders
    await attachSuppliersToOrders(rawOrders);
    const enriched = [];
    for (const ord of rawOrders) {
      const retailItems = (ord.orderItems || []).filter(item => !item.vendorId);
      const vendorItems = (ord.orderItems || []).filter(item => item.vendorId);

      enriched.push({
        ...ord,
        orderItems: ord.orderItems || [], // Keep all items so admin sees full purchase
        retailItemsCount: retailItems.length,
        vendorItemsCount: vendorItems.length,
        hasRetailItems: retailItems.length > 0,
        hasVendorItems: vendorItems.length > 0,
        customerName: ord.guestInfo?.name || ord.shippingAddress?.fullName || ord.user?.name || 'Customer',
        customerEmail: ord.guestInfo?.email || ord.shippingAddress?.email || ord.user?.email || '',
        customerPhone: ord.guestInfo?.phone || ord.shippingAddress?.phone || ord.shippingAddress?.phoneNumber || ord.user?.phoneNumber || '',
        retailTotal: (ord.orderItems || []).reduce((sum, it) => sum + (Number(it.price || 0) * Number(it.quantity || 1)), 0)
      });
    }

    // Filter strictly excluding any cancelled, failed, or pending/unpaid orders
    let filtered = enriched.filter(ord => {
      const pStatus = String(ord.paymentStatus || '').toLowerCase();
      if (['cancelled', 'failed', 'pending'].includes(pStatus)) return false;
      if (!ord.isPaid && ord.paymentStatus !== 'Paid' && ord.paymentStatus !== 'Awaiting_Approval') return false;
      return true;
    });

    if (tab === 'paid') {
      filtered = filtered.filter(ord => ord.isPaid || ord.paymentStatus === 'Paid');
    } else if (tab === 'awaiting_approval') {
      filtered = filtered.filter(ord => ord.paymentStatus === 'Awaiting_Approval');
    } else if (tab === 'unfulfilled') {
      filtered = filtered.filter(ord => !ord.isDelivered);
    } else if (tab === 'delivered') {
      filtered = filtered.filter(ord => ord.isDelivered);
    }

    res.json(filtered);
  } catch (error) {
    console.error('Get Admin Orders Error:', error);
    res.status(500).json({ message: 'Server error retrieving admin orders' });
  }
};

// @desc    Get complete order details for Admin by ID
// @route   GET /api/orders/admin/:id
// @access  Private (Admin / Super Admin / Product Manager)
const getAdminOrderById = async (req, res) => {
  try {
    const Order = require('../models/Order');
    const { id } = req.params;

    let order = null;
    if (id.match(/^[0-9a-fA-F]{24}$/)) {
      order = await Order.findById(id)
        .populate('user', 'name email phoneNumber isAgeVerified bidderApprovalStatus')
        .populate('orderItems.vendorId', 'name email storeName storeAddress storeContact')
        .populate('adminMessages.sentBy', 'name email')
        .lean();
    }
    if (!order) {
      order = await Order.findOne({ $or: [{ orderId: id }, { invoiceNumber: id }] })
        .populate('user', 'name email phoneNumber isAgeVerified bidderApprovalStatus')
        .populate('orderItems.vendorId', 'name email storeName storeAddress storeContact')
        .populate('adminMessages.sentBy', 'name email')
        .lean();
    }

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const Shipment = require('../models/Shipment');
    let shipments = await Shipment.find({
      $or: [
        { orderId: order._id },
        { orderRef: order.orderId },
        { orderRef: order.invoiceNumber }
      ]
    }).lean();

    const supplierWrap = { orderItems: order.orderItems, shipments };
    await attachSuppliersToOrders(supplierWrap);
    const allOrderItems = supplierWrap.orderItems || [];
    const retailItems = allOrderItems.filter(item => !item.vendorId);
    const vendorItems = allOrderItems.filter(item => Boolean(item.vendorId));

    res.json({
      ...order,
      orderItems: allOrderItems,
      retailItems,
      vendorItems,
      shipments: shipments || [],
      retailSubtotal: retailItems.reduce((acc, it) => acc + (Number(it.price || 0) * Number(it.quantity || 1)), 0),
      customerName: order.guestInfo?.name || order.shippingAddress?.fullName || order.user?.name || 'Customer',
      customerEmail: order.guestInfo?.email || order.shippingAddress?.email || order.user?.email || '',
      customerPhone: order.guestInfo?.phone || order.shippingAddress?.phone || order.shippingAddress?.phoneNumber || order.user?.phoneNumber || '',
      customerPhoneCountry: order.guestInfo?.phoneCountry || order.shippingAddress?.phoneCountry || '',
      customerPhoneCountryCode: order.guestInfo?.phoneCountryCode || order.shippingAddress?.phoneCountryCode || ''
    });
  } catch (error) {
    console.error('Get Admin Order By Id Error:', error);
    res.status(500).json({ message: 'Server error retrieving order details' });
  }
};

// @desc    Send custom / emergency message from Admin to customer for an order
// @route   POST /api/orders/:id/admin-message
// @access  Private (Admin / Super Admin / Product Manager)
const sendAdminOrderMessage = async (req, res) => {
  try {
    const Order = require('../models/Order');
    const { id } = req.params;
    const { message, type = 'info' } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({ message: 'Message content is required' });
    }

    let order = null;
    if (id.match(/^[0-9a-fA-F]{24}$/)) {
      order = await Order.findById(id).populate('user', 'name email');
    }
    if (!order) {
      order = await Order.findOne({ $or: [{ orderId: id }, { invoiceNumber: id }] }).populate('user', 'name email');
    }

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const senderName = req.user.name || 'The Grand Store Concierge';
    const messageObj = {
      message: message.trim(),
      type: ['info', 'warning', 'emergency', 'stock_issue'].includes(type) ? type : 'info',
      sentAt: new Date(),
      sentBy: req.user._id,
      sentByName: senderName
    };

    if (!Array.isArray(order.adminMessages)) {
      order.adminMessages = [];
    }
    order.adminMessages.push(messageObj);
    order.latestAdminMessage = messageObj;
    await order.save();

    // 1. If registered user, create in-app + push notification
    if (order.user && order.user._id) {
      try {
        const { createInAppNotification } = require('./notificationController');
        await createInAppNotification({
          recipient: order.user._id,
          recipientType: 'customer',
          title: `Order Advisory: #${order.invoiceNumber || order.orderId}`,
          message: messageObj.message,
          type: 'order',
          link: '/customer/orders',
          metadata: {
            orderId: order._id,
            orderReference: order.invoiceNumber || order.orderId,
            type: messageObj.type
          }
        });
      } catch (notifErr) {
        console.error('Failed to create in-app notification:', notifErr.message);
      }
    }

    // 2. In all cases (guest or registered user), dispatch branded email
    const customerEmail = order.guestInfo?.email || order.shippingAddress?.email || (order.user && order.user.email);
    const customerName = order.guestInfo?.name || order.shippingAddress?.fullName || (order.user && order.user.name) || 'Valued Customer';

    if (customerEmail) {
      try {
        const { sendEmail } = require('../utils/emailService');
        const { adminOrderMessageEmailTemplate } = require('../utils/emailTemplates');
        await sendEmail({
          to: customerEmail,
          subject: `[Order #${order.invoiceNumber || order.orderId}] Notice from The Grand Store Concierge`,
          html: adminOrderMessageEmailTemplate({
            customerName,
            orderReference: order.invoiceNumber || order.orderId || order._id,
            message: messageObj.message,
            type: messageObj.type,
            storeUrl: process.env.FRONTEND_URL || 'https://grandstoreglobal.com'
          })
        });
      } catch (emailErr) {
        console.error('Failed to send admin order message email:', emailErr.message);
      }
    }

    res.json({
      success: true,
      message: 'Notice sent to customer successfully',
      adminMessage: messageObj,
      order
    });
  } catch (error) {
    console.error('Send Admin Order Message Error:', error);
    res.status(500).json({ message: 'Server error sending message to customer' });
  }
};

// @desc    Download / Stream Order Tax Invoice Receipt PDF
// @route   GET /api/orders/:id/receipt-pdf
// @access  Public / Optional Auth
const downloadOrderReceiptPdf = async (req, res) => {
  try {
    const { id } = req.params;
    let order = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      order = await Order.findById(id).populate('user', 'name email phone').catch(() => null);
    }
    if (!order && id) {
      order = await Order.findOne({
        $or: [{ orderId: id }, { invoiceNumber: id }, { transactionId: id }]
      }).populate('user', 'name email phone').catch(() => null);
    }
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const customer = order.user || {
      name: order.guestInfo?.name || order.shippingAddress?.name || 'Valued Customer',
      email: order.guestInfo?.email || order.shippingAddress?.email || 'customer@grandstoreglobal.com',
      phone: order.guestInfo?.phone || order.shippingAddress?.phone || ''
    };

    const { generateOrderReceiptBuffer } = require('../utils/pdfService');
    const pdfBuffer = await generateOrderReceiptBuffer(order, customer);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Tax_Invoice_${order.invoiceNumber || order.orderId || order._id}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Download Order Receipt PDF Error:', err);
    res.status(500).json({ message: 'Failed to generate tax invoice PDF', error: err.message });
  }
};

// @desc    Update & Verify Physical Packaging Inspection for Order
// @route   POST /api/orders/:id/packaging
// @access  Private (Admin / Ops)
const updateOrderPackaging = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      boxType = 'Certified Wine Shipper (1 Bottle)',
      weightKg = 1.55,
      dimensions = { lengthCm: 10, widthCm: 10, heightCm: 33 },
      isFragile = true,
      isSealed = true,
      packedBy = 'Grand Store Dispatch Vault'
    } = req.body;

    let order = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      order = await Order.findById(id);
    }
    if (!order) {
      order = await Order.findOne({
        $or: [{ orderId: id }, { invoiceNumber: id }, { depositReference: id }]
      });
    }
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const orderSuffix = order.orderId ? order.orderId.split('-').pop() : order._id.toString().slice(-6).toUpperCase();
    const barcode = order.packaging?.packageBarcode || `GS-PKG-${orderSuffix}-${Math.floor(1000 + Math.random() * 9000)}`;

    order.packaging = {
      isPacked: true,
      boxType,
      weightKg: Number(weightKg) || 1.55,
      dimensions: {
        lengthCm: Number(dimensions.lengthCm || dimensions.length_cm) || 10,
        widthCm: Number(dimensions.widthCm || dimensions.width_cm) || 10,
        heightCm: Number(dimensions.heightCm || dimensions.height_cm) || 33
      },
      isFragile: Boolean(isFragile),
      isSealed: Boolean(isSealed),
      packageBarcode: barcode,
      packedAt: new Date(),
      packedBy: packedBy || req.user?.name || 'Grand Store Vault Ops'
    };

    if (order.status === 'Processing') {
      order.status = 'Awaiting Dispatch';
    }

    await order.save();

    res.json({
      success: true,
      message: 'Packaging verified and sealed successfully',
      packaging: order.packaging,
      orderStatus: order.status
    });
  } catch (err) {
    console.error('Packaging verification error:', err);
    res.status(500).json({ message: 'Failed to verify packaging', error: err.message });
  }
};

// @desc    Assign Courier / Vault Driver to Order (Gated by Packaging!)
// @route   POST /api/orders/:id/assign-driver
// @access  Private (Admin / Ops)
const assignOrderDriver = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      courierCompany = 'Aramex South Africa',
      serviceType = 'ONP',
      driverName,
      driverPhone,
      vehicleReg,
      pickupWindow = '13:30 - 17:00'
    } = req.body;

    let order = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      order = await Order.findById(id);
    }
    if (!order) {
      order = await Order.findOne({
        $or: [{ orderId: id }, { invoiceNumber: id }, { depositReference: id }]
      });
    }
    if (!order) return res.status(404).json({ message: 'Order not found' });

    // GATING REQUIREMENT: Packaging must be verified before driver can be assigned
    if (!order.packaging?.isPacked) {
      return res.status(400).json({
        message: 'Packaging inspection and verification is required before assigning a driver.'
      });
    }

    const isAramex = courierCompany.toLowerCase().includes('aramex');
    const waybill = isAramex
      ? `31${Date.now().toString().slice(-9)}`
      : `GS-DRV-${Date.now().toString().slice(-6)}`;
    const collectionRef = isAramex
      ? `COL-${Math.floor(100000 + Math.random() * 900000)}`
      : `VAULT-${Math.floor(100000 + Math.random() * 900000)}`;

    order.driver = {
      courierCompany,
      serviceType,
      driverName: driverName || (isAramex ? 'Aramex Express Dispatch Courier' : 'Dedicated Vault Courier'),
      driverPhone: driverPhone || (isAramex ? '+27 11 883 4000' : '+27 82 555 0192'),
      vehicleReg: vehicleReg || (isAramex ? 'Aramex Fleet (Gauteng Hub)' : 'Toyota Hilux Vault Van'),
      waybillNumber: waybill,
      collectionRef,
      pickupWindow,
      assignedAt: new Date(),
      status: 'assigned',
      handoverConfirmedAt: null
    };

    order.status = 'Awaiting Dispatch';
    await order.save();

    // Link/update Shipment record
    try {
      const Shipment = require('../models/Shipment');
      let shipment = null;
      if (Array.isArray(order.shipments) && order.shipments.length > 0) {
        shipment = await Shipment.findById(order.shipments[0]);
      }
      if (!shipment) {
        shipment = await Shipment.findOne({ orderId: order._id });
      }
      if (shipment) {
        shipment.aramexWaybillNumber = waybill;
        shipment.aramexServiceType = serviceType;
        shipment.aramexCollectionRef = collectionRef;
        shipment.deliveryMethod = isAramex ? 'aramex_delivery' : 'home_delivery';
        shipment.status = 'Preparing';
        await shipment.save();
      } else {
        const newShipment = await Shipment.create({
          shipmentId: `GS-SHP-${Date.now().toString().slice(-6)}`,
          orderId: order._id,
          orderRef: order.orderId || order.invoiceNumber || String(order._id),
          deliveryMethod: isAramex ? 'aramex_delivery' : 'home_delivery',
          courierName: courierCompany,
          aramexWaybillNumber: waybill,
          aramexServiceType: serviceType,
          aramexCollectionRef: collectionRef,
          customerShippingCharge: order.shippingCost || 0,
          status: 'Preparing',
          packageDetails: {
            weight: order.packaging.weightKg,
            length: order.packaging.dimensions.lengthCm,
            width: order.packaging.dimensions.widthCm,
            height: order.packaging.dimensions.heightCm
          },
          deliveryAddress: {
            address: order.shippingAddress?.address || '',
            city: order.shippingAddress?.city || '',
            postalCode: order.shippingAddress?.postalCode || '',
            country: order.shippingAddress?.country || 'South Africa'
          }
        });
        order.shipments = [newShipment._id];
        await order.save();
      }
    } catch (shipErr) {
      console.warn('Shipment sync warning in assignOrderDriver:', shipErr.message);
    }

    res.json({
      success: true,
      message: `Driver assigned successfully. Collection booked under ${collectionRef}.`,
      driver: order.driver,
      orderStatus: order.status
    });
  } catch (err) {
    console.error('Driver assignment error:', err);
    res.status(500).json({ message: 'Failed to assign driver', error: err.message });
  }
};

// @desc    Confirm Driver Parcel Handover via QR Code Scan
// @route   POST /api/orders/:id/confirm-handover
// @access  Public / Optional Auth (Scanned by Driver or Vault Staff)
const confirmOrderDriverHandover = async (req, res) => {
  try {
    const { id } = req.params;
    let order = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      order = await Order.findById(id);
    }
    if (!order) {
      order = await Order.findOne({
        $or: [{ orderId: id }, { invoiceNumber: id }, { depositReference: id }]
      });
    }
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (!order.driver) {
      order.driver = {};
    }
    order.driver.status = 'in_transit';
    order.driver.handoverConfirmedAt = new Date();
    order.status = 'In Transit';
    await order.save();

    try {
      const Shipment = require('../models/Shipment');
      await Shipment.updateMany(
        { orderId: order._id },
        { $set: { status: 'In Transit' } }
      );
    } catch (e) {}

    res.json({
      success: true,
      message: 'Driver parcel handover confirmed successfully. Order is now In Transit.',
      status: order.status,
      driver: order.driver
    });
  } catch (err) {
    console.error('Confirm handover error:', err);
    res.status(500).json({ message: 'Failed to confirm handover', error: err.message });
  }
};

module.exports = {
  addOrderItems,
  getOrderById,
  getVendorOrders,
  updateShipmentStatus,
  getMyOrders,
  markOrderAsPaid,
  processOrderPayment, // Exported for ITN webhook
  cancelOrderPayment,  // Exported for ITN webhook & cancellation flow
  cancelOrderPaymentHandler, // Exported for route POST /api/orders/:id/cancel-payment
  getAdminOrders,
  getAdminOrderById,
  sendAdminOrderMessage,
  sendVendorOrderMessage,
  getVendorOrderById,
  downloadOrderReceiptPdf,
  updateOrderPackaging,
  assignOrderDriver,
  confirmOrderDriverHandover
};
