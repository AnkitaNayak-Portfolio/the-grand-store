const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Look up a user by email case-insensitively without crashing on special chars. */
const findUserByEmailCaseInsensitive = async (UserModel, email) => {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return null;
  return UserModel.findOne({
    $or: [
      { email: cleanEmail },
      { email: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') } },
    ],
  });
};

/**
 * Verifies a candidate password against bcrypt or legacy 32-char MD5 hashes.
 * Returns { isMatch: false } safely if the user has no password stored.
 */
const verifyPasswordAndCheckUpgrade = async (candidatePassword, user) => {
  if (!candidatePassword || !user || !user.password) {
    return { isMatch: false, needsUpgrade: false };
  }

  if (user.password.startsWith('$2a$') || user.password.startsWith('$2b$')) {
    const isMatch = await bcrypt.compare(candidatePassword, user.password);
    return { isMatch, needsUpgrade: false };
  }

  if (/^[a-f0-9]{32}$/i.test(user.password)) {
    const md5 = crypto.createHash('md5').update(candidatePassword).digest('hex');
    if (md5.toLowerCase() === user.password.toLowerCase()) {
      return { isMatch: true, needsUpgrade: true };
    }
  }

  return { isMatch: false, needsUpgrade: false };
};

module.exports = {
  normalizeEmail,
  findUserByEmailCaseInsensitive,
  verifyPasswordAndCheckUpgrade,
};
