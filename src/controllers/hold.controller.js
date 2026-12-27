const httpStatus = require("http-status");
const catchAsync = require("../utils/catchAsync");
const ApiError = require("../utils/ApiError");
const response = require("../config/response");
const holdService = require("../services/hold.service");

const createHold = catchAsync(async (req, res) => {
  const idempotencyKey = req.get("Idempotency-Key");
  if (!idempotencyKey || idempotencyKey.length > 200) {
    throw new ApiError(httpStatus.BAD_REQUEST, "The Idempotency-Key header is required (at most 200 characters)");
  }

  const booking = await holdService.createHold({
    userId: req.user.id,
    eventId: req.body.eventId,
    seatIds: req.body.seatIds,
    coupon: req.body.coupon || null,
    idempotencyKey,
  });

  res.status(httpStatus.CREATED).json(
    response({
      message: "Seats held",
      statusCode: httpStatus.CREATED,
      data: { booking },
    })
  );
});

module.exports = { createHold };
