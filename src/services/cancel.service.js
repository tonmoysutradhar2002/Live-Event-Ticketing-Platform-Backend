const httpStatus = require("http-status");
const sequelize = require("../config/database");
const { Booking, BookingSeat, Refund, SeatClaim } = require("../models");
const { refundSeat } = require("../pricing/engine");
const { changeStatus, lockBooking, getBookingDetails } = require("./booking.service");
const { seatsChanged } = require("./seat.service");
const ApiError = require("../utils/ApiError");
const clock = require("../utils/clock");

// Cancels some or all seats of a paid booking
const cancelSeats = (userId, bookingId, seatIds) =>
  sequelize.transaction(async (transaction) => {
    const own = await Booking.findOne({ where: { id: bookingId, userId }, include: "event", transaction });
    if (!own) {
      throw new ApiError(httpStatus.NOT_FOUND, "Booking not found");
    }

    const { booking, bookingSeats } = await lockBooking(bookingId, transaction);
    if (booking.status !== "PAID") {
      throw new ApiError(httpStatus.CONFLICT, "Only a paid booking can be cancelled");
    }
    const selected = bookingSeats.filter(({ seatId }) => seatIds.includes(seatId));
    if (selected.length !== seatIds.length) {
      throw new ApiError(httpStatus.BAD_REQUEST, "Some seats are not in this booking");
    }
    if (selected.some(({ refund }) => refund)) {
      throw new ApiError(httpStatus.CONFLICT, "Some of these seats are already cancelled");
    }

    const at = clock.now();
    await Refund.bulkCreate(
      selected.map(({ id, netPrice }) => ({ bookingSeatId: id, ...refundSeat(netPrice, own.event, at), createdAt: at })),
      { transaction }
    );
    // Without a claim the seats are on sale again
    await SeatClaim.destroy({ where: { bookingId, seatId: seatIds }, transaction });
    await BookingSeat.update({ soldAt: null }, { where: { bookingId, seatId: seatIds }, transaction });

    const seatsLeft = bookingSeats.filter(({ refund }) => !refund).length - selected.length;
    if (seatsLeft === 0) {
      await changeStatus(bookingId, "CANCELLED", {}, transaction);
    }
    const details = await getBookingDetails(bookingId, transaction);
    await seatsChanged(booking.eventId, seatIds, transaction);
    return details;
  });

module.exports = { cancelSeats };
