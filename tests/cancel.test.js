jest.mock("../src/queues/ticket.queue");
const request = require("supertest");
const app = require("../src/app");
const sequelize = require("../src/config/database");
const clock = require("../src/utils/clock");
const { createTickets, createMissingTickets } = require("../src/services/ticket.service");
const { expireHolds } = require("../src/services/booking.service");
const { Booking, SeatClaim, Ticket, Refund } = require("../src/models");
const { resetVenue, createCustomers, postHold, buySeats } = require("./helpers");

const X = ["C-1", "C-2", "G-1", "G-2", "G-3"];

let event;
let seatIds;
let alice;
let bob;

const bodyFor = (names) => ({
  eventId: event.id,
  seatIds: names.map((name) => seatIds[name]),
  coupon: "STAGE15",
});
const cancel = (customer, bookingId, names) =>
  request(app)
    .post(`/api/v1/bookings/${bookingId}/cancel`)
    .set("Authorization", `Bearer ${customer.token}`)
    .send({ seatIds: names.map((name) => seatIds[name]) });
const refundsOf = (res) =>
  Object.fromEntries(
    res.body.data.attributes.booking.seats
      .filter((seat) => seat.refund)
      .map((seat) => [seat.name, seat.refund.amount])
  );

beforeEach(async () => {
  clock.setNow("2026-12-31T23:59:59+06:00");
  ({ event, seatIds } = await resetVenue());
  [alice, bob] = await createCustomers(2);
});
afterEach(() => clock.setNow(null));
afterAll(() => sequelize.close());

describe("cancelling", () => {
  let bookingId;
  beforeEach(async () => {
    bookingId = await buySeats({ customer: alice, body: bodyFor(X) });
  });

  test("TC-13: 72 hours before the event refunds 90%", async () => {
    clock.setNow("2027-01-12T19:00:00+06:00");
    const res = await cancel(alice, bookingId, ["C-1", "G-3"]);
    expect(res.status).toBe(200);
    expect(refundsOf(res)).toEqual({ "C-1": 163605, "G-3": 92710 });
    expect(res.body.data.attributes.booking.status).toBe("PAID");
  });

  test("TC-13: one second later refunds 50%", async () => {
    clock.setNow("2027-01-12T19:00:01+06:00");
    expect(refundsOf(await cancel(alice, bookingId, ["C-1", "G-3"]))).toEqual({ "C-1": 90892, "G-3": 51506 });
  });

  test("only the cancelled seats go back on sale", async () => {
    await cancel(alice, bookingId, ["C-1", "C-2"]);
    expect((await postHold({ customer: bob, body: bodyFor(["G-1", "G-2"]) })).status).toBe(409);
    expect((await postHold({ customer: bob, body: bodyFor(["C-1", "C-2"]) })).status).toBe(201);
  });

  test("cancelling every seat cancels the booking", async () => {
    await cancel(alice, bookingId, ["C-1", "C-2"]);
    const res = await cancel(alice, bookingId, ["G-1", "G-2", "G-3"]);
    expect(res.body.data.attributes.booking.status).toBe("CANCELLED");
    expect(await SeatClaim.count()).toBe(0);
  });

  test("a double click refunds once", async () => {
    const results = await Promise.all([cancel(alice, bookingId, ["C-1"]), cancel(alice, bookingId, ["C-1"])]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await Refund.count()).toBe(1);
  });

  test("other bookings, other seats and unpaid bookings are refused", async () => {
    expect((await cancel(bob, bookingId, ["C-1"])).status).toBe(404);
    expect((await cancel(alice, bookingId, ["D-1"])).status).toBe(400);
    const held = await postHold({ customer: alice, body: bodyFor(["D-1", "D-2"]) });
    expect((await cancel(alice, held.body.data.attributes.booking.id, ["D-1"])).status).toBe(409);
  });

  test("a cancelled seat gets no ticket, and an old ticket is not shown", async () => {
    await cancel(alice, bookingId, ["C-1"]);
    await createTickets(bookingId);
    expect(await Ticket.count()).toBe(4);

    const res = await cancel(alice, bookingId, ["C-2"]);
    const withTicket = res.body.data.attributes.booking.seats.filter((seat) => seat.ticketCode);
    expect(withTicket.map((seat) => seat.name)).toEqual(["G-1", "G-2", "G-3"]);
  });
});

test("the worker finds a paid booking whose ticket job was lost", async () => {
  await buySeats({ customer: alice, body: bodyFor(X) });
  await postHold({ customer: bob, body: bodyFor(["D-1", "D-2"]) });
  expect(await createMissingTickets()).toBe(1);
  expect(await Ticket.count()).toBe(5);
  expect(await createMissingTickets()).toBe(0);
});

test("the worker expires old holds only", async () => {
  await buySeats({ customer: alice, body: bodyFor(X) });
  await postHold({ customer: bob, body: bodyFor(["D-1", "D-2"]) });
  expect(await expireHolds()).toBe(0);

  clock.setNow("2027-01-01T00:08:00+06:00");
  expect(await expireHolds()).toBe(1);
  expect(await Booking.count({ where: { status: "EXPIRED" } })).toBe(1);
  expect(await SeatClaim.count()).toBe(5);
});
