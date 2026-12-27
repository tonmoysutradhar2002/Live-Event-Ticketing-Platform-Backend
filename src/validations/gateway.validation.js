const Joi = require("joi");

const pay = {
  body: Joi.object().keys({
    action: Joi.string().valid("succeed", "fail", "twice", "late").required(),
  }),
};

module.exports = { pay };
