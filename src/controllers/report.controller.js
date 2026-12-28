const httpStatus = require("http-status");
const catchAsync = require("../utils/catchAsync");
const response = require("../config/response");
const reportService = require("../services/report.service");

const send = (res, message, data) => res.json(response({ message, statusCode: httpStatus.OK, data }));

const getDailySales = catchAsync(async (req, res) => {
  send(res, "Daily sales", await reportService.getDailySales(req.user, req.params.eventId, req.query));
});

const getSectionSales = catchAsync(async (req, res) => {
  const sections = await reportService.getSectionSales(req.user, req.params.eventId, req.query);
  send(res, "Sales by section", { sections });
});

const listSales = catchAsync(async (req, res) => {
  send(res, "Bookings", await reportService.listSales(req.user, req.params.eventId, req.query));
});

const listPaymentProblems = catchAsync(async (req, res) => {
  const payments = await reportService.listPaymentProblems(req.user, req.params.eventId);
  send(res, "Payment problems", { payments });
});

module.exports = { getDailySales, getSectionSales, listSales, listPaymentProblems };
