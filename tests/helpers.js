const request = require("supertest");
const { DateTime } = require("luxon");
const app = require("../src/app");
const sequelize = require("../src/config/database");
const seed = require("../src/utils/seeder");
const concert = require("../src/seeds/dhakaWinterConcert");
const { generateToken } = require("../src/services/token.service");
const { startPayment, handleWebhook } = require("../src/services/payment.service");
const { tokenTypes } = require("../src/config/tokens");
const { User, Event, Seat } = require("../src/models");

// An empty Dhaka Winter Concert. seatIds maps names to ids: { "C-1": "..." }
const resetVenue = async () => {
  await sequelize.query("TRUNCATE users, venues, webhook_events CASCADE");
  await seed(concert);
  const event = await Event.findOne();
  const seats = await Seat.findAll({ include: "row" });
  const seatIds = Object.fromEntries(seats.map((seat) => [`${seat.row.label}-${seat.number}`, seat.id]));
  return { event, seatIds };
};

const createToken = (user) => generateToken(user.id, DateTime.now().plus({ hours: 1 }), tokenTypes.ACCESS);

// Customers with an access token, without the slow password hashing
const createCustomers = async (count, name = "customer") => {
  const users = await User.bulkCreate(
    Array.from({ length: count }, (_, i) => ({ email: `${name}${i}@example.com`, role: "customer" }))
  );
  return users.map((user) => ({ id: user.id, token: createToken(user) }));
};

let lastKey = 0;
const postHold = ({ server = app, customer, body, key }) => {
  lastKey += 1;
  return request(server)
    .post("/api/v1/holds")
    .set("Authorization", `Bearer ${customer.token}`)
    .set("Idempotency-Key", key || `key-${lastKey}`)
    .send(body);
};

// Holds and pays without the gateway. Returns the booking id.
let lastEvent = 0;
const buySeats = async ({ customer, body }) => {
  const held = await postHold({ customer, body });
  const bookingId = held.body.data.attributes.booking.id;
  const { paymentRef, amount } = await startPayment(customer.id, bookingId);
  lastEvent += 1;
  const event = {
    event_id: `evt_${lastEvent}`,
    type: "payment.succeeded",
    payment_ref: paymentRef,
    amount: amount / 100,
  };
  await handleWebhook(event, JSON.stringify(event));
  return bookingId;
};

module.exports = { resetVenue, createToken, createCustomers, postHold, buySeats };
