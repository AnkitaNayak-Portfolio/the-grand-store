const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendPushToUsers } = require('../utils/fcmService');

// Helper to create notifications programmatically across controllers & crons.
// When recipient is null and recipientType is 'admin', fans out to every admin/super_admin user.
const createInAppNotification = async ({
  recipient,
  recipientType = 'customer',
  title,
  message,
  type = 'system',
  link = '',
  metadata = {}
}) => {
  try {
    if (!title || !message) return null;

    if (!recipient && recipientType === 'admin') {
      const admins = await User.find({ role: { $in: ['admin', 'super_admin'] } })
        .select('_id')
        .lean();
      if (!Array.isArray(admins) || admins.length === 0) return [];
      const docs = admins.map((adm) => ({
        recipient: adm._id,
        recipientType: 'admin',
        title,
        message,
        type,
        link,
        metadata
      }));
      const inserted = await Notification.insertMany(docs);
      sendPushToUsers({
        userIds: admins.map((adm) => adm._id),
        title,
        message,
        type,
        link,
        metadata,
      }).catch((pushErr) => console.warn('[FCM] Admin fan-out push error:', pushErr?.message));
      return inserted;
    }

    if (!recipient) return null;

    const notification = await Notification.create({
      recipient,
      recipientType,
      title,
      message,
      type,
      link,
      metadata
    });

    sendPushToUsers({
      userIds: [recipient],
      title,
      message,
      type,
      link,
      notificationId: notification?._id,
      metadata,
    }).catch((pushErr) => console.warn('[FCM] Recipient push error:', pushErr?.message));

    return notification;
  } catch (err) {
    console.error('Failed to create in-app notification:', err);
    return null;
  }
};

// @desc    Get user's recent notifications & unread count
// @route   GET /api/notifications
// @access  Private (Any authenticated user)
const getMyNotifications = async (req, res) => {
  try {
    const userId = req.user._id;
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);

    const notifications = await Notification.find({ recipient: userId })
      .sort({ createdAt: -1 })
      .limit(limit);

    const unreadCount = await Notification.countDocuments({
      recipient: userId,
      isRead: false
    });

    res.json({
      notifications,
      unreadCount
    });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ message: 'Server error fetching notifications' });
  }
};

// @desc    Mark a single notification as read
// @route   PUT /api/notifications/:id/read
// @access  Private
const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const notification = await Notification.findOneAndUpdate(
      { _id: id, recipient: req.user._id },
      { isRead: true },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    res.json({ message: 'Notification marked as read', notification });
  } catch (error) {
    console.error('Error marking notification read:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Mark all notifications as read
// @route   PUT /api/notifications/read-all
// @access  Private
const markAllAsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { isRead: true }
    );

    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Error marking all notifications read:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Delete a single notification
// @route   DELETE /api/notifications/:id
// @access  Private
const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    const notification = await Notification.findOneAndDelete({
      _id: id,
      recipient: req.user._id
    });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    res.json({ message: 'Notification deleted successfully' });
  } catch (error) {
    console.error('Error deleting notification:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Clear all notifications for user
// @route   DELETE /api/notifications/clear-all
// @access  Private
const clearAllNotifications = async (req, res) => {
  try {
    await Notification.deleteMany({ recipient: req.user._id });
    res.json({ message: 'All notifications cleared successfully' });
  } catch (error) {
    console.error('Error clearing all notifications:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Register or refresh an authenticated user's FCM device token
// @route   POST /api/notifications/fcm-token
// @access  Private
const registerFcmToken = async (req, res) => {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const platform = ['android', 'ios', 'web', 'unknown'].includes(req.body?.platform)
      ? req.body.platform
      : 'android';

    if (!rawToken) {
      return res.status(400).json({ message: 'Valid FCM device token is required' });
    }

    const userId = req.user._id;

    // Detach token from any other user (e.g., same physical device switching accounts)
    await User.updateMany(
      { _id: { $ne: userId }, 'fcmTokens.token': rawToken },
      { $pull: { fcmTokens: { token: rawToken } } }
    );

    const user = await User.findById(userId).select('fcmTokens');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const existing = Array.isArray(user.fcmTokens) ? user.fcmTokens : [];
    const filtered = existing.filter((entry) => entry && entry.token && entry.token !== rawToken);
    filtered.push({
      token: rawToken,
      platform,
      updatedAt: new Date(),
    });

    // Keep only the 10 most recent tokens per account
    user.fcmTokens = filtered.slice(-10);
    await user.save();

    res.json({
      message: 'FCM token registered',
      tokenCount: user.fcmTokens.length,
    });
  } catch (error) {
    console.error('Error registering FCM token:', error);
    res.status(500).json({ message: 'Server error registering FCM token' });
  }
};

// @desc    Unregister a device FCM token on logout
// @route   DELETE /api/notifications/fcm-token
// @access  Private
const unregisterFcmToken = async (req, res) => {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const userId = req.user._id;

    if (rawToken) {
      await User.updateOne(
        { _id: userId },
        { $pull: { fcmTokens: { token: rawToken } } }
      );
    } else if (req.body?.all === true) {
      await User.updateOne(
        { _id: userId },
        { $set: { fcmTokens: [] } }
      );
    }

    res.json({ message: 'FCM token unregistered' });
  } catch (error) {
    console.error('Error unregistering FCM token:', error);
    res.status(500).json({ message: 'Server error unregistering FCM token' });
  }
};

module.exports = {
  createInAppNotification,
  getMyNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearAllNotifications,
  registerFcmToken,
  unregisterFcmToken
};
