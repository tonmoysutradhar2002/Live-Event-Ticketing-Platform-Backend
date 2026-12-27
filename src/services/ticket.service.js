const crypto = require("crypto");
const { literal } = require("sequelize");
const sequelize = require("../config/database");
const { Booking, BookingSeat, Ticket } = require("../models");

const newCode = () => `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

// One ticket for each seat that is paid and not cancelled. Safe to run many times.
const createTickets = (bookingId) =>
  sequelize.transaction(async (transaction) => {
    // The lock makes a cancellation at the same moment wait
    const booking = await Booking.findByPk(bookingId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!booking || booking.status !== "PAID") {
      return;
    }
    const bookingSeats = await BookingSeat.findAll({
      where: { bookingId },
      include: "refund",
      transaction,
    });
    await Ticket.bulkCreate(
      bookingSeats
        .filter((bookingSeat) => !bookingSeat.refund)
        .map((bookingSeat) => ({ bookingSeatId: bookingSeat.id, code: newCode() })),
      { ignoreDuplicates: true, transaction } // a seat that already has a ticket keeps it
    );
  });

// Finds paid bookings whose ticket job was lost, for example in a crash
const createMissingTickets = async () => {
  const bookings = await Booking.findAll({
    attributes: ["id"],
    where: {
      status: "PAID",
      id: literal(`"Booking"."id" IN (
        SELECT bs.booking_id FROM booking_seats bs
        LEFT JOIN tickets t ON t.booking_seat_id = bs.id
        LEFT JOIN refunds r ON r.booking_seat_id = bs.id
        WHERE t.id IS NULL AND r.id IS NULL
      )`),
    },
    limit: 100,
  });
  for (const booking of bookings) {
    await createTickets(booking.id);
  }
  return bookings.length;
};

module.exports = { createTickets, createMissingTickets };
