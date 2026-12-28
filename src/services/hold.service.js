const httpStatus = require("http-status");
const sequelize = require("../config/database");
const { User, Event, Row, Seat, Booking, BookingSeat, SeatClaim } = require("../models");
const { priceBooking } = require("../pricing/engine");
const { checkSelection } = require("./seatRules.service");
const { getBookingDetails, lockRows } = require("./booking.service");
const { seatsChanged } = require("./seat.service");
const ApiError = require("../utils/ApiError");
const clock = require("../utils/clock");

const MS_PER_MINUTE = 60 * 1000;

const hasSameSeats = (bookingSeats, seatIds) =>
  bookingSeats.length === seatIds.length &&
  bookingSeats.every((bookingSeat) => seatIds.includes(bookingSeat.seatId));

// The hold that was already made with this key, if any
const findRepeatedHold = async ({ userId, eventId, seatIds, idempotencyKey }, transaction) => {
  const booking = await Booking.findOne({
    where: { userId, idempotencyKey },
    include: "bookingSeats",
    transaction,
  });
  if (booking && (booking.eventId !== eventId || !hasSameSeats(booking.bookingSeats, seatIds))) {
    throw new ApiError(
      httpStatus.UNPROCESSABLE_ENTITY,
      "This Idempotency-Key was already used for another selection"
    );
  }
  return booking;
};

// Locks the whole rows, not only the seats, because the lonely seat rule depends on the neighbours
const lockRowsOfSeats = async (event, seatIds, transaction) => {
  const seats = await Seat.findAll({
    where: { id: seatIds },
    include: { association: "row", include: "section" },
    transaction,
  });
  const inVenue = seats.filter((seat) => seat.row.section.venueId === event.venueId);
  if (inVenue.length !== seatIds.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Some seats do not belong to this event");
  }

  const rowIds = [...new Set(seats.map((seat) => seat.rowId))];
  await lockRows(rowIds, transaction);
  return rowIds;
};

// Every seat of the locked rows, with taken = sold or held right now
const loadRows = async (event, rowIds, at, transaction) => {
  const rows = await Row.findAll({
    where: { id: rowIds },
    include: ["seats", "section"],
    order: [
      ["position", "ASC"],
      ["seats", "number", "ASC"],
    ],
    transaction,
  });
  const claims = await SeatClaim.findAll({
    where: { eventId: event.id, seatId: rows.flatMap((row) => row.seats.map((seat) => seat.id)) },
    transaction,
  });

  // An expired hold is free at once. This does not need the worker.
  const expired = claims.filter((claim) => claim.expiresAt && claim.expiresAt <= at);
  await SeatClaim.destroy({ where: { id: expired.map((claim) => claim.id) }, transaction });

  const freedIds = expired.map((claim) => claim.seatId);
  const takenIds = new Set(
    claims.filter((claim) => !expired.includes(claim)).map((claim) => claim.seatId)
  );
  const rowsWithSeats = rows.map((row) => ({
    label: row.label,
    position: row.position,
    section: row.section,
    seats: row.seats.map(({ id, number }) => ({ id, number, taken: takenIds.has(id) })),
  }));
  return { rows: rowsWithSeats, freedIds };
};

const checkSeats = (rows, seatIds, maxSeats) => {
  const violations = checkSelection(rows, seatIds, maxSeats);
  const takenSeats = rows.flatMap((row) =>
    row.seats
      .filter((seat) => seat.taken && seatIds.includes(seat.id))
      .map((seat) => `${row.label}-${seat.number}`)
  );

  if (takenSeats.length) {
    violations.unshift({
      rule: "SEAT_TAKEN",
      seats: takenSeats,
      message: `Already taken: ${takenSeats.join(", ")}`,
    });
  }
  if (violations.length) {
    const status = takenSeats.length ? httpStatus.CONFLICT : httpStatus.UNPROCESSABLE_ENTITY;
    const error = new ApiError(status, "These seats cannot be held");
    error.violations = violations;
    throw error;
  }
};

const saveHold = async ({ userId, event, idempotencyKey, coupon, at, price, sectionIds }, transaction) => {
  const expiresAt = new Date(at.getTime() + event.holdMinutes * MS_PER_MINUTE);
  const { seats, gross, earlyBird, discount, serviceFee, vat, payable } = price;

  const booking = await Booking.create(
    {
      userId,
      eventId: event.id,
      status: "HELD",
      idempotencyKey,
      coupon,
      heldAt: at,
      expiresAt,
      gross,
      earlyBird,
      discount,
      serviceFee,
      vat,
      payable,
    },
    { transaction }
  );
  await BookingSeat.bulkCreate(
    seats.map((seat) => ({
      bookingId: booking.id,
      seatId: seat.id,
      eventId: event.id,
      sectionId: sectionIds.get(seat.id),
      price: seat.price,
      netPrice: seat.netPrice,
    })),
    { transaction }
  );
  // The unique constraint on (event_id, seat_id) is the last guard against a double sale
  await SeatClaim.bulkCreate(
    seats.map((seat) => ({ eventId: event.id, seatId: seat.id, bookingId: booking.id, expiresAt })),
    { transaction }
  );
  return booking;
};

// Holds every seat or none
const createHold = ({ userId, eventId, seatIds, coupon, idempotencyKey }) =>
  sequelize.transaction(async (transaction) => {
    // A double click waits here for the first request, and then finds its booking
    await User.findByPk(userId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const repeated = await findRepeatedHold({ userId, eventId, seatIds, idempotencyKey }, transaction);
    if (repeated) {
      return getBookingDetails(repeated.id, transaction);
    }

    const event = await Event.findByPk(eventId, { include: "promotions", transaction });
    if (!event) {
      throw new ApiError(httpStatus.NOT_FOUND, "Event not found");
    }

    const rowIds = await lockRowsOfSeats(event, seatIds, transaction);
    const at = clock.now(); // after the lock, because waiting for it can take time
    if (at >= event.startsAt) {
      throw new ApiError(httpStatus.BAD_REQUEST, "This event has already started");
    }

    const { rows, freedIds } = await loadRows(event, rowIds, at, transaction);
    checkSeats(rows, seatIds, event.maxSeats);

    const selected = rows.flatMap((row) =>
      row.seats
        .filter((seat) => seatIds.includes(seat.id))
        .map((seat) => ({
          id: seat.id,
          number: seat.number,
          rowPosition: row.position,
          sectionId: row.section.id,
          price: row.section.price,
        }))
    );
    const price = priceBooking(selected, event.promotions, coupon, at, event);
    const sectionIds = new Map(selected.map((seat) => [seat.id, seat.sectionId]));
    const booking = await saveHold(
      { userId, event, idempotencyKey, coupon, at, price, sectionIds },
      transaction
    );
    const details = await getBookingDetails(booking.id, transaction);
    await seatsChanged(event.id, [...new Set([...seatIds, ...freedIds])], transaction);
    return details;
  });

module.exports = { createHold };
