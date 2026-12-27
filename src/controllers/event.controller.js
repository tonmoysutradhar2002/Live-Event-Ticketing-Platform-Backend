const httpStatus = require("http-status");
const catchAsync = require("../utils/catchAsync");
const response = require("../config/response");
const seatService = require("../services/seat.service");

const listEvents = catchAsync(async (req, res) => {
  const events = await seatService.listEvents(req.user);
  res.json(response({ message: "Events", statusCode: httpStatus.OK, data: { events } }));
});

const getSeatMap = catchAsync(async (req, res) => {
  const seatMap = await seatService.getSeatMap(req.user, req.params.eventId);
  res.json(response({ message: "Seat map", statusCode: httpStatus.OK, data: seatMap }));
});

module.exports = { listEvents, getSeatMap };
