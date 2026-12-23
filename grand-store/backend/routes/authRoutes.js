const express = require('express');
const router = express.Router();
const { 
  registerUser, loginUser, adminLogin, logoutUser, getUserProfile, updateUserProfile, 
  deleteUserProfile, googleAuth, getReferralSummary, verifyEmail, 
  forgotPassword, resetPassword, getCustomerBankDetails, updateCustomerBankDetails,
  getSavedAddresses, upsertSavedAddress, deleteSavedAddress,
  getCustomerCalendarActivities, testBirthdayEmail,
  sendOtp, verifyOtp, sendEmailOtp, verifyEmailOtp, sendMagicLink, verifyMagicLink, appleAuth, convertGuestToAccount, checkGuestEmail
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/check-guest-email', checkGuestEmail);
router.post('/convert-guest', convertGuestToAccount);
router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/send-email-otp', sendEmailOtp);
router.post('/verify-email-otp', verifyEmailOtp);
router.post('/magic-link', sendMagicLink);
router.post('/verify-magic-link', verifyMagicLink);
router.post('/apple', appleAuth);
router.post('/admin-login', adminLogin);
router.post('/verify-email', verifyEmail);
router.post('/forgotpassword', forgotPassword);
router.put('/resetpassword/:token', resetPassword);
router.post('/logout', logoutUser);
router.post('/google', googleAuth);
router.get('/profile', protect, getUserProfile);
router.get('/referrals', protect, getReferralSummary);
router.put('/profile', protect, updateUserProfile);
router.delete('/profile', protect, deleteUserProfile);
router.get('/banking', protect, getCustomerBankDetails);
router.put('/banking', protect, updateCustomerBankDetails);
router.get('/addresses', protect, getSavedAddresses);
router.post('/addresses', protect, upsertSavedAddress);
router.delete('/addresses/:addressId', protect, deleteSavedAddress);
router.get('/calendar-activities', protect, getCustomerCalendarActivities);
router.post('/test-birthday-email', protect, testBirthdayEmail);

module.exports = router;
