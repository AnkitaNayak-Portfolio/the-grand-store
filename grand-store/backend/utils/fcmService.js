const User = require('../models/User');

let adminInstance = null;
let initAttempted = false;
let initErrorReason = null;

/**
 * Resolve Firebase Admin SDK lazily from environment configuration.
 * Supports FIREBASE_SERVICE_ACCOUNT_JSON, GOOGLE_APPLICATION_CREDENTIALS /
 * FIREBASE_SERVICE_ACCOUNT_PATH, or discrete FIREBASE_PROJECT_ID +
 * FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY variables.
 */
const getMessagingClient = () => {
  if (initAttempted) {
    return adminInstance ? adminInstance.messaging() : null;
  }
  initAttempted = true;

  let admin;
  try {
    admin = require('firebase-admin');
  } catch (err) {
    initErrorReason = 'firebase-admin package is not installed';
    console.warn(`[FCM] ${initErrorReason}`);
    return null;
  }

  try {
    if (admin.apps && admin.apps.length > 0) {
      adminInstance = admin;
      return adminInstance.messaging();
    }

    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const credPath =
      process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS;
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY;

    let credential = null;

    if (rawJson && rawJson.trim()) {
      const parsed = JSON.parse(rawJson.trim());
      if (parsed.private_key && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      credential = admin.credential.cert(parsed);
    } else if (clientEmail && privateKey) {
      credential = admin.credential.cert({
        projectId: projectId || 'grand-store-65d7c',
        clientEmail: clientEmail.trim(),
        privateKey: privateKey.replace(/\\n/g, '\n'),
      });
    } else if (credPath && credPath.trim()) {
      // eslint-disable-next-line import/no-dynamic-require, global-require
      const serviceAccount = require(credPath.trim());
      credential = admin.credential.cert(serviceAccount);
    } else {
      initErrorReason =
        'No Firebase service account configured (set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY)';
      console.warn(`[FCM] Push disabled: ${initErrorReason}`);
      return null;
    }

    admin.initializeApp({ credential });
    adminInstance = admin;
    return adminInstance.messaging();
  } catch (err) {
    initErrorReason = err?.message || 'Failed to initialize Firebase Admin SDK';
    console.error(`[FCM] Initialization error: ${initErrorReason}`);
    return null;
  }
};

/**
 * Coerce notification metadata into flat string pairs required by FCM v1 data payloads.
 */
const serializeFcmData = (payload = {}) => {
  const out = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'object') {
      try {
        out[key] = JSON.stringify(value);
      } catch (e) {
        out[key] = String(value);
      }
    } else {
      out[key] = String(value);
    }
  }
  return out;
};

const isInvalidTokenError = (code = '') =>
  code === 'messaging/registration-token-not-registered' ||
  code === 'messaging/invalid-registration-token' ||
  code === 'messaging/invalid-argument';

/**
 * Send push notifications to one or more recipient user IDs and prune stale device tokens.
 */
const sendPushToUsers = async ({
  userIds = [],
  title = '',
  message = '',
  type = 'system',
  link = '',
  notificationId = '',
  metadata = {},
} = {}) => {
  const messaging = getMessagingClient();
  if (!messaging) {
    return { skipped: true, reason: initErrorReason || 'unconfigured' };
  }

  const ids = Array.isArray(userIds) ? userIds.filter(Boolean) : [userIds].filter(Boolean);
  if (ids.length === 0) {
    return { skipped: true, reason: 'no_recipients' };
  }

  let users;
  try {
    users = await User.find({
      _id: { $in: ids },
      'fcmTokens.0': { $exists: true },
    })
      .select('fcmTokens')
      .lean();
  } catch (dbErr) {
    console.warn('[FCM] Could not query user device tokens:', dbErr?.message);
    return { skipped: true, reason: 'token_query_failed' };
  }

  const tokenSet = new Set();
  for (const user of users || []) {
    for (const entry of user.fcmTokens || []) {
      if (entry && typeof entry.token === 'string' && entry.token.trim()) {
        tokenSet.add(entry.token.trim());
      }
    }
  }

  const tokens = Array.from(tokenSet);
  if (tokens.length === 0) {
    return { skipped: true, reason: 'no_tokens' };
  }

  const data = serializeFcmData({
    type,
    link,
    notificationId,
    title,
    message,
    lotId: metadata?.lotId,
    orderId: metadata?.orderId || metadata?.id,
    eventId: metadata?.eventId,
  });

  const staleTokens = [];
  let successCount = 0;
  let failureCount = 0;

  // FCM sendEachForMulticast supports up to 500 tokens per batch
  const BATCH_SIZE = 500;
  for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
    const batch = tokens.slice(i, i + BATCH_SIZE);
    try {
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: {
          title: String(title || 'The Grand Store'),
          body: String(message || ''),
        },
        data,
        android: {
          priority: 'high',
          notification: {
            channelId: 'grand_store_default',
            sound: 'default',
            color: '#D4AF37',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
            },
          },
        },
      });

      successCount += response.successCount || 0;
      failureCount += response.failureCount || 0;

      if (Array.isArray(response.responses)) {
        response.responses.forEach((item, idx) => {
          if (!item.success && isInvalidTokenError(item.error?.code)) {
            staleTokens.push(batch[idx]);
          }
        });
      }
    } catch (sendErr) {
      failureCount += batch.length;
      console.error('[FCM] Multicast send failed:', sendErr?.message);
    }
  }

  if (staleTokens.length > 0) {
    try {
      await User.updateMany(
        { 'fcmTokens.token': { $in: staleTokens } },
        { $pull: { fcmTokens: { token: { $in: staleTokens } } } }
      );
    } catch (cleanupErr) {
      console.warn('[FCM] Failed to prune stale tokens:', cleanupErr?.message);
    }
  }

  return {
    successCount,
    failureCount,
    prunedCount: staleTokens.length,
  };
};

const isFcmConfigured = () => Boolean(getMessagingClient());

module.exports = {
  sendPushToUsers,
  isFcmConfigured,
  serializeFcmData,
};
