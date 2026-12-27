jest.mock("../src/queues/ticket.queue");
const http = require("http");
const request = require("supertest");
const app = require("../src/app");
const config = require("../src/config/config");
const sequelize = require("../src/config/database");
const clock = require("../src/utils/clock");
const { sign } = require("../src/utils/signature");
const { addTicketJob } = require("../src/queues/ticket.queue");
const { createTickets } = require("../src/services/ticket.service");
const { Booking, Payment, SeatClaim, Ticket, WebhookEvent } = require("../src/models");
const { resetVenue, createCustomers, postHold } = require("./helpers");

const HOLD_TIME = "2026-12-31T23:59:59+06:00";
const AFTER_HOLD = "2027-01-01T00:09:00+06:00";
const PAYABLE = 7220; // X with STAGE15, see TC-08
const X = ["C-1", "C-2", "G-1", "G-2", "G-3"];

let server;
let event;
let seatIds;
let alice;
let bob;

const hold = async (customer, names) => {
  const body = { eventId: event.id, seatIds: names.map((name) => seatIds[name]), coupon: "STAGE15" };
  const res = await postHold({ customer, body });
  expect(res.status).toBe(201);
  return res.body.data.attributes.booking;
};
const as = (customer, method, path) =>
  request(server)[method](`/api/v1${path}`).set("Authorization", `Bearer ${customer.token}`);
const startPayment = async (customer, booking) => {
  const res = await as(customer, "post", `/bookings/${booking.id}/payments`);
  expect(res.status).toBe(201);
  return res.body.data.attributes.payment.paymentRef;
};
const getBooking = async (customer, booking) =>
  (await as(customer, "get", `/bookings/${booking.id}`)).body.data.attributes.booking;

const send = (paymentRef, { type = "payment.succeeded", amount = PAYABLE, eventId = "evt_1", ...options } = {}) => {
  const body = JSON.stringify({ event_id: eventId, type, payment_ref: paymentRef, amount });
  const timestamp = options.timestamp ?? Math.floor(clock.now().getTime() / 1000);
  return request(server)
    .post("/webhooks/payment")
    .set("Content-Type", "application/json")
    .set("X-Timestamp", String(timestamp))
    .set("X-Signature", sign(timestamp, body, config.webhookSecret))
    .send(options.sentBody || body);
};

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
});
beforeEach(async () => {
  addTicketJob.mockClear();
  clock.setNow(HOLD_TIME);
  ({ event, seatIds } = await resetVenue());
  [alice, bob] = await createCustomers(2);
});
afterEach(() => clock.setNow(null));
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await sequelize.close();
});

test("the signature matches the example in Appendix C", () => {
  const body = '{"event_id":"evt_1001","type":"payment.succeeded","payment_ref":"PAY-1001","amount":7220}';
  expect(sign("1798700000", body, "whsec_fullstack_test")).toBe(
    "80b3d49b457bfe360e0575fcdb493bc3e406db312494266eddb9018c71d6d7d4"
  );
});

test("a success pays the booking, and its seats never expire", async () => {
  const booking = await hold(alice, X);
  const ref = await startPayment(alice, booking);
  expect((await getBooking(alice, booking)).status).toBe("HELD");

  expect((await send(ref)).status).toBe(200);
  expect(await getBooking(alice, booking)).toMatchObject({
    status: "PAID",
    payments: [{ paymentRef: ref, status: "SUCCEEDED" }],
  });
  expect(await SeatClaim.count({ where: { bookingId: booking.id, expiresAt: null } })).toBe(5);
});

test("TC-16: the same event 3 times in parallel pays once and gives one ticket per seat", async () => {
  for (let round = 0; round < 10; round += 1) {
    await sequelize.query("TRUNCATE bookings, webhook_events CASCADE");
    const booking = await hold(alice, X);
    const ref = await startPayment(alice, booking);
    const results = await Promise.all([send(ref), send(ref), send(ref)]);
    expect(results.map((res) => res.status)).toEqual([200, 200, 200]);
    expect(await Booking.count({ where: { status: "PAID" } })).toBe(1);
    expect(await SeatClaim.count()).toBe(5);
    expect(await WebhookEvent.count()).toBe(3);

    // Every delivery queues the ticket job. Run them at the same time, as several workers would.
    const jobs = addTicketJob.mock.calls.splice(0);
    expect(jobs).toEqual([[booking.id], [booking.id], [booking.id]]);
    await Promise.all(jobs.map(([bookingId]) => createTickets(bookingId)));
    expect(await Ticket.count()).toBe(5);
  }
});

test("TC-17: a failure after a success changes nothing", async () => {
  const booking = await hold(alice, X);
  const ref = await startPayment(alice, booking);
  await send(ref);
  expect((await send(ref, { type: "payment.failed", eventId: "evt_2" })).status).toBe(200);
  expect(await getBooking(alice, booking)).toMatchObject({
    status: "PAID",
    payments: [{ status: "SUCCEEDED" }],
  });
});

test("a success after a failure is accepted", async () => {
  const booking = await hold(alice, X);
  const ref = await startPayment(alice, booking);
  await send(ref, { type: "payment.failed" });
  expect((await getBooking(alice, booking)).status).toBe("HELD");
  await send(ref, { eventId: "evt_2" });
  expect((await getBooking(alice, booking)).status).toBe("PAID");
});

test("after a failure a second payment can be made, and paying both refunds one", async () => {
  const booking = await hold(alice, X);
  const first = await startPayment(alice, booking);
  expect(await startPayment(alice, booking)).toBe(first);
  await send(first, { type: "payment.failed" });
  const second = await startPayment(alice, booking);
  expect(second).not.toBe(first);

  await send(second, { eventId: "evt_2" });
  await send(first, { eventId: "evt_3" });
  expect((await Payment.findOne({ where: { paymentRef: second } })).status).toBe("SUCCEEDED");
  expect((await Payment.findOne({ where: { paymentRef: first } })).status).toBe("REFUND_DUE");
});

test("a wrong amount does not confirm the booking, and the reason is saved", async () => {
  const booking = await hold(alice, X);
  const ref = await startPayment(alice, booking);
  expect((await send(ref, { amount: 7219 })).status).toBe(200);
  expect(await getBooking(alice, booking)).toMatchObject({
    status: "HELD",
    payments: [{ status: "MISMATCH", reason: "Received 7219 BDT, expected 7220 BDT" }],
  });
});

describe("a payment after the hold ended", () => {
  test("TC-18: the new owner keeps the seats and the payment is refunded", async () => {
    const booking = await hold(alice, X);
    const ref = await startPayment(alice, booking);
    clock.setNow(AFTER_HOLD);
    const newBooking = await hold(bob, ["C-1", "C-2"]);

    expect((await send(ref)).status).toBe(200);
    expect(await getBooking(alice, booking)).toMatchObject({
      status: "EXPIRED",
      payments: [{ status: "REFUND_DUE" }],
    });
    expect(addTicketJob).not.toHaveBeenCalled();
    expect((await getBooking(bob, newBooking)).status).toBe("HELD");
    const claims = await SeatClaim.findAll();
    expect(claims.map((claim) => claim.bookingId)).toEqual([newBooking.id, newBooking.id]);
  });

  test("D3: the booking is confirmed when the seats are still free", async () => {
    const booking = await hold(alice, X);
    const ref = await startPayment(alice, booking);
    clock.setNow(AFTER_HOLD);
    expect((await getBooking(alice, booking)).status).toBe("EXPIRED");
    await send(ref);
    expect((await getBooking(alice, booking)).status).toBe("PAID");
  });

  test("a late payment and a new hold at the same instant never share a seat", async () => {
    for (let round = 0; round < 10; round += 1) {
      await sequelize.query("TRUNCATE bookings CASCADE");
      clock.setNow(HOLD_TIME);
      const booking = await hold(alice, X);
      const ref = await startPayment(alice, booking);
      clock.setNow(AFTER_HOLD);
      const body = { eventId: event.id, seatIds: X.map((name) => seatIds[name]) };
      const [paid, held] = await Promise.all([send(ref), postHold({ server, customer: bob, body })]);
      expect(paid.status).toBe(200);
      const { status } = await getBooking(alice, booking);
      expect([status, held.status]).toEqual(status === "PAID" ? ["PAID", 409] : ["EXPIRED", 201]);
      expect(await SeatClaim.count()).toBe(5);
    }
  });

  test("a payment cannot be started", async () => {
    const booking = await hold(alice, X);
    clock.setNow(AFTER_HOLD);
    expect((await as(alice, "post", `/bookings/${booking.id}/payments`)).status).toBe(409);
  });
});

describe("TC-19: rejected webhooks change nothing", () => {
  let booking;
  let ref;
  beforeEach(async () => {
    booking = await hold(alice, X);
    ref = await startPayment(alice, booking);
  });
  afterEach(async () => {
    expect(await WebhookEvent.count()).toBe(0);
    expect(await getBooking(alice, booking)).toMatchObject({
      status: "HELD",
      payments: [{ status: "PENDING" }],
    });
  });

  test("one changed character in the body", async () => {
    const sentBody = JSON.stringify({ event_id: "evt_2", type: "payment.succeeded", payment_ref: ref, amount: PAYABLE });
    expect((await send(ref, { sentBody })).status).toBe(401);
  });

  test.each([-6 * 60, 6 * 60])("a timestamp %s seconds away", async (seconds) => {
    const timestamp = Math.floor(clock.now().getTime() / 1000) + seconds;
    expect((await send(ref, { timestamp })).status).toBe(401);
  });

  test("no signature", async () => {
    expect((await request(server).post("/webhooks/payment").send({ event_id: "evt_1" })).status).toBe(401);
  });
});

test("an event for an unknown payment is kept", async () => {
  expect((await send("PAY-unknown")).status).toBe(404);
  expect(await WebhookEvent.count()).toBe(1);
});

test("TC-20: another customer's booking answers 404", async () => {
  const booking = await hold(alice, X);
  expect((await as(bob, "get", `/bookings/${booking.id}`)).status).toBe(404);
  expect((await as(bob, "post", `/bookings/${booking.id}/payments`)).status).toBe(404);
});
