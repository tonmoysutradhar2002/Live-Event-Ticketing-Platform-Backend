const Joi = require("joi");

const bookingId = {
  params: Joi.object().keys({ bookingId: Joi.string().uuid().required() }),
};

const cancelSeats = {
  ...bookingId,
  body: Joi.object().keys({
    seatIds: Joi.array().items(Joi.string().uuid().lowercase()).min(1).max(100).unique().required(),
  }),
};

module.exports = { bookingId, cancelSeats };
