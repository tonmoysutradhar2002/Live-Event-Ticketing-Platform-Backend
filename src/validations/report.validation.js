const Joi = require("joi");
const { DateTime } = require("luxon");

const MAX_DAYS = 366;

const day = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD")
  .custom((value, helpers) => (DateTime.fromISO(value).isValid ? value : helpers.error("any.invalid")))
  .required();

const checkRange = (query, helpers) => {
  const days = DateTime.fromISO(query.to).diff(DateTime.fromISO(query.from), "days").days;
  if (days < 0) {
    return helpers.message('"from" must not be after "to"');
  }
  return days < MAX_DAYS ? query : helpers.message(`The date range can have at most ${MAX_DAYS} days`);
};

const params = Joi.object().keys({ eventId: Joi.string().uuid().required() });
const range = Joi.object().keys({ from: day, to: day });

const dateRange = { params, query: range.custom(checkRange) };

const listSales = {
  params,
  query: range
    .keys({
      email: Joi.string().trim().max(200).allow(""),
      status: Joi.string().valid("PAID", "CANCELLED", ""),
      after: Joi.string().uuid(),
      limit: Joi.number().integer().min(1).max(100).default(20),
    })
    .custom(checkRange),
};

module.exports = { eventId: { params }, dateRange, listSales };
