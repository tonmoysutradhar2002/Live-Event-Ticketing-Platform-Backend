const request = require("supertest");
const { DateTime } = require("luxon");
const app = require("../src/app");
const sequelize = require("../src/config/database");
const seed = require("../src/utils/seeder");
const concert = require("../src/seeds/dhakaWinterConcert");
const { generateToken } = require("../src/services/token.service");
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

// Customers with an access token, without the slow password hashing
const createCustomers = async (count) => {
  const users = await User.bulkCreate(
    Array.from({ length: count }, (_, i) => ({ email: `customer${i}@example.com`, role: "customer" }))
  );
  const expires = DateTime.now().plus({ hours: 1 });
  return users.map((user) => ({ id: user.id, token: generateToken(user.id, expires, tokenTypes.ACCESS) }));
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

module.exports = { resetVenue, createCustomers, postHold };
