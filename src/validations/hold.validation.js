const Joi = require("joi");

const createHold = {
  body: Joi.object().keys({
    eventId: Joi.string().uuid().required(),
    seatIds: Joi.array().items(Joi.string().uuid().lowercase()).min(1).max(100).unique().required(),
    coupon: Joi.string().trim().uppercase().max(50).allow(null, ""),
  }),
};

module.exports = { createHold };
