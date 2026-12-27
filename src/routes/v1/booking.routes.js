const express = require("express");
const auth = require("../../middlewares/auth");
const validate = require("../../middlewares/validate");
const { bookingId } = require("../../validations/booking.validation");
const bookingController = require("../../controllers/booking.controller");

const router = express.Router();

router.get("/:bookingId", auth("customer"), validate(bookingId), bookingController.getBooking);
router.post("/:bookingId/payments", auth("customer"), validate(bookingId), bookingController.startPayment);

module.exports = router;
