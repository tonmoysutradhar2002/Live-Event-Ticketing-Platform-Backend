const Joi = require("joi");

const bookingId = {
  params: Joi.object().keys({ bookingId: Joi.string().uuid().required() }),
};

module.exports = { bookingId };
