const Joi = require("joi");

const eventId = {
  params: Joi.object().keys({ eventId: Joi.string().uuid().required() }),
};

module.exports = { eventId };
