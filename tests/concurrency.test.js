// Real parallel requests over HTTP against a real PostgreSQL
const http = require("http");
const app = require("../src/app");
const sequelize = require("../src/config/database");
const { Booking, SeatClaim } = require("../src/models");
const { resetVenue, createCustomers, postHold } = require("./helpers");

let server;
let event;
let seatIds;
let customers;

const hold = (customer, names, key) =>
  postHold({
    server,
    customer,
    key,
    body: { eventId: event.id, seatIds: names.map((name) => seatIds[name]) },
  });
const freeAllSeats = () => sequelize.query("TRUNCATE bookings CASCADE");
const statuses = (results) => results.map((res) => res.status).sort();

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  ({ event, seatIds } = await resetVenue());
  customers = await createCustomers(50);
});
beforeEach(freeAllSeats);
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await sequelize.close();
});

test("TC-05: 50 customers want C-1 and C-2, exactly one gets them", async () => {
  const results = await Promise.all(customers.map((customer) => hold(customer, ["C-1", "C-2"])));

  const failed = results.filter((res) => res.status !== 201);
  expect(failed).toHaveLength(49);
  failed.forEach((res) => {
    expect(res.status).toBe(409);
    expect(res.body.violations).toMatchObject([{ rule: "SEAT_TAKEN", seats: ["C-1", "C-2"] }]);
  });
  expect(await Booking.count()).toBe(1);
  expect(await SeatClaim.count()).toBe(2);
});

test("TC-06: E-1, E-2 and E-4, E-5 in parallel never leave E-3 alone", async () => {
  for (let round = 0; round < 20; round += 1) {
    await freeAllSeats();
    const results = await Promise.all([
      hold(customers[0], ["E-1", "E-2"]),
      hold(customers[1], ["E-4", "E-5"]),
    ]);
    expect(statuses(results)).toEqual([201, 422]);
    expect(results.find((res) => res.status === 422).body.violations).toMatchObject([
      { rule: "LONELY_SEAT", seats: ["E-3"] },
    ]);
    expect(await SeatClaim.count()).toBe(2);
  }
});

test("TC-07: the same seats in another order do not deadlock", async () => {
  for (let round = 0; round < 20; round += 1) {
    await freeAllSeats();
    const results = await Promise.all([
      hold(customers[0], ["C-1", "C-2", "C-3"]),
      hold(customers[1], ["C-3", "C-2", "C-1"]),
    ]);
    expect(statuses(results)).toEqual([201, 409]);
  }
});

test("several rows in another order do not deadlock either", async () => {
  for (let round = 0; round < 20; round += 1) {
    await freeAllSeats();
    const results = await Promise.all([
      hold(customers[0], ["C-1", "D-1", "G-1"]),
      hold(customers[1], ["G-1", "D-1", "C-1"]),
    ]);
    expect(statuses(results)).toEqual([201, 409]);
  }
});

test("TC-15: a double click gives one hold and the same answer", async () => {
  for (let round = 0; round < 20; round += 1) {
    await freeAllSeats();
    const [first, second] = await Promise.all([
      hold(customers[0], ["C-1", "C-2"], "double-click"),
      hold(customers[0], ["C-1", "C-2"], "double-click"),
    ]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body).toEqual(first.body);
    expect(await Booking.count()).toBe(1);
  }
});
