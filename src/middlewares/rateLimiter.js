const httpStatus = require("http-status");
const rateLimit = require("express-rate-limit");
const config = require("../config/config");
const ApiError = require("../utils/ApiError");

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
});

// Counts per account, not per IP address. Use it after auth().
const createHoldLimiter = (max) =>
  rateLimit({
    windowMs: 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user.id,
    handler: (req, res, next) =>
      next(new ApiError(httpStatus.TOO_MANY_REQUESTS, "Too many holds. Please wait a minute and try again")),
  });

module.exports = {
  authLimiter,
  createHoldLimiter,
  holdLimiter: createHoldLimiter(config.holdsPerMinute),
};
