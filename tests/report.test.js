jest.mock("../src/queues/ticket.queue");
const request = require("supertest");
const app = require("../src/app");
const sequelize = require("../src/config/database");
const clock = require("../src/utils/clock");
const sampleBookings = require("../src/seeds/sampleBookings");
const { cancelSeats } = require("../src/services/cancel.service");
const { startPayment, handleWebhook } = require("../src/services/payment.service");
const { User } = require("../src/models");
const { resetVenue, createToken, createCustomers, postHold, buySeats } = require("./helpers");

const RANGE = { from: "2026-12-29", to: "2027-01-12" };

let event;
let seatIds;
let organizer;
let customers;
const bookingIds = {};

const get = (path, query, token = organizer) =>
  request(app)
    .get(`/api/v1/reports/${event.id}/${path}`)
    .query(query)
    .set("Authorization", `Bearer ${token}`);
const read = async (path, query) => {
  const res = await get(path, query);
  expect(res.status).toBe(200);
  return res.body.data.attributes;
};
const bodyFor = ({ seats, coupon }) => ({ eventId: event.id, seatIds: seats.map((name) => seatIds[name]), coupon });

// The six paid bookings of Appendix B, made through the API at their own time
beforeAll(async () => {
  ({ event, seatIds } = await resetVenue());
  organizer = createToken(await User.findOne({ where: { role: "organizer" } }));
  customers = await createCustomers(sampleBookings.length, "buyer");
  for (const [i, sample] of sampleBookings.entries()) {
    clock.setNow(sample.at);
    bookingIds[sample.name] = await buySeats({ customer: customers[i], body: bodyFor(sample) });
  }
});
afterAll(async () => {
  clock.setNow(null);
  await sequelize.close();
});

test("daily sales use Dhaka days and include the empty ones", async () => {
  const { days, total } = await read("daily", RANGE);
  expect(days).toHaveLength(15);
  expect(days.filter((day) => day.bookings).map(({ date, bookings, revenue }) => [date, bookings, revenue])).toEqual([
    ["2026-12-30", 1, 750800],
    ["2026-12-31", 2, 1143100],
    ["2027-01-01", 1, 411700],
    ["2027-01-10", 2, 2835400],
  ]);
  expect(days[0]).toEqual({ date: "2026-12-29", bookings: 0, revenue: 0, refunds: 0 });
  expect(total.revenue).toBe(5141000);
});

test("the first and the last second of a day belong to that day", async () => {
  expect((await read("daily", { from: "2026-12-31", to: "2026-12-31" })).total.bookings).toBe(2);
  expect((await read("daily", { from: "2027-01-01", to: "2027-01-01" })).total.bookings).toBe(1);
});

test("a cancelled seat is not sold any more, and its refund is on the day of the cancellation", async () => {
  clock.setNow("2027-01-12T13:00:01Z");
  await cancelSeats(customers[1].id, bookingIds.B2, [seatIds["C-3"], seatIds["C-4"]]);

  const { sections } = await read("sections", RANGE);
  expect(sections.map(({ name, seatsSold, capacity, occupancyPercent }) => [name, seatsSold, capacity, occupancyPercent])).toEqual([
    ["VIP", 8, 20, 40],
    ["GOLD", 5, 48, 10.42],
    ["SILVER", 7, 90, 7.78],
  ]);
  const { days, total } = await read("daily", RANGE);
  expect(days[days.length - 1]).toMatchObject({ date: "2027-01-12", refunds: total.refunds });
  expect(total.refunds).toBe(182160);
  expect(total.revenue).toBe(5141000); // refunds are next to the revenue, not taken off
});

test("the booking list can be searched, filtered and paged", async () => {
  const all = await read("bookings", RANGE);
  expect(all.bookings.map(({ id }) => id)).toEqual(["B6", "B5", "B4", "B3", "B2", "B1"].map((name) => bookingIds[name]));
  expect(all.next).toBeNull();
  expect(all.bookings[1]).toMatchObject({ email: "buyer4@example.com", seats: ["D-5", "D-6", "D-7", "H-8"] });

  const pages = [];
  let after;
  do {
    const page = await read("bookings", { ...RANGE, limit: 4, ...(after && { after }) });
    pages.push(page.bookings.length);
    after = page.next;
  } while (after);
  expect(pages).toEqual([4, 2]);

  expect((await read("bookings", { ...RANGE, email: "UYER3" })).bookings).toHaveLength(1);
  expect((await read("bookings", { ...RANGE, email: "%" })).bookings).toHaveLength(0);
  expect((await read("bookings", { ...RANGE, status: "CANCELLED" })).bookings).toHaveLength(0);
});

test("a payment with a wrong amount is listed with the reason", async () => {
  clock.setNow("2027-01-12T14:00:00Z");
  const held = await postHold({ customer: customers[0], body: bodyFor({ seats: ["F-1", "F-2"] }) });
  const { paymentRef } = await startPayment(customers[0].id, held.body.data.attributes.booking.id);
  const wrong = { event_id: "evt_wrong", type: "payment.succeeded", payment_ref: paymentRef, amount: 1 };
  await handleWebhook(wrong, JSON.stringify(wrong));

  const { payments } = await read("payment-problems");
  expect(payments).toHaveLength(1);
  expect(payments[0]).toMatchObject({ paymentRef, status: "MISMATCH", email: "buyer0@example.com" });
  expect(payments[0].reason).toMatch(/Received 1 BDT/);
});

test("TC-20: customers get 403, and other organizers get 404", async () => {
  const other = await User.create({ email: "other@example.com", role: "organizer" });
  for (const path of ["daily", "sections", "bookings", "payment-problems"]) {
    const query = path === "payment-problems" ? {} : RANGE;
    expect((await get(path, query, customers[0].token)).status).toBe(403);
    expect((await get(path, query, createToken(other))).status).toBe(404);
  }
});

test("wrong dates are refused", async () => {
  for (const query of [{}, { from: "2027-01-02", to: "2027-01-01" }, { from: "2027-02-30", to: "2027-03-01" }, { from: "2020-01-01", to: "2027-01-01" }]) {
    expect((await get("daily", query)).status).toBe(400);
  }
});

test("TC-22: 10 and 100 bookings need the same number of queries", async () => {
  // 100 more paid bookings, copied from B1
  await sequelize.query(
    `INSERT INTO bookings (user_id, event_id, status, idempotency_key, held_at, expires_at, paid_at,
                           gross, early_bird, discount, service_fee, vat, payable)
     SELECT user_id, event_id, status, 'copy-' || n, held_at, expires_at, paid_at,
            gross, early_bird, discount, service_fee, vat, payable
     FROM bookings, generate_series(1, 100) AS n WHERE id = :id`,
    { replacements: { id: bookingIds.B1 } }
  );
  const countQueries = async (limit) => {
    const query = jest.spyOn(sequelize, "query");
    const { bookings } = await read("bookings", { ...RANGE, limit });
    const count = query.mock.calls.length;
    query.mockRestore();
    expect(bookings).toHaveLength(limit);
    return count;
  };
  expect(await countQueries(10)).toBe(await countQueries(100));
});
