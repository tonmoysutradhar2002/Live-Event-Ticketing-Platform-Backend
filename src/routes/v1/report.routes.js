const express = require("express");
const auth = require("../../middlewares/auth");
const validate = require("../../middlewares/validate");
const { eventId, dateRange, listSales } = require("../../validations/report.validation");
const reportController = require("../../controllers/report.controller");

const router = express.Router();

router.use(auth("organizer"));
router.get("/:eventId/daily", validate(dateRange), reportController.getDailySales);
router.get("/:eventId/sections", validate(dateRange), reportController.getSectionSales);
router.get("/:eventId/bookings", validate(listSales), reportController.listSales);
router.get("/:eventId/payment-problems", validate(eventId), reportController.listPaymentProblems);

module.exports = router;
