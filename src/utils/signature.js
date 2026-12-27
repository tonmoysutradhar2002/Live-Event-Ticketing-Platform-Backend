const crypto = require("crypto");

const MAX_AGE_SECONDS = 5 * 60;

// Hex HMAC-SHA256 of "{timestamp}.{raw body}"
const sign = (timestamp, rawBody, secret) =>
  crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex");

const isValidSignature = ({ timestamp, signature, rawBody, secret, now }) => {
  if (!/^\d+$/.test(timestamp || "") || !/^[0-9a-f]{64}$/.test(signature || "")) {
    return false;
  }
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) {
    return false;
  }
  // timingSafeEqual takes the same time for every wrong signature, so it cannot be guessed step by step
  const expected = sign(timestamp, rawBody, secret);
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
};

module.exports = { sign, isValidSignature };
