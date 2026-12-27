const express = require("express");
const auth = require("../../middlewares/auth");
const validate = require("../../middlewares/validate");
const { bookingId, cancelSeats } = require("../../validations/booking.validation");
const bookingController = require("../../controllers/booking.controller");

const router = express.Router();

router.get("/", auth("customer"), bookingController.listBookings);
router.get("/:bookingId", auth("customer"), validate(bookingId), bookingController.getBooking);
router.post("/:bookingId/payments", auth("customer"), validate(bookingId), bookingController.startPayment);
router.post("/:bookingId/cancel", auth("customer"), validate(cancelSeats), bookingController.cancelSeats);

module.exports = router;
