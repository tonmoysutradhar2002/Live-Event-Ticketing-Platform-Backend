const request = require("supertest");
const app = require("../src/app");
const sequelize = require("../src/config/database");
const clock = require("../src/utils/clock");
const { Booking, SeatClaim } = require("../src/models");
const { resetVenue, createCustomers, postHold } = require("./helpers");

let event;
let seatIds;
let alice;
let bob;

const hold = (customer, names, { key, coupon } = {}) =>
  postHold({
    customer,
    key,
    body: { eventId: event.id, seatIds: names.map((name) => seatIds[name]), coupon },
  });

beforeEach(async () => {
  clock.setNow("2026-12-31T23:59:59+06:00");
  ({ event, seatIds } = await resetVenue());
  [alice, bob] = await createCustomers(2);
});
afterEach(() => clock.setNow(null));
afterAll(() => sequelize.close());

test("holds the seats for 8 minutes with the TC-08 price", async () => {
  const res = await hold(alice, ["C-1", "C-2", "G-1", "G-2", "G-3"], { coupon: "stage15" });
  expect(res.status).toBe(201);

  const { booking } = res.body.data.attributes;
  expect(booking.status).toBe("HELD");
  expect(new Date(booking.expiresAt) - new Date(booking.heldAt)).toBe(8 * 60 * 1000);
  expect(booking.price).toEqual({
    gross: 832500,
    earlyBird: 99900,
    subtotal: 732600,
    discount: 60000,
    serviceFee: 15000,
    vat: 34380,
    payable: 722000,
  });
  expect(booking.seats.map((seat) => [seat.name, seat.netPrice])).toEqual([
    ["C-1", 181783],
    ["C-2", 181784],
    ["G-1", 103011],
    ["G-2", 103011],
    ["G-3", 103011],
  ]);
});

test("TC-01: 7 seats are blocked and nothing is saved", async () => {
  const res = await hold(alice, ["C-1", "C-2", "C-3", "C-4", "C-5", "C-6", "C-7"]);
  expect(res.status).toBe(422);
  expect(res.body.violations.map((violation) => violation.rule)).toEqual(["MAX_SEATS"]);
  expect(await Booking.count()).toBe(0);
});

test("TC-02: a held seat counts as taken for the lonely seat rule", async () => {
  await hold(alice, ["C-1", "C-2", "C-3", "C-4"]);
  const blocked = await hold(bob, ["C-6", "C-7"]);
  expect(blocked.status).toBe(422);
  expect(blocked.body.violations).toMatchObject([{ rule: "LONELY_SEAT", seats: ["C-5"] }]);
  expect((await hold(bob, ["C-5", "C-6"])).status).toBe(201);
});

test("taken seats answer 409 with exactly those seats, and none are held", async () => {
  await hold(alice, ["C-1", "C-2"]);
  const res = await hold(bob, ["C-2", "C-3"]);
  expect(res.status).toBe(409);
  expect(res.body.violations).toMatchObject([{ rule: "SEAT_TAKEN", seats: ["C-2"] }]);
  expect(await SeatClaim.count()).toBe(2);
});

test("TC-14: an expired hold is free at once, without the worker", async () => {
  const first = await hold(alice, ["C-1", "C-2"], { key: "alice-key" });
  const expiresAt = new Date(first.body.data.attributes.booking.expiresAt).getTime();

  clock.setNow(expiresAt - 1);
  expect((await hold(bob, ["C-1", "C-2"])).status).toBe(409);
  clock.setNow(expiresAt);
  expect((await hold(bob, ["C-1", "C-2"])).status).toBe(201);

  const again = await hold(alice, ["C-1", "C-2"], { key: "alice-key" });
  expect(again.body.data.attributes.booking.status).toBe("EXPIRED");
});

describe("Idempotency-Key", () => {
  test("a retry returns the same hold", async () => {
    const first = await hold(alice, ["C-1", "C-2"], { key: "same" });
    const second = await hold(alice, ["C-2", "C-1"], { key: "same" });
    expect(second.status).toBe(first.status);
    expect(second.body).toEqual(first.body);
    expect(await Booking.count()).toBe(1);
  });

  test("it cannot be reused for other seats", async () => {
    await hold(alice, ["C-1", "C-2"], { key: "same" });
    expect((await hold(alice, ["D-1", "D-2"], { key: "same" })).status).toBe(422);
  });

  test("two customers can use the same key", async () => {
    expect((await hold(alice, ["C-1", "C-2"], { key: "same" })).status).toBe(201);
    expect((await hold(bob, ["D-1", "D-2"], { key: "same" })).status).toBe(201);
  });

  test("it is required", async () => {
    const res = await request(app)
      .post("/api/v1/holds")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ eventId: event.id, seatIds: [seatIds["C-1"]] });
    expect(res.status).toBe(400);
  });
});

test("only a signed-in customer can hold seats", async () => {
  const login = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: "organizer@example.com", password: "1qazxsw2" });
  const organizer = { token: login.body.data.attributes.tokens.access.token };
  expect((await hold(organizer, ["C-1", "C-2"])).status).toBe(403);
  expect((await hold({ token: "wrong" }, ["C-1", "C-2"])).status).toBe(401);
});
