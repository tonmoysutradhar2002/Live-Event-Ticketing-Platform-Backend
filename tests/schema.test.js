// Checks the rules that the database itself guarantees
const sequelize = require("../src/config/database");
const models = require("../src/models");

const { User, Venue, Section, Row, Seat, Event, Booking, SeatClaim } = models;

let user;
let event;
let seat;

const createEvent = (venueId, name) =>
  Event.create({
    venueId,
    organizerId: user.id,
    name,
    startsAt: "2027-01-15T19:00:00+06:00",
    maxSeats: 6,
    holdMinutes: 8,
    feeBps: 250,
    feeMin: 4000,
    feeMax: 15000,
    vatBps: 500,
    refundTiers: [{ hours: 72, bps: 9000 }],
  });

const createBooking = (key, values = {}) =>
  Booking.create({
    userId: user.id,
    eventId: event.id,
    status: "HELD",
    idempotencyKey: key,
    heldAt: "2027-01-01T10:00:00Z",
    expiresAt: "2027-01-01T10:08:00Z",
    gross: 1000,
    earlyBird: 0,
    discount: 0,
    serviceFee: 0,
    vat: 0,
    payable: 1000,
    ...values,
  });

const claim = (booking, eventId = event.id) =>
  SeatClaim.create({ eventId, seatId: seat.id, bookingId: booking.id });

beforeEach(async () => {
  await sequelize.query("TRUNCATE users, venues, webhook_events CASCADE");
  user = await User.create({ email: "test@example.com", password: "password1", role: "organizer" });
  const venue = await Venue.create({ name: "Test venue" });
  const section = await Section.create({ venueId: venue.id, name: "VIP", price: 1000 });
  const row = await Row.create({ sectionId: section.id, label: "A", position: 1 });
  seat = await Seat.create({ rowId: row.id, number: 1 });
  event = await createEvent(venue.id, "Test event");
});
afterAll(() => sequelize.close());

test("every model matches its table", async () => {
  for (const model of Object.values(models)) {
    const table = await sequelize.getQueryInterface().describeTable(model.tableName);
    const modelColumns = Object.values(model.rawAttributes)
      .filter((attribute) => attribute.type.key !== "VIRTUAL")
      .map((attribute) => attribute.field);
    expect(modelColumns.sort()).toEqual(Object.keys(table).sort());
  }
});

test("only one of 20 parallel claims gets the seat", async () => {
  const bookings = await Promise.all([...Array(20).keys()].map((i) => createBooking(`key-${i}`)));
  const results = await Promise.allSettled(bookings.map((booking) => claim(booking)));

  const failed = results.filter((result) => result.status === "rejected");
  expect(failed).toHaveLength(19);
  failed.forEach(({ reason }) => expect(reason.name).toBe("SequelizeUniqueConstraintError"));
  expect(await SeatClaim.count()).toBe(1);
});

test("the same seat can be claimed for another event", async () => {
  const other = await createEvent(event.venueId, "Other event");
  await claim(await createBooking("key-1"));
  await claim(await createBooking("key-2", { eventId: other.id }), other.id);
  expect(await SeatClaim.count()).toBe(2);
});

test("a claim must belong to the same event as its booking", async () => {
  const other = await createEvent(event.venueId, "Other event");
  const booking = await createBooking("key-1");
  await expect(claim(booking, other.id)).rejects.toMatchObject({
    name: "SequelizeForeignKeyConstraintError",
  });
});

test("one idempotency key gives one booking per user", async () => {
  await createBooking("same-key");
  await expect(createBooking("same-key")).rejects.toMatchObject({
    name: "SequelizeUniqueConstraintError",
  });
});

test.each([
  ["an unknown status", { status: "FAILED" }, "bookings_status_check"],
  ["a paid booking without paid_at", { status: "PAID" }, "bookings_paid_at_check"],
  ["negative money", { payable: -1 }, "bookings_payable_check"],
])("%s is rejected", async (name, values, constraint) => {
  await expect(createBooking("key-1", values)).rejects.toThrow(constraint);
});
