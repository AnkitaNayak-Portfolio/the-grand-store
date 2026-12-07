const mongoose = require("mongoose");
const User = require("../models/User");
const Vendor = require("../models/Vendor");
const Product = require("../models/Product");
const Order = require("../models/Order");
const AuctionLot = require("../models/AuctionLot");
const Booking = require("../models/Booking");
const Transaction = require("../models/Transaction");
const Wallet = require("../models/Wallet");
const { createInAppNotification } = require("./notificationController");
const bcrypt = require("bcryptjs");
const { sendEmail, sendVendorEmail } = require("../utils/emailService");
const {
  generateEmailTemplate,
  vendorApprovalTemplate,
  genericNotificationTemplate,
  cleanStandardEmailTemplate,
} = require("../utils/emailTemplates");
const { getVendorPlatformConfig, resolveExpectedRegistrationFee, escapeHtml } = require("../utils/vendorPlatformConfig");

const STAFF_ROLES = ["accountant", "product_manager", "admin"];

const findOrderByIdOrReference = async (orderId) => {
  if (!orderId) return null;
  if (mongoose.Types.ObjectId.isValid(orderId)) {
    const byId = await Order.findById(orderId);
    if (byId) return byId;
  }
  return await Order.findOne({
    $or: [
      { orderId: orderId },
      { invoiceNumber: orderId },
      { transactionId: orderId },
    ],
  });
};

// @desc    Get dashboard stats
// @route   GET /api/admin/dashboard
// @access  Private/Admin
const getDashboardStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments({ role: { $nin: ["admin", "super_admin", ...STAFF_ROLES] } });
    const totalVendors = await Vendor.countDocuments({ status: "approved" });
    const pendingVendors = await Vendor.countDocuments({
      status: "pending_approval",
    });

    // Revenue calculations: strictly completed and non-cancelled orders
    const orders = await Order.find({ isPaid: true, paymentStatus: { $nin: ['Cancelled', 'Failed'] } });
    const totalOrderRevenue = orders.reduce(
      (sum, order) => sum + (order.totalPrice || 0),
      0,
    );
    const totalOrderCommission = orders.reduce(
      (sum, order) => sum + (order.commissionAmount || 0),
      0,
    );

    const bookings = await Booking.find({ paymentStatus: { $in: ["Paid", "Completed"] } });
    const totalBookingRevenue = bookings.reduce(
      (sum, b) => sum + (b.totalPrice || 0),
      0,
    );
    const totalBookingCommission = bookings.reduce(
      (sum, b) => sum + (b.commissionAmount || 0),
      0,
    );

    const auctions = await AuctionLot.find({
      status: "sold",
      paymentStatus: "Paid",
    });
    const totalAuctionRevenue = auctions.reduce(
      (sum, a) => sum + (a.totalPaidByBuyer || 0),
      0,
    );
    const totalAuctionCommission = auctions.reduce(
      (sum, a) => sum + (a.commissionAmount || 0),
      0,
    );

    const totalRevenue =
      totalOrderRevenue + totalBookingRevenue + totalAuctionRevenue;
    const totalCommission =
      totalOrderCommission + totalBookingCommission + totalAuctionCommission;

    res.json({
      totalUsers,
      totalVendors,
      pendingVendors,
      totalRevenue,
      totalCommission,
      breakdown: {
        shop: { revenue: totalOrderRevenue, commission: totalOrderCommission },
        events: {
          revenue: totalBookingRevenue,
          commission: totalBookingCommission,
        },
        auctions: {
          revenue: totalAuctionRevenue,
          commission: totalAuctionCommission,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Get all users
// @route   GET /api/admin/users
// @access  Private/Admin
const getAllUsers = async (req, res) => {
  try {
    const users = await User.find({ role: { $nin: ["admin", "super_admin", ...STAFF_ROLES] } })
      .select("-password")
      .sort({ createdAt: -1 });
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Delete a user account
// @route   DELETE /api/admin/users/:id
// @access  Private/Admin
const deleteUser = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Protect administrative staff accounts from accidental deletion
    if (["admin", "super_admin", ...STAFF_ROLES].includes(user.role)) {
      return res.status(403).json({ message: "Cannot delete an administrative account through this endpoint" });
    }

    await User.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: `User ${user.name} (${user.email}) deleted successfully` });
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Get seeded admin staff accounts
// @route   GET /api/admin/staff
// @access  Private/Super Admin
const getStaffAccounts = async (req, res) => {
  try {
    const users = await User.find({ role: { $in: STAFF_ROLES } })
      .select("name email role staffKey mustChangePassword updatedAt")
      .sort({ role: 1 });
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Update a seeded staff member's login credentials
// @route   PUT /api/admin/staff/:id
// @access  Private/Super Admin
const updateStaffCredentials = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Staff account not found" });
    }
    const staff = await User.findById(req.params.id);
    if (!staff || !STAFF_ROLES.includes(staff.role)) {
      return res.status(404).json({ message: "Staff account not found" });
    }

    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !email) {
      return res.status(400).json({ message: "Name and email are required" });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address" });
    }
    if (password && password.length < 10) {
      return res.status(400).json({ message: "New passwords must be at least 10 characters" });
    }

    const duplicate = await User.findOne({ email, _id: { $ne: staff._id } });
    if (duplicate) {
      return res.status(409).json({ message: "That email address is already in use" });
    }

    staff.name = name;
    staff.email = email;
    if (password) {
      staff.password = await bcrypt.hash(password, 12);
      staff.mustChangePassword = false;
    }

    await staff.save();
    res.json({
      _id: staff._id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      staffKey: staff.staffKey,
      mustChangePassword: staff.mustChangePassword,
      updatedAt: staff.updatedAt,
    });
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Create a new staff account
// @route   POST /api/admin/staff
// @access  Private/Super Admin
const createStaffAccount = async (req, res) => {
  try {
    const { name, email, role, password } = req.body;
    
    if (!name || !email || !password || !role) {
      return res.status(400).json({ message: "Name, email, role, and password are required" });
    }
    if (!STAFF_ROLES.includes(role)) {
      return res.status(400).json({ message: "Invalid staff role" });
    }
    if (password.length < 10) {
      return res.status(400).json({ message: "Passwords must be at least 10 characters" });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(409).json({ message: "That email address is already in use" });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const staffKey = role + '_' + Date.now();

    const newStaff = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role,
      staffKey,
      mustChangePassword: true
    });

    res.status(201).json({
      _id: newStaff._id,
      name: newStaff.name,
      email: newStaff.email,
      role: newStaff.role,
      staffKey: newStaff.staffKey,
      mustChangePassword: newStaff.mustChangePassword,
      createdAt: newStaff.createdAt,
    });
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Get all vendors
// @route   GET /api/admin/vendors
// @access  Private/Admin
const getAllVendors = async (req, res) => {
  try {
    const vendors = await Vendor.find({})
      .populate("userId", "name email")
      .sort({ createdAt: -1 });
    res.json(vendors);
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Get one vendor application
// @route   GET /api/admin/vendors/:id
// @access  Private/Admin
const getVendorById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const vendor = await Vendor.findById(req.params.id)
      .populate("userId", "name email role isEmailVerified createdAt")
      .lean();

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Attach wallet and payouts if available
    const [wallet, payouts] = await Promise.all([
      Wallet.findOne({ vendorId: vendor.userId?._id }).lean(),
      Transaction.find({ vendor: vendor.userId?._id, type: 'payout' }).sort({ createdAt: -1 }).lean()
    ]);

    vendor.wallet = wallet || null;
    vendor.payouts = payouts || [];

    return res.json(vendor);
  } catch (error) {
    if (error.name === "CastError") {
      return res.status(404).json({ message: "Vendor not found" });
    }
    return res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Update vendor status (Approve / Reject)
// @route   PUT /api/admin/vendors/:id/status
// @access  Private/Admin
const updateVendorStatus = async (req, res) => {
  try {
    const { status, reason, registrationFee } = req.body;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Vendor not found" });
    }
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    if (!["approved", "pending_approval", "rejected", "suspended"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    vendor.status = status;
    if (registrationFee !== undefined && registrationFee !== "") {
      vendor.registrationFee = Number(registrationFee);
    } else if (status === "approved" && (!vendor.registrationFee || Number(vendor.registrationFee) <= 0)) {
      const platformConfig = await getVendorPlatformConfig();
      vendor.registrationFee = platformConfig.vendorRegistrationFee;
    }
    await vendor.save();

    // Update user role based on status
    const user = await User.findById(vendor.userId);
    if (user) {
      if (status === "approved") {
        user.role = vendor.paymentStatus === "paid" ? "vendor_active" : "vendor_approved_unpaid";
      } else if (status === "rejected") {
        user.role = "vendor_rejected";
      } else if (status === "suspended") {
        user.role = "customer";
      }
      await user.save();
    }

    // Send email and in-app notification
    try {
      if (user) {
        if (status === "approved") {
          await Promise.all([
            sendVendorEmail({
              to: user.email,
              subject: 'Your Vendor Account is Approved',
              html: vendorApprovalTemplate(user.name, vendor.registrationFee)
            }),
            createInAppNotification({
              recipient: user._id,
              recipientType: 'vendor',
              title: 'Vendor Application Approved',
              message: vendor.paymentStatus === 'paid'
                ? 'Your vendor application is approved and your storefront is active.'
                : `Congratulations! Your vendor application has been approved. Complete the R ${Number(vendor.registrationFee || 0).toFixed(2)} onboarding fee to activate your storefront.`,
              type: 'system',
              link: vendor.paymentStatus === 'paid' ? '/vendor/dashboard' : '/vendor/payment',
              metadata: { vendorId: vendor._id }
            }),
          ]);
        } else if (status === "rejected") {
          await Promise.all([
            sendVendorEmail({
              to: user.email,
              subject: 'Update on your Vendor Application',
              html: genericNotificationTemplate(
                'Application Update',
                `Dear ${user.name}, your application to become a vendor has been reviewed. Unfortunately, we are unable to approve your application at this time. Reason: ${reason || 'Not specified'}.`
              )
            }),
            createInAppNotification({
              recipient: user._id,
              recipientType: 'vendor',
              title: 'Vendor Application Update',
              message: `Your vendor application was not approved at this time. Reason: ${reason || 'Not specified'}.`,
              type: 'system',
              link: '/profile',
              metadata: { vendorId: vendor._id }
            }),
          ]);
        }
      }
    } catch (err) {
      console.error('Failed to send vendor status email:', err);
    }

    res.json({ message: `Vendor marked as ${status}`, vendor });
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Get pending bank transfers
// @route   GET /api/admin/bank-transfers
// @access  Private/Admin
const getPendingBankTransfers = async (req, res) => {
  try {
    const [orders, eventBookings] = await Promise.all([
      Order.find({
        paymentMethod: "Bank Transfer",
        paymentStatus: { $in: ["Awaiting_Approval", "Approved", "Rejected"], $nin: ["Cancelled", "Failed", "cancelled", "failed"] },
      })
        .populate("user", "name email")
        .sort({ updatedAt: -1 })
        .lean(),
      Booking.find({
        paymentMethod: "Bank Transfer",
        bankTransferStatus: { $in: ["Awaiting_Approval", "Approved", "Rejected"], $nin: ["Cancelled", "Failed", "cancelled", "failed"] },
        paymentStatus: { $nin: ["Cancelled", "Failed", "cancelled", "failed"] },
      })
        .populate("user", "name email")
        .populate("event", "title")
        .sort({ bookingDate: -1 })
        .lean(),
    ]);

    const shopRecords = orders.map((order) => {
      const isAuction = order.orderItems?.some((item) =>
        item.name?.toLowerCase().includes("auction lot") || item.category === "Auction"
      );
      return {
        ...order,
        recordType: isAuction ? "auction" : "shop",
        recordLabel: isAuction ? "Auction lot" : "Shop order",
        reviewStatus: order.paymentStatus,
      };
    });
    const eventRecords = eventBookings.map((booking) => ({
      ...booking,
      recordType: "event",
      recordLabel: "Event ticket",
      orderId: booking.gsReference || booking.ticketId,
      createdAt: booking.bookingDate,
      reviewStatus: booking.bankTransferStatus,
    }));

    res.json([...shopRecords, ...eventRecords].sort((a, b) => (
      new Date(b.updatedAt || b.proofSubmittedAt || b.createdAt) -
      new Date(a.updatedAt || a.proofSubmittedAt || a.createdAt)
    )));
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Send payment reminder to unpaid vendor
// @route   POST /api/admin/vendors/:id/remind-payment
// @access  Private/Super Admin
const remindVendorPayment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const vendor = await Vendor.findById(req.params.id).populate('userId', 'email name');
    
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    if (vendor.paymentStatus === 'paid') {
      return res.status(400).json({ message: "Vendor has already paid" });
    }

    vendor.paymentReminderSent = true;
    await vendor.save();

    // Send reminder email
    const fee = vendor.registrationFee || 2500;
    
    try {
      if (vendor.userId && vendor.userId.email) {
        await sendEmail({
          to: vendor.userId.email,
          subject: 'Action Required: Pay Registration Fee to Activate Store',
          html: generateEmailTemplate('Action Required: Store Activation Pending', `
            <h3>Action Required: Store Activation Pending</h3>
            <p>Hi ${vendor.userId.name || 'Vendor'},</p>
            <p>Your application to become a vendor on The Grand Store was approved!</p>
            <p>To activate your store and start listing products, you need to pay the registration fee of R${fee}.</p>
            <p>Please log in to your dashboard and complete the payment to activate your account.</p>
          `)
        });
      }
    } catch (emailErr) {
      console.error('Failed to send reminder email to vendor:', emailErr);
    }

    res.json({ message: "Payment reminder sent successfully", vendor });
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

// @desc    Update vendor payment status
// @route   PUT /api/admin/vendors/:id/payment-status
// @access  Private/Super Admin
const updateVendorPaymentStatus = async (req, res) => {
  try {
    const { paymentStatus } = req.body;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: 'Vendor not found' });
    }
    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) return res.status(404).json({ message: 'Vendor not found' });
    vendor.paymentStatus = paymentStatus;
    let activatedUser = null;
    let regFee = 0;
    if (paymentStatus === 'paid') {
      const platformConfig = await getVendorPlatformConfig();
      regFee = resolveExpectedRegistrationFee(vendor, platformConfig);
      if (!vendor.registrationFee || vendor.registrationFee <= 0) {
        vendor.registrationFee = regFee;
      }
      if (!vendor.paidAt) {
        vendor.paidAt = new Date();
      }
      if (!vendor.maintenanceFee) {
        vendor.maintenanceFee = {};
      }
      if (!vendor.maintenanceFee.amount) {
        vendor.maintenanceFee.amount = platformConfig.vendorMonthlyMaintenanceFee;
      }
      vendor.maintenanceFee.status = 'paid';
      if (!vendor.maintenanceFee.lastPaidAt) {
        vendor.maintenanceFee.lastPaidAt = new Date();
      }
      if (!vendor.maintenanceFee.nextDueAt) {
        vendor.maintenanceFee.nextDueAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      }
      if (!Array.isArray(vendor.maintenanceFee.paymentHistory)) {
        vendor.maintenanceFee.paymentHistory = [];
      }
      const regRef = `REG-EFT-${vendor._id}`;
      const gsRef = `GS-${new Date().getFullYear().toString().slice(-2)}-VND-REG-${vendor._id}-${Date.now().toString().slice(-6)}`;
      vendor.maintenanceFee.paymentHistory.unshift({
        amount: regFee,
        paidAt: new Date(),
        paymentMethod: 'Bank Transfer / EFT (Verified)',
        reference: regRef,
        gsReference: gsRef,
        status: 'cleared'
      });

      try {
        const Transaction = require('../models/Transaction');
        await Transaction.create({
          gsReference: gsRef,
          type: 'payment',
          module: 'vendor',
          amount: regFee,
          netAmount: regFee,
          currency: 'ZAR',
          customer: vendor.userId,
          vendor: vendor.userId,
          gateway: 'Bank Transfer / EFT',
          gatewayTransactionId: regRef,
          status: 'cleared',
          description: `Vendor Registration Fee (EFT Verified) - ${vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor'}`
        });
      } catch (txnErr) {
        console.error('Failed to create Transaction for EFT verified vendor:', txnErr);
      }

      activatedUser = await User.findById(vendor.userId);
      if (activatedUser) {
        activatedUser.role = 'vendor_active';
        await activatedUser.save();
      }
    }
    await vendor.save();

    if (paymentStatus === 'paid') {
      const businessName = vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || activatedUser?.name || 'Vendor Partner';
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      try {
        await Promise.all([
          createInAppNotification({
            recipient: vendor.userId,
            recipientType: 'vendor',
            title: 'Vendor Account Activated',
            message: `Your EFT registration payment of R ${regFee.toFixed(2)} has been verified. Your storefront and vendor portal are now active!`,
            type: 'maintenance_fee',
            link: '/vendor/dashboard',
            metadata: { vendorId: vendor._id }
          }),
          createInAppNotification({
            recipient: null,
            recipientType: 'admin',
            title: 'Vendor EFT Payment Verified',
            message: `${businessName}'s registration EFT (R ${regFee.toFixed(2)}) has been marked paid and activated.`,
            type: 'maintenance_fee',
            link: `/admin/vendors/${vendor._id}`,
            metadata: { vendorId: vendor._id }
          }),
              activatedUser?.email
                ? sendVendorEmail({
                    to: activatedUser.email,
                    subject: 'Your Vendor Storefront Is Now Active — The Grand Store',
                    html: cleanStandardEmailTemplate(
                      'Vendor Account Activated',
                      `<h2 style="margin-top:0;color:#111;">Your Storefront Is Now Live</h2>
                      <p>Dear ${escapeHtml(activatedUser.name || businessName)},</p>
                      <p>We have verified your EFT registration payment of <strong>R ${escapeHtml(regFee.toFixed(2))}</strong> for <strong>${escapeHtml(businessName)}</strong>.</p>
                      <p>Your vendor portal is now unlocked and you can start listing your products and managing your estate showcase.</p>
                      <p><a href="${escapeHtml(frontendUrl)}/vendor/dashboard" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:4px;">Open Vendor Dashboard</a></p>`
                    )
                  })
                : Promise.resolve()
        ]);
      } catch (notifErr) {
        console.error('Failed to send EFT activation alerts:', notifErr);
      }
    }

    res.json({ message: 'Payment status updated', vendor });
  } catch (error) {
    res.status(500).json({ message: 'Server Error', error: error.message });
  }
};

// @desc    Update vendor maintenance fee schedule / next due date
// @route   PUT /api/admin/vendors/:id/maintenance-fee
// @access  Private/Super Admin
const updateVendorMaintenanceFee = async (req, res) => {
  try {
    const { nextDueAt, status, amount } = req.body;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: 'Vendor not found' });
    }
    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) return res.status(404).json({ message: 'Vendor not found' });

    if (!vendor.maintenanceFee) {
      vendor.maintenanceFee = {};
    }

    if (nextDueAt) {
      const parsedDate = new Date(nextDueAt);
      if (!isNaN(parsedDate.getTime())) {
        vendor.maintenanceFee.nextDueAt = parsedDate;
      }
    }
    if (status && ['paid', 'due', 'overdue', 'grace_period'].includes(status)) {
      vendor.maintenanceFee.status = status;
      if (status === 'paid' && !vendor.maintenanceFee.lastPaidAt) {
        vendor.maintenanceFee.lastPaidAt = new Date();
      }
    }
    if (amount !== undefined && !isNaN(Number(amount))) {
      vendor.maintenanceFee.amount = Number(amount);
    }

    await vendor.save();
    return res.json({ message: 'Maintenance fee schedule updated successfully', vendor });
  } catch (error) {
    return res.status(500).json({ message: 'Server Error', error: error.message });
  }
};

// @desc    Get all guest orders with uploaded 18+ verification documents
// @route   GET /api/admin/guest-verifications
// @access  Private (Admin / Staff)
const getGuestVerifications = async (req, res) => {
  try {
    const { status } = req.query;
    const query = {
      isGuest: true,
      'guestKyc.documentUrl': { $exists: true, $ne: '' },
      paymentStatus: { $nin: ['Cancelled', 'Failed', 'cancelled', 'failed'] }
    };

    if (status && status !== 'all') {
      query['guestKyc.status'] = status;
    }

    const orders = await Order.find(query)
      .sort({ createdAt: -1 })
      .select('orderId invoiceNumber transactionId guestInfo guestKyc shippingAddress totalPrice paymentMethod paymentStatus isPaid createdAt shipments')
      .lean();

    res.json({
      count: orders.length,
      verifications: orders
    });
  } catch (error) {
    res.status(500).json({ message: 'Server Error fetching guest verifications', error: error.message });
  }
};

// @desc    Verify and approve guest 18+ KYC document
// @route   PUT /api/admin/orders/:orderId/guest-kyc/verify
// @access  Private (Admin / Staff)
const verifyGuestKyc = async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await findOrderByIdOrReference(orderId);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (!order.guestKyc) {
      order.guestKyc = {};
    }

    order.guestKyc.status = 'verified';
    order.guestKyc.verifiedAt = new Date();
    order.guestKyc.reviewedBy = req.user ? req.user._id : null;
    order.guestKyc.rejectionReason = '';

    if (!order.ageVerification) {
      order.ageVerification = {};
    }
    order.ageVerification.isVerified = true;
    order.ageVerification.verifiedVia = 'guest_document';
    order.ageVerification.confirmedAt = new Date();

    await order.save();

    // Send confirmation email to guest
    const recipientEmail = order.guestInfo?.email || order.shippingAddress?.email;
    if (recipientEmail) {
      try {
        await sendEmail({
          to: recipientEmail,
          subject: `18+ Verification Approved - Order #${order.orderId || order.invoiceNumber}`,
          html: generateEmailTemplate('18+ Legal Age Verification Approved', `
            <h3>18+ Legal Age Verification Approved</h3>
            <p>Dear ${order.guestInfo?.name || 'Customer'},</p>
            <p>Your identification document for Order <strong>#${order.orderId || order.invoiceNumber}</strong> has been successfully verified and approved by Grand Store Administration.</p>
            <p>Your order will now proceed to dispatch. You will receive courier waybill tracking updates via email and SMS.</p>
          `)
        });
      } catch (emailErr) {
        console.warn('Failed to send guest verification approval email:', emailErr.message);
      }
    }

    res.json({ message: 'Guest 18+ verification approved successfully', order });
  } catch (error) {
    res.status(500).json({ message: 'Server Error verifying guest document', error: error.message });
  }
};

// @desc    Reject guest 18+ KYC document with reason
// @route   PUT /api/admin/orders/:orderId/guest-kyc/reject
// @access  Private (Admin / Staff)
const rejectGuestKyc = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { reason } = req.body;
    const order = await findOrderByIdOrReference(orderId);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (!order.guestKyc) {
      order.guestKyc = {};
    }

    order.guestKyc.status = 'rejected';
    order.guestKyc.rejectionReason = reason || 'Identification document was unreadable or could not be verified.';
    order.guestKyc.reviewedBy = req.user ? req.user._id : null;

    if (!order.ageVerification) {
      order.ageVerification = {};
    }
    order.ageVerification.isVerified = false;

    await order.save();

    // Send notification email to guest
    const recipientEmail = order.guestInfo?.email || order.shippingAddress?.email;
    if (recipientEmail) {
      try {
        await sendEmail({
          to: recipientEmail,
          subject: `Action Required: 18+ Document Verification for Order #${order.orderId || order.invoiceNumber}`,
          html: generateEmailTemplate('Action Required: 18+ ID Document Verification', `
            <h3>Action Required: 18+ ID Document Verification</h3>
            <p>Dear ${order.guestInfo?.name || 'Customer'},</p>
            <p>Your identification document submitted for Order <strong>#${order.orderId || order.invoiceNumber}</strong> could not be verified.</p>
            <p><strong>Reason:</strong> ${order.guestKyc.rejectionReason}</p>
            <p>Please contact support at info@grandstoreglobal.com with a clear photo or scan of your official ID or passport so your parcel can be cleared for dispatch.</p>
          `)
        });
      } catch (emailErr) {
        console.warn('Failed to send guest verification rejection email:', emailErr.message);
      }
    }

    res.json({ message: 'Guest 18+ verification rejected', order });
  } catch (error) {
    res.status(500).json({ message: 'Server Error rejecting guest document', error: error.message });
  }
};

// @desc    Get all vendor payouts & redemptions with date and status filters
// @route   GET /api/admin/payouts
// @access  Private/Finance or Admin
const getVendorPayouts = async (req, res) => {
  try {
    const { status, startDate, endDate } = req.query;
    const query = { type: 'payout', module: 'vendor' };

    if (status && status !== 'all') {
      if (status === 'cleared' || status === 'paid') {
        query.status = { $in: ['cleared', 'paid'] };
      } else {
        query.status = status;
      }
    }

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        query.createdAt.$gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    const payouts = await Transaction.find(query)
      .sort({ createdAt: -1 })
      .populate('vendor', 'name email');

    // Enrich with vendor trading name and status
    const vendorIds = payouts.map(p => p.vendor?._id).filter(Boolean);
    const vendors = await Vendor.find({ userId: { $in: vendorIds } }).select('userId businessInfo status bankingInfo').lean();
    const vendorMap = new Map();
    vendors.forEach(v => vendorMap.set(String(v.userId), v));

    const enriched = payouts.map(p => {
      const v = vendorMap.get(String(p.vendor?._id));
      return {
        ...p.toObject(),
        businessInfo: v?.businessInfo || null,
        vendorStatus: v?.status || null,
        vendorCurrentBanking: v?.bankingInfo || null
      };
    });

    res.json(enriched);
  } catch (error) {
    console.error('Get Vendor Payouts Error:', error);
    res.status(500).json({ message: 'Server Error retrieving vendor payouts', error: error.message });
  }
};

// @desc    Update Vendor Payout Status (Paid/Cleared, Pending, Delayed, Declined) & Custom Message
// @route   PUT /api/admin/payouts/:id/status
// @access  Private/Finance or Admin
const updateVendorPayoutStatus = async (req, res) => {
  try {
    const { status, adminReference, adminNotes, rejectionReason, customMessage } = req.body;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: 'Payout transaction not found' });
    }

    const transaction = await Transaction.findOne({ _id: req.params.id, type: 'payout' });
    if (!transaction) {
      return res.status(404).json({ message: 'Payout transaction not found' });
    }

    const normalizedStatus = (status === 'paid' || status === 'cleared')
      ? 'cleared'
      : (status === 'delayed' || status === 'delaying')
      ? 'delayed'
      : (status === 'pending')
      ? 'pending'
      : (status === 'failed' || status === 'declined')
      ? 'failed'
      : null;

    if (!normalizedStatus) {
      return res.status(400).json({
        message: 'Invalid status. Status must be "paid", "cleared", "delayed", "pending", or "failed".'
      });
    }

    const prevStatus = transaction.status;
    const wallet = await Wallet.findOne({ vendorId: transaction.vendor });

    transaction.payoutDetails = transaction.payoutDetails || {};

    if (adminNotes !== undefined) {
      transaction.payoutDetails.adminNotes = String(adminNotes).trim();
    }
    if (customMessage !== undefined) {
      transaction.payoutDetails.customMessage = String(customMessage).trim();
    }

    if (normalizedStatus === 'cleared') {
      transaction.status = 'cleared';
      transaction.payoutDetails.clearedAt = new Date();
      transaction.payoutDetails.processedAt = new Date();
      if (adminReference) {
        transaction.payoutDetails.adminReference = String(adminReference).trim();
      } else if (!transaction.payoutDetails.adminReference) {
        transaction.payoutDetails.adminReference = `EFT-${Date.now().toString().slice(-6)}`;
      }

      if (wallet && prevStatus !== 'cleared') {
        if (prevStatus === 'failed') {
          wallet.availableBalance = Math.max(0, Number(((wallet.availableBalance || 0) - transaction.amount).toFixed(2)));
        } else {
          wallet.pendingWithdrawalAmount = Math.max(0, Number(((wallet.pendingWithdrawalAmount || 0) - transaction.amount).toFixed(2)));
        }
        wallet.totalWithdrawn = Number(((wallet.totalWithdrawn || 0) + transaction.amount).toFixed(2));
        await wallet.save();
      }

      try {
        await createInAppNotification({
          recipient: transaction.vendor,
          recipientType: 'vendor',
          title: 'Payout Disbursed (Paid)',
          message: `Your payout of R ${transaction.amount.toFixed(2)} (${transaction.gsReference}) has been marked as Paid via EFT. Ref: ${transaction.payoutDetails.adminReference}.${transaction.payoutDetails.customMessage ? ' Note: ' + transaction.payoutDetails.customMessage : ''}`,
          type: 'payout_cleared',
          link: '/vendor/wallet'
        });
      } catch (notifErr) {
        console.warn('Notification to vendor failed:', notifErr.message);
      }
    } else if (normalizedStatus === 'delayed') {
      transaction.status = 'delayed';
      transaction.payoutDetails.processedAt = new Date();

      if (wallet) {
        if (prevStatus === 'cleared') {
          wallet.totalWithdrawn = Math.max(0, Number(((wallet.totalWithdrawn || 0) - transaction.amount).toFixed(2)));
          wallet.pendingWithdrawalAmount = Number(((wallet.pendingWithdrawalAmount || 0) + transaction.amount).toFixed(2));
          await wallet.save();
        } else if (prevStatus === 'failed') {
          wallet.availableBalance = Math.max(0, Number(((wallet.availableBalance || 0) - transaction.amount).toFixed(2)));
          wallet.pendingWithdrawalAmount = Number(((wallet.pendingWithdrawalAmount || 0) + transaction.amount).toFixed(2));
          await wallet.save();
        }
      }

      try {
        await createInAppNotification({
          recipient: transaction.vendor,
          recipientType: 'vendor',
          title: 'Payout Status: Delayed',
          message: `Your payout request of R ${transaction.amount.toFixed(2)} (${transaction.gsReference}) is currently Delayed. ${transaction.payoutDetails.customMessage ? 'Message from Admin: "' + transaction.payoutDetails.customMessage + '"' : 'The finance team will disburse funds shortly.'}`,
          type: 'payout_delayed',
          link: '/vendor/wallet'
        });
      } catch (notifErr) {
        console.warn('Notification to vendor failed:', notifErr.message);
      }
    } else if (normalizedStatus === 'pending') {
      transaction.status = 'pending';

      if (wallet) {
        if (prevStatus === 'cleared') {
          wallet.totalWithdrawn = Math.max(0, Number(((wallet.totalWithdrawn || 0) - transaction.amount).toFixed(2)));
          wallet.pendingWithdrawalAmount = Number(((wallet.pendingWithdrawalAmount || 0) + transaction.amount).toFixed(2));
          await wallet.save();
        } else if (prevStatus === 'failed') {
          wallet.availableBalance = Math.max(0, Number(((wallet.availableBalance || 0) - transaction.amount).toFixed(2)));
          wallet.pendingWithdrawalAmount = Number(((wallet.pendingWithdrawalAmount || 0) + transaction.amount).toFixed(2));
          await wallet.save();
        }
      }

      try {
        await createInAppNotification({
          recipient: transaction.vendor,
          recipientType: 'vendor',
          title: 'Payout Status: Pending Review',
          message: `Your payout request of R ${transaction.amount.toFixed(2)} (${transaction.gsReference}) status is Pending Review.${transaction.payoutDetails.customMessage ? ' Note: ' + transaction.payoutDetails.customMessage : ''}`,
          type: 'payout_pending',
          link: '/vendor/wallet'
        });
      } catch (notifErr) {
        console.warn('Notification to vendor failed:', notifErr.message);
      }
    } else if (normalizedStatus === 'failed') {
      transaction.status = 'failed';
      transaction.payoutDetails.processedAt = new Date();
      transaction.payoutDetails.rejectionReason = rejectionReason || customMessage || 'Payout request declined by admin.';

      if (wallet && prevStatus !== 'failed') {
        if (prevStatus === 'cleared') {
          wallet.totalWithdrawn = Math.max(0, Number(((wallet.totalWithdrawn || 0) - transaction.amount).toFixed(2)));
        } else {
          wallet.pendingWithdrawalAmount = Math.max(0, Number(((wallet.pendingWithdrawalAmount || 0) - transaction.amount).toFixed(2)));
        }
        wallet.availableBalance = Number(((wallet.availableBalance || 0) + transaction.amount).toFixed(2));
        await wallet.save();
      }

      try {
        await createInAppNotification({
          recipient: transaction.vendor,
          recipientType: 'vendor',
          title: 'Payout Request Declined',
          message: `Your payout request of R ${transaction.amount.toFixed(2)} was declined: ${transaction.payoutDetails.rejectionReason}. The funds have been returned to your available balance.`,
          type: 'payout_rejected',
          link: '/vendor/wallet'
        });
      } catch (notifErr) {
        console.warn('Notification to vendor failed:', notifErr.message);
      }
    }

    await transaction.save();
    res.json({ message: `Payout request updated to ${normalizedStatus}`, transaction });
  } catch (error) {
    console.error('Update Vendor Payout Status Error:', error);
    res.status(500).json({ message: 'Server Error updating payout status', error: error.message });
  }
};

// @desc    Admin update or verify vendor banking details
// @route   PUT /api/admin/vendors/:id/banking
// @access  Private/Admin
const updateVendorBanking = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: 'Vendor not found' });
    }

    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) return res.status(404).json({ message: 'Vendor not found' });

    const { bankName, accountName, accountNumber, branchCode, accountType, swiftCode, bankConfirmationUrl, isVerified } = req.body;

    vendor.bankingInfo = vendor.bankingInfo || {};
    if (bankName !== undefined) vendor.bankingInfo.bankName = String(bankName).trim();
    if (accountName !== undefined) vendor.bankingInfo.accountName = String(accountName).trim();
    if (accountNumber !== undefined) vendor.bankingInfo.accountNumber = String(accountNumber).trim();
    if (branchCode !== undefined) vendor.bankingInfo.branchCode = String(branchCode).trim();
    if (accountType !== undefined) vendor.bankingInfo.accountType = String(accountType).trim();
    if (swiftCode !== undefined) vendor.bankingInfo.swiftCode = String(swiftCode).trim();
    if (bankConfirmationUrl !== undefined) vendor.bankingInfo.bankConfirmationUrl = String(bankConfirmationUrl).trim();
    if (isVerified !== undefined) {
      vendor.bankingInfo.isVerified = Boolean(isVerified);
      if (isVerified) vendor.bankingInfo.verifiedAt = new Date();
    }
    vendor.bankingInfo.updatedAt = new Date();

    await vendor.save();

    // Sync to Wallet
    await Wallet.findOneAndUpdate(
      { vendorId: vendor.userId },
      {
        $set: {
          'payoutDetails.bankName': vendor.bankingInfo.bankName,
          'payoutDetails.accountName': vendor.bankingInfo.accountName,
          'payoutDetails.accountNumber': vendor.bankingInfo.accountNumber,
          'payoutDetails.branchCode': vendor.bankingInfo.branchCode,
          'payoutDetails.accountType': vendor.bankingInfo.accountType,
          'payoutDetails.swiftCode': vendor.bankingInfo.swiftCode,
          'payoutDetails.bankConfirmationUrl': vendor.bankingInfo.bankConfirmationUrl,
          'payoutDetails.isVerified': vendor.bankingInfo.isVerified,
          'payoutDetails.updatedAt': new Date()
        }
      },
      { upsert: true }
    );

    res.json({ message: 'Vendor banking details updated successfully', bankingInfo: vendor.bankingInfo });
  } catch (error) {
    console.error('Admin Update Vendor Banking Error:', error);
    res.status(500).json({ message: 'Server Error updating vendor banking', error: error.message });
  }
};

// @desc    Directly create a new vendor account from Super Admin
// @route   POST /api/admin/vendors
// @access  Private/SuperAdmin
const createVendor = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      storeName,
      vendorType = 'local',
      sellingCapabilities,
      phone = '',
      commissionRate = 10,
      status = 'approved',
      registrationFee = 0,
    } = req.body;

    if (!name || !email || !password || !storeName) {
      return res.status(400).json({ message: "Vendor name, email, password, and store name are required" });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters long" });
    }

    const cleanEmail = email.toLowerCase().trim();
    let user = await User.findOne({ email: cleanEmail });

    if (user) {
      const existingVendor = await Vendor.findOne({ userId: user._id });
      if (existingVendor) {
        return res.status(409).json({ message: `A vendor account already exists for ${cleanEmail}` });
      }

      user.role = status === 'approved' ? 'vendor_active' : 'vendor_pending';
      user.customerTier = 'vendor';
      if (phone) {
        user.phone = phone.trim();
        user.phoneNumber = phone.trim();
      }
      await user.save();
    } else {
      const hashedPassword = await bcrypt.hash(password, 12);
      user = await User.create({
        name: name.trim(),
        email: cleanEmail,
        password: hashedPassword,
        phone: phone.trim(),
        phoneNumber: phone.trim(),
        role: status === 'approved' ? 'vendor_active' : 'vendor_pending',
        customerTier: 'vendor',
        isEmailVerified: true,
        isAgeVerified: true,
      });
    }

    const capabilities = sellingCapabilities || (vendorType === 'international' ? 'international' : 'domestic');

    const newVendor = await Vendor.create({
      userId: user._id,
      vendorType: vendorType,
      sellingCapabilities: capabilities,
      status: status,
      onboardingStep: vendorType === 'international' ? 9 : 10,
      registrationFee: Number(registrationFee) || 0,
      paymentStatus: status === 'approved' ? 'paid' : 'unpaid',
      businessInfo: {
        legalName: storeName.trim(),
        tradingName: storeName.trim(),
        businessType: vendorType === 'international' ? 'distillery' : 'winery',
        address: '',
      },
      tradeTerms: {
        commissionRate: Number(commissionRate) || 10,
        paymentTerms: 'standard',
      },
      agreements: {
        termsAccepted: true,
        informationAccurate: true,
      },
      exportProfile: vendorType === 'international' ? {
        approvalStatus: 'approved',
        isExportApproved: 'approved',
        businessType: 'distillery',
      } : undefined,
      createdBy: req.user?._id,
    });

    const populatedVendor = await Vendor.findById(newVendor._id).populate('userId', 'name email');

    res.status(201).json({
      success: true,
      message: `Vendor "${storeName.trim()}" created successfully`,
      vendor: populatedVendor,
    });
  } catch (error) {
    console.error('Admin Create Vendor Error:', error);
    res.status(500).json({ message: "Server error creating vendor", error: error.message });
  }
};

// @desc    Delete or soft-remove a vendor account
// @route   DELETE /api/admin/vendors/:id
// @access  Private/SuperAdmin
const deleteVendor = async (req, res) => {
  try {
    const { id } = req.params;
    const { deleteOption = 'permanent', deleteProducts = false } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid vendor ID" });
    }

    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const vendorUserId = vendor.userId;
    const vendorName = vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor';

    const vendorProductFilter = {
      $or: [
        ...(vendorUserId ? [{ vendorId: vendorUserId }] : []),
        ...(vendorName ? [{ storeName: vendorName }, { brand: vendorName }] : [])
      ]
    };

    if (deleteOption === 'soft') {
      vendor.status = 'suspended';
      vendor.isFrozen = true;
      vendor.freezeReason = 'Suspended by Super Admin';
      await vendor.save();

      if (vendorUserId) {
        await User.findByIdAndUpdate(vendorUserId, { role: 'customer', customerTier: 'retail' });
      }
      if (vendorProductFilter.$or.length > 0) {
        await Product.updateMany(
          vendorProductFilter,
          { isActive: false, status: 'inactive' }
        );
      }

      return res.json({
        success: true,
        message: `Vendor "${vendorName}" has been suspended and their products deactivated.`,
      });
    }

    // Permanent removal
    if (vendorProductFilter.$or.length > 0) {
      if (deleteProducts) {
        await Product.deleteMany(vendorProductFilter);
      } else {
        await Product.updateMany(
          vendorProductFilter,
          { isActive: false, status: 'inactive' }
        );
      }
    }

    if (vendorUserId) {
      const customerOrdersCount = await Order.countDocuments({ user: vendorUserId });
      if (customerOrdersCount > 0) {
        await User.findByIdAndUpdate(vendorUserId, { role: 'customer', customerTier: 'retail' });
      } else {
        await User.findByIdAndDelete(vendorUserId);
      }
    }

    await Vendor.findByIdAndDelete(id);

    res.json({
      success: true,
      message: `Vendor "${vendorName}" has been permanently removed.`,
    });
  } catch (error) {
    console.error('Admin Delete Vendor Error:', error);
    res.status(500).json({ message: "Server error deleting vendor", error: error.message });
  }
};

// @desc    Toggle vendor between active (approved) and inactive (suspended)
// @route   PUT /api/admin/vendors/:id/toggle-active
// @access  Private/SuperAdmin
const toggleVendorActive = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid vendor ID" });
    }

    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const shouldBeActive = typeof isActive === 'boolean' ? isActive : vendor.status !== 'approved';
    const storeName = vendor.businessInfo?.tradingName || vendor.businessInfo?.legalName || 'Vendor';

    if (shouldBeActive) {
      vendor.status = 'approved';
      vendor.isFrozen = false;
      vendor.freezeReason = '';
      await vendor.save();

      if (vendor.userId) {
        const user = await User.findById(vendor.userId);
        if (user) {
          user.role = vendor.paymentStatus === 'unpaid' ? 'vendor_approved_unpaid' : 'vendor_active';
          user.customerTier = 'vendor';
          await user.save();
        }
        await Product.updateMany({ vendorId: vendor.userId }, { isActive: true });
      }

      const populated = await Vendor.findById(vendor._id).populate('userId', 'name email');
      return res.json({
        success: true,
        message: `Vendor "${storeName}" is now Active and visible.`,
        vendor: populated,
      });
    } else {
      vendor.status = 'suspended';
      vendor.isFrozen = true;
      vendor.freezeReason = 'Suspended via Admin Toggle';
      await vendor.save();

      if (vendor.userId) {
        const user = await User.findById(vendor.userId);
        if (user) {
          user.role = 'customer';
          user.customerTier = 'retail';
          await user.save();
        }
        await Product.updateMany({ vendorId: vendor.userId }, { isActive: false });
      }

      const populated = await Vendor.findById(vendor._id).populate('userId', 'name email');
      return res.json({
        success: true,
        message: `Vendor "${storeName}" has been Paused (Inactive). Products are hidden.`,
        vendor: populated,
      });
    }
  } catch (error) {
    console.error('Toggle Vendor Active Error:', error);
    res.status(500).json({ message: "Server error toggling vendor status", error: error.message });
  }
};

// @desc    Quick edit basic vendor details (store name, owner name, commission, phone, classification)
// @route   PUT /api/admin/vendors/:id/basic-info
// @access  Private/SuperAdmin
const updateVendorBasicInfo = async (req, res) => {
  try {
    const { id } = req.params;
    const { storeName, name, phone, commissionRate, vendorType, sellingCapabilities } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid vendor ID" });
    }

    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    if (storeName) {
      if (!vendor.businessInfo) vendor.businessInfo = {};
      vendor.businessInfo.tradingName = storeName.trim();
      vendor.businessInfo.legalName = storeName.trim();
    }
    if (commissionRate !== undefined) {
      if (!vendor.tradeTerms) vendor.tradeTerms = {};
      vendor.tradeTerms.commissionRate = Number(commissionRate) || 0;
    }
    if (vendorType) {
      vendor.vendorType = vendorType;
    }
    if (sellingCapabilities) {
      vendor.sellingCapabilities = sellingCapabilities;
    }
    await vendor.save();

    if (vendor.userId && (name || phone)) {
      const user = await User.findById(vendor.userId);
      if (user) {
        if (name) user.name = name.trim();
        if (phone !== undefined) {
          user.phone = phone.trim();
          user.phoneNumber = phone.trim();
        }
        await user.save();
      }
    }

    const populated = await Vendor.findById(vendor._id).populate('userId', 'name email');
    res.json({
      success: true,
      message: 'Vendor details updated successfully',
      vendor: populated,
    });
  } catch (error) {
    console.error('Update Vendor Basic Info Error:', error);
    res.status(500).json({ message: "Server error updating vendor details", error: error.message });
  }
};

module.exports = {
  getDashboardStats,
  getAllUsers,
  getAllVendors,
  getVendorById,
  updateVendorStatus,
  updateVendorPaymentStatus,
  updateVendorMaintenanceFee,
  remindVendorPayment,
  getPendingBankTransfers,
  getStaffAccounts,
  updateStaffCredentials,
  createStaffAccount,
  getGuestVerifications,
  verifyGuestKyc,
  rejectGuestKyc,
  getVendorPayouts,
  updateVendorPayoutStatus,
  updateVendorBanking,
  deleteUser,
  createVendor,
  deleteVendor,
  toggleVendorActive,
  updateVendorBasicInfo,
};

