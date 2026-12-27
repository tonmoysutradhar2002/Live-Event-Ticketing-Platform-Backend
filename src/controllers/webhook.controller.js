const httpStatus = require("http-status");
const Joi = require("joi");
const config = require("../config/config");
const catchAsync = require("../utils/catchAsync");
const ApiError = require("../utils/ApiError");
const clock = require("../utils/clock");
const { isValidSignature } = require("../utils/signature");
const paymentService = require("../services/payment.service");

const eventSchema = Joi.object({
  event_id: Joi.string().required(),
  type: Joi.string().required(),
  payment_ref: Joi.string().required(),
  amount: Joi.number().integer().min(0).required(),
}).unknown();

const parseEvent = (rawBody) => {
  try {
    return Joi.attempt(JSON.parse(rawBody), eventSchema, { convert: false });
  } catch (error) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid webhook body");
  }
};

const paymentWebhook = catchAsync(async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0); // see express.raw() in app.js
  const isValid = isValidSignature({
    timestamp: req.get("X-Timestamp"),
    signature: req.get("X-Signature"),
    rawBody,
    secret: config.webhookSecret,
    now: clock.now(),
  });
  if (!isValid) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Invalid signature or timestamp");
  }

  const text = rawBody.toString("utf8");
  const isKnown = await paymentService.handleWebhook(parseEvent(text), text);
  if (!isKnown) {
    throw new ApiError(httpStatus.NOT_FOUND, "Unknown payment");
  }
  res.json({ received: true });
});

module.exports = { paymentWebhook };
