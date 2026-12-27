const { Booking } = require("../models");
const clock = require("../utils/clock");

// A hold that has run out counts as expired, even if the worker did not update it yet
const currentStatus = (booking) =>
  booking.status === "HELD" && booking.expiresAt <= clock.now() ? "EXPIRED" : booking.status;

// The booking as the API returns it. All money is integer poisha.
const getBookingDetails = async (bookingId, transaction) => {
  const booking = await Booking.findByPk(bookingId, {
    include: {
      association: "bookingSeats",
      include: { association: "seat", include: "row" },
    },
    order: [
      ["bookingSeats", "seat", "row", "position", "ASC"],
      ["bookingSeats", "seat", "number", "ASC"],
    ],
    transaction,
  });

  return {
    id: booking.id,
    eventId: booking.eventId,
    status: currentStatus(booking),
    heldAt: booking.heldAt,
    expiresAt: booking.expiresAt,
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
    seats: booking.bookingSeats.map(({ seat, price, netPrice }) => ({
      id: seat.id,
      name: `${seat.row.label}-${seat.number}`,
      price,
      netPrice,
    })),
  };
};

module.exports = { getBookingDetails };
