const crypto = require('crypto');

let runtimeGeneratedSecret = null;

/**
 * Returns JWT_SECRET from environment (e.g., Render Blueprint generateValue: true),
 * or generates a cryptographically random 256-bit secret at startup if unset.
 * Never returns a hardcoded predictable secret.
 */
function getJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim() !== '') {
    return process.env.JWT_SECRET;
  }
  if (!runtimeGeneratedSecret) {
    runtimeGeneratedSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeGeneratedSecret;
}

module.exports = { getJwtSecret };
