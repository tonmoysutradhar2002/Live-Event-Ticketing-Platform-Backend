const httpStatus = require("http-status");
const catchAsync = require("../utils/catchAsync");
const response = require("../config/response");
const bookingService = require("../services/booking.service");
const paymentService = require("../services/payment.service");

const getBooking = catchAsync(async (req, res) => {
  const booking = await bookingService.getOwnBooking(req.user.id, req.params.bookingId);
  res.json(response({ message: "Booking", statusCode: httpStatus.OK, data: { booking } }));
});

const startPayment = catchAsync(async (req, res) => {
  const { paymentRef, amount } = await paymentService.startPayment(req.user.id, req.params.bookingId);
  const payUrl = `${req.protocol}://${req.get("host")}/gateway/pay/${paymentRef}`;
  res.status(httpStatus.CREATED).json(
    response({
      message: "Payment started",
      statusCode: httpStatus.CREATED,
      data: { payment: { paymentRef, amount, payUrl } },
    })
  );
});

module.exports = { getBooking, startPayment };
