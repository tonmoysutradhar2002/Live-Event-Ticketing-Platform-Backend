const crypto = require("crypto");
const httpStatus = require("http-status");
const { Op } = require("sequelize");
const sequelize = require("../config/database");
const { Booking, BookingSeat, SeatClaim, Payment, WebhookEvent } = require("../models");
const { changeStatus, lockBooking, currentStatus } = require("./booking.service");
const { seatsChanged } = require("./seat.service");
const { addTicketJob } = require("../queues/ticket.queue");
const ApiError = require("../utils/ApiError");
const clock = require("../utils/clock");

const POISHA_PER_BDT = 100;

// Creates the payment that the customer completes on the gateway page.
// Asking again returns the same payment, until it has failed.
const startPayment = (userId, bookingId) =>
  sequelize.transaction(async (transaction) => {
    const booking = await Booking.findOne({
      where: { id: bookingId, userId },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!booking) {
      throw new ApiError(httpStatus.NOT_FOUND, "Booking not found");
    }
    const status = currentStatus(booking);
    if (status !== "HELD") {
      throw new ApiError(httpStatus.CONFLICT, `This booking is ${status} and cannot be paid`);
    }

    const pending = await Payment.findOne({ where: { bookingId, status: "PENDING" }, transaction });
    return (
      pending ||
      Payment.create(
        { bookingId, paymentRef: `PAY-${crypto.randomUUID()}`, amount: booking.payable, status: "PENDING" },
        { transaction }
      )
    );
  });

// Gives the seats to this booking for good. Returns false when somebody else has one of them.
const claimSeats = async (booking, seatIds, transaction) => {
  const theseSeats = { eventId: booking.eventId, seatId: seatIds };
  // This booking's own claims are replaced, and expired claims of others are free
  await SeatClaim.destroy({
    where: {
      ...theseSeats,
      [Op.or]: [{ bookingId: booking.id }, { expiresAt: { [Op.lte]: clock.now() } }],
    },
    transaction,
  });
  if (await SeatClaim.count({ where: theseSeats, transaction })) {
    return false;
  }
  await SeatClaim.bulkCreate(
    seatIds.map((seatId) => ({ eventId: booking.eventId, seatId, bookingId: booking.id })),
    { transaction }
  );
  return true;
};

const paymentSucceeded = async (payment, booking, seatIds, amount, transaction) => {
  // A repeated success changes nothing. A success after a failure is accepted.
  if (!["PENDING", "FAILED"].includes(payment.status)) {
    return;
  }
  const finish = (status, reason = null) => payment.update({ status, reason }, { transaction });

  if (amount * POISHA_PER_BDT !== booking.payable) {
    await finish("MISMATCH", `Received ${amount} BDT, expected ${booking.payable / POISHA_PER_BDT} BDT`);
    return;
  }
  if (["PAID", "CANCELLED"].includes(booking.status)) {
    await finish("REFUND_DUE", "The booking was already paid with another payment");
    return;
  }
  if (!(await claimSeats(booking, seatIds, transaction))) {
    await finish("REFUND_DUE", "The payment came after the hold ended and the seats were taken");
    if (booking.status === "HELD") {
      await changeStatus(booking.id, "EXPIRED", {}, transaction);
    }
    await seatsChanged(booking.eventId, seatIds, transaction);
    return;
  }
  await finish("SUCCEEDED");
  const paidAt = clock.now();
  await changeStatus(booking.id, "PAID", { paidAt }, transaction);
  await BookingSeat.update({ soldAt: paidAt }, { where: { bookingId: booking.id }, transaction });
  await seatsChanged(booking.eventId, seatIds, transaction);
};

// Saves and handles the event in one transaction. Returns the payment, or null when it is unknown.
const saveWebhook = (event, rawBody) =>
  sequelize.transaction(async (transaction) => {
    await WebhookEvent.create(
      {
        eventId: event.event_id,
        type: event.type,
        paymentRef: event.payment_ref,
        rawBody,
        receivedAt: clock.now(),
      },
      { transaction }
    );

    const found = await Payment.findOne({ where: { paymentRef: event.payment_ref }, transaction });
    if (!found) {
      return null;
    }

    // Deliveries of the same payment wait for each other here
    const { booking, bookingSeats } = await lockBooking(found.bookingId, transaction);
    const payment = await Payment.findByPk(found.id, { lock: transaction.LOCK.UPDATE, transaction });

    if (event.type === "payment.succeeded") {
      const seatIds = bookingSeats.map(({ seatId }) => seatId);
      await paymentSucceeded(payment, booking, seatIds, event.amount, transaction);
    }
    // A failure that arrives after a success is ignored
    if (event.type === "payment.failed" && payment.status === "PENDING") {
      await payment.update({ status: "FAILED", reason: "The payment failed" }, { transaction });
    }
    return payment;
  });

// Returns false when the payment is unknown
const handleWebhook = async (event, rawBody) => {
  const payment = await saveWebhook(event, rawBody);
  if (payment?.status === "SUCCEEDED") {
    // Also for a repeated event, because the server may have crashed before queueing the first time.
    // Not awaited: the gateway must get its answer even when Redis is down.
    addTicketJob(payment.bookingId);
  }
  return payment !== null;
};

module.exports = { startPayment, handleWebhook };
