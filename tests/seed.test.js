const sequelize = require("../src/config/database");
const seed = require("../src/utils/seeder");
const concert = require("../src/seeds/dhakaWinterConcert");
const { User, Venue, Section, Row, Seat, Event, Promotion } = require("../src/models");

const countAll = () =>
  Promise.all([User, Venue, Section, Row, Seat, Event, Promotion].map((model) => model.count()));

beforeEach(() => sequelize.query("TRUNCATE users, venues, webhook_events CASCADE"));
afterAll(() => sequelize.close());

test("creates the venue with the right seats and prices", async () => {
  await seed(concert);
  const sections = await Section.findAll({
    include: { association: "rows", include: "seats" },
    order: [["price", "DESC"], ["rows", "position", "ASC"]],
  });

  const summary = sections.map(({ name, price, rows }) => ({
    name,
    price,
    rows: rows.map((row) => row.label).join(""),
    seats: rows.reduce((total, row) => total + row.seats.length, 0),
  }));
  expect(summary).toEqual([
    { name: "VIP", price: 350000, rows: "AB", seats: 20 },
    { name: "GOLD", price: 225000, rows: "CDEF", seats: 48 },
    { name: "SILVER", price: 127500, rows: "GHJKLM", seats: 90 },
  ]);
});

test("creates the event and its promotions", async () => {
  await seed(concert);
  const event = await Event.findOne({ include: "promotions" });
  expect(event.startsAt.toISOString()).toBe("2027-01-15T13:00:00.000Z");
  expect(event.promotions).toHaveLength(3);

  const earlyBird = event.promotions.find((promotion) => promotion.type === "EARLY_BIRD");
  const sections = await Section.findAll({ where: { id: earlyBird.sectionIds } });
  expect(sections.map((section) => section.name).sort()).toEqual(["GOLD", "SILVER"]);
  expect(earlyBird.endsAt.toISOString()).toBe("2026-12-31T18:00:00.000Z");
});

test("the test users can log in", async () => {
  await seed(concert);
  const organizer = await User.findByEmail("organizer@example.com");
  const customer = await User.findByEmail("customer@example.com");
  expect(organizer.role).toBe("organizer");
  expect(customer.role).toBe("customer");
  expect(await customer.isPasswordMatch("1qazxsw2")).toBe(true);
});

test("running it again adds and deletes nothing", async () => {
  await User.create({ email: "someone@example.com", password: "password1", role: "customer" });
  await seed(concert);
  const before = await countAll();
  await seed(concert);
  expect(await countAll()).toEqual(before);
  expect(await User.isEmailTaken("someone@example.com")).toBe(true);
});

test("loads a different venue without code changes", async () => {
  await seed(concert);
  await seed({
    venue: { name: "Small hall", sections: [{ name: "FLOOR", price: 50000, rows: ["Z"], seatsPerRow: 5 }] },
    event: { ...concert.event, name: "Small show", maxSeats: 2 },
    promotions: [{ code: "FLOOR10", type: "EARLY_BIRD", percentBps: 1000, sections: ["FLOOR"] }],
  });
  expect(await Venue.count()).toBe(2);
  expect(await Seat.count()).toBe(158 + 5);
});
