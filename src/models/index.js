const Token = require("./token.model");
const User = require("./user.model");
const Venue = require("./venue.model");
const Section = require("./section.model");
const Row = require("./row.model");
const Seat = require("./seat.model");
const Event = require("./event.model");
const Promotion = require("./promotion.model");
const Booking = require("./booking.model");
const BookingSeat = require("./bookingSeat.model");
const SeatClaim = require("./seatClaim.model");
const Payment = require("./payment.model");
const WebhookEvent = require("./webhookEvent.model");
const Ticket = require("./ticket.model");
const Refund = require("./refund.model");

// Adds the relation in both directions
const oneToMany = (Parent, Child, foreignKey, parentName, childrenName) => {
  Parent.hasMany(Child, { foreignKey, as: childrenName });
  Child.belongsTo(Parent, { foreignKey, as: parentName });
};
const oneToOne = (Parent, Child, foreignKey, parentName, childName) => {
  Parent.hasOne(Child, { foreignKey, as: childName });
  Child.belongsTo(Parent, { foreignKey, as: parentName });
};

oneToMany(User, Token, "userId", "user", "tokens");
oneToMany(User, Event, "organizerId", "organizer", "events");
oneToMany(User, Booking, "userId", "user", "bookings");

oneToMany(Venue, Section, "venueId", "venue", "sections");
oneToMany(Section, Row, "sectionId", "section", "rows");
oneToMany(Row, Seat, "rowId", "row", "seats");

oneToMany(Venue, Event, "venueId", "venue", "events");
oneToMany(Event, Promotion, "eventId", "event", "promotions");
oneToMany(Event, Booking, "eventId", "event", "bookings");
oneToMany(Event, SeatClaim, "eventId", "event", "seatClaims");

oneToMany(Booking, BookingSeat, "bookingId", "booking", "bookingSeats");
oneToMany(Booking, SeatClaim, "bookingId", "booking", "seatClaims");
oneToMany(Booking, Payment, "bookingId", "booking", "payments");

oneToMany(Seat, BookingSeat, "seatId", "seat", "bookingSeats");
oneToMany(Seat, SeatClaim, "seatId", "seat", "seatClaims");

oneToOne(BookingSeat, Ticket, "bookingSeatId", "bookingSeat", "ticket");
oneToOne(BookingSeat, Refund, "bookingSeatId", "bookingSeat", "refund");

module.exports = {
  Token,
  User,
  Venue,
  Section,
  Row,
  Seat,
  Event,
  Promotion,
  Booking,
  BookingSeat,
  SeatClaim,
  Payment,
  WebhookEvent,
  Ticket,
  Refund,
};
