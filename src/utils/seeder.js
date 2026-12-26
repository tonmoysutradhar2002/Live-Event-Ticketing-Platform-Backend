// npm run seed                    loads the Dhaka Winter Concert
// npm run seed -- path/to/file    loads another venue from a file of the same shape
// Safe to run again: it only adds what is missing and never deletes.
const path = require("path");
const sequelize = require("../config/database");
const { User, Venue, Section, Row, Seat, Event, Promotion } = require("../models");

const DEFAULT_FILE = path.join(__dirname, "../seeds/dhakaWinterConcert.js");

const findOrCreateUser = async (email, fullName, role, transaction) => {
  const [user] = await User.findOrCreate({
    where: { email },
    defaults: { fullName, role, password: "1qazxsw2", isEmailVerified: true },
    transaction,
  });
  return user;
};

// Returns the section ids by name, for example { VIP: "..." }
const createSeats = async (venue, sections, transaction) => {
  const sectionIds = {};
  let position = 1;

  for (const { name: sectionName, price, rows, seatsPerRow } of sections) {
    const section = await Section.create({ venueId: venue.id, name: sectionName, price }, { transaction });
    sectionIds[sectionName] = section.id;

    for (const label of rows) {
      const row = await Row.create({ sectionId: section.id, label, position }, { transaction });
      position += 1;

      const seats = [];
      for (let number = 1; number <= seatsPerRow; number += 1) {
        seats.push({ rowId: row.id, number });
      }
      await Seat.bulkCreate(seats, { transaction });
    }
  }
  return sectionIds;
};

const createEvent = async (data, venue, organizer, sectionIds, transaction) => {
  const event = await Event.create(
    { ...data.event, venueId: venue.id, organizerId: organizer.id },
    { transaction }
  );
  const promotions = data.promotions.map(({ sections, ...promotion }) => ({
    ...promotion,
    eventId: event.id,
    sectionIds: sections && sections.map((name) => sectionIds[name]),
  }));
  await Promotion.bulkCreate(promotions, { transaction });
};

// One transaction, so a failed seed leaves nothing half done
const seed = (data) =>
  sequelize.transaction(async (transaction) => {
    const organizer = await findOrCreateUser("organizer@example.com", "Test Organizer", "organizer", transaction);
    await findOrCreateUser("customer@example.com", "Test Customer", "customer", transaction);

    const [venue, isNew] = await Venue.findOrCreate({
      where: { name: data.venue.name },
      transaction,
    });
    if (!isNew) {
      return false;
    }
    const sectionIds = await createSeats(venue, data.venue.sections, transaction);
    await createEvent(data, venue, organizer, sectionIds, transaction);
    return true;
  });

module.exports = seed;

if (require.main === module) {
  const data = require(path.resolve(process.argv[2] || DEFAULT_FILE));
  seed(data)
    .then((added) =>
      console.log(added ? `Added "${data.event.name}"` : `Venue "${data.venue.name}" already exists, nothing to add`)
    )
    .catch((err) => {
      console.error("Seed failed:", err.message || err);
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}
