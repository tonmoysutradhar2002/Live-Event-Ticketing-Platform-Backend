const httpStatus = require("http-status");
const catchAsync = require("../utils/catchAsync");
const response = require("../config/response");
const clock = require("../utils/clock");
const bookingService = require("../services/booking.service");
const paymentService = require("../services/payment.service");
const cancelService = require("../services/cancel.service");

const listBookings = catchAsync(async (req, res) => {
  const bookings = await bookingService.listOwnBookings(req.user.id);
  res.json(response({ message: "Bookings", statusCode: httpStatus.OK, data: { bookings } }));
});

// serverTime: the countdown must not trust the clock of the browser
const getBooking = catchAsync(async (req, res) => {
  const booking = await bookingService.getOwnBooking(req.user.id, req.params.bookingId);
  res.json(response({ message: "Booking", statusCode: httpStatus.OK, data: { booking, serverTime: clock.now() } }));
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

const cancelSeats = catchAsync(async (req, res) => {
  const booking = await cancelService.cancelSeats(req.user.id, req.params.bookingId, req.body.seatIds);
  res.json(response({ message: "Seats cancelled", statusCode: httpStatus.OK, data: { booking } }));
});

module.exports = { listBookings, getBooking, startPayment, cancelSeats };
