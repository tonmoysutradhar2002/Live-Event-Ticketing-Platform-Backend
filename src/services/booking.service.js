const httpStatus = require("http-status");
const { Op } = require("sequelize");
const sequelize = require("../config/database");
const { Booking, BookingSeat, Row, SeatClaim } = require("../models");
const { refundSeat } = require("../pricing/engine");
const { seatsChanged } = require("./seat.service");
const ApiError = require("../utils/ApiError");
const clock = require("../utils/clock");

const ALLOWED_TRANSITIONS = {
  HELD: ["PAID", "EXPIRED"],
  EXPIRED: ["PAID"], // a late payment, when the seats are still free
  PAID: ["CANCELLED"],
  CANCELLED: [],
};

// The only place where a booking status changes
const changeStatus = async (bookingId, status, values, transaction) => {
  const booking = await Booking.findByPk(bookingId, { lock: transaction.LOCK.UPDATE, transaction });
  if (!ALLOWED_TRANSITIONS[booking.status].includes(status)) {
    throw new ApiError(httpStatus.CONFLICT, `A booking cannot go from ${booking.status} to ${status}`);
  }
  return booking.update({ ...values, status }, { transaction });
};

// Always in the same order (by id), so two requests cannot deadlock
const lockRows = (rowIds, transaction) =>
  Row.findAll({
    where: { id: rowIds },
    order: ["id"],
    lock: transaction.LOCK.UPDATE,
    transaction,
  });

// Locks the rows of a booking and then the booking itself. A new hold also starts with the rows,
// so holding, paying, cancelling and expiring cannot deadlock.
const lockBooking = async (bookingId, transaction) => {
  const seats = await BookingSeat.findAll({ where: { bookingId }, include: "seat", transaction });
  await lockRows([...new Set(seats.map(({ seat }) => seat.rowId))], transaction);
  const booking = await Booking.findByPk(bookingId, { lock: transaction.LOCK.UPDATE, transaction });
  // Read after the lock, so the refunds are up to date
  const bookingSeats = await BookingSeat.findAll({ where: { bookingId }, include: "refund", transaction });
  return { booking, bookingSeats };
};

// Run by the worker. Expired seats are already free without it, this only tidies up.
const expireHolds = async () => {
  const expired = await Booking.findAll({
    attributes: ["id"],
    where: { status: "HELD", expiresAt: { [Op.lte]: clock.now() } },
    limit: 100,
  });
  for (const { id } of expired) {
    await sequelize.transaction(async (transaction) => {
      const { booking, bookingSeats } = await lockBooking(id, transaction);
      if (booking.status === "HELD") {
        await changeStatus(id, "EXPIRED", {}, transaction);
        await SeatClaim.destroy({ where: { bookingId: id }, transaction });
        await seatsChanged(booking.eventId, bookingSeats.map(({ seatId }) => seatId), transaction);
      }
    });
  }
  return expired.length;
};

// A hold that has run out counts as expired, even if the worker did not update it yet
const currentStatus = (booking) =>
  booking.status === "HELD" && booking.expiresAt <= clock.now() ? "EXPIRED" : booking.status;

const withDetails = {
  include: [
    "event",
    "payments",
    { association: "bookingSeats", include: [{ association: "seat", include: "row" }, "ticket", "refund"] },
  ],
  order: [
    ["createdAt", "DESC"],
    ["bookingSeats", "seat", "row", "position", "ASC"],
    ["bookingSeats", "seat", "number", "ASC"],
    ["payments", "createdAt", "DESC"],
  ],
};

// The booking as the API returns it. All money is integer poisha.
const toDetails = (booking) => {
  const canCancel = booking.status === "PAID";
  return {
    id: booking.id,
    event: { id: booking.event.id, name: booking.event.name, startsAt: booking.event.startsAt },
    status: currentStatus(booking),
    heldAt: booking.heldAt,
    expiresAt: booking.expiresAt,
    paidAt: booking.paidAt,
    coupon: booking.coupon,
    price: {
      gross: booking.gross,
      earlyBird: booking.earlyBird,
      subtotal: booking.gross - booking.earlyBird,
      discount: booking.discount,
      serviceFee: booking.serviceFee,
      vat: booking.vat,
      payable: booking.payable,
    },
    seats: booking.bookingSeats.map(({ seat, price, netPrice, ticket, refund }) => ({
      id: seat.id,
      name: `${seat.row.label}-${seat.number}`,
      price,
      netPrice,
      // The ticket of a cancelled seat is not valid any more
      ticketCode: ticket && !refund ? ticket.code : null,
      refund: refund && { percentBps: refund.percentBps, amount: refund.amount },
      refundIfCancelledNow:
        canCancel && !refund ? refundSeat(netPrice, booking.event, clock.now()).amount : null,
    })),
    payments: booking.payments.map(({ paymentRef, status, reason }) => ({ paymentRef, status, reason })),
  };
};

const getBookingDetails = async (bookingId, transaction) =>
  toDetails(await Booking.findByPk(bookingId, { ...withDetails, transaction }));

const listOwnBookings = async (userId) => {
  // Two steps, because a limit and the joined seats do not work well in one query
  const latest = await Booking.findAll({
    attributes: ["id"],
    where: { userId },
    order: [["createdAt", "DESC"]],
    limit: 50,
  });
  const bookings = await Booking.findAll({ where: { id: latest.map(({ id }) => id) }, ...withDetails });
  return bookings.map(toDetails);
};

// Somebody else's booking answers 404, so nobody learns that it exists
const getOwnBooking = async (userId, bookingId) => {
  const booking = await Booking.findOne({ where: { id: bookingId, userId } });
  if (!booking) {
    throw new ApiError(httpStatus.NOT_FOUND, "Booking not found");
  }
  return getBookingDetails(booking.id);
};

module.exports = {
  changeStatus,
  lockRows,
  lockBooking,
  expireHolds,
  currentStatus,
  getBookingDetails,
  getOwnBooking,
  listOwnBookings,
};
