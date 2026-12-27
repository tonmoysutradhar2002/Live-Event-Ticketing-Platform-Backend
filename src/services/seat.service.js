const httpStatus = require("http-status");
const { Transaction } = require("sequelize");
const sequelize = require("../config/database");
const { Event, Section, SeatClaim } = require("../models");
const { publishSeats } = require("../realtime/publisher");
const ApiError = require("../utils/ApiError");
const clock = require("../utils/clock");

const statusOf = (claim, now) => {
  if (!claim || (claim.expiresAt && claim.expiresAt <= now)) {
    return "AVAILABLE";
  }
  return claim.expiresAt ? "HELD" : "SOLD";
};

// Call this last in every transaction that changes seats. It raises the version of the event and
// tells the open seat maps after the commit. The update makes changes of one event wait for each
// other, so the versions are in the same order as the commits.
const seatsChanged = async (eventId, seatIds, transaction) => {
  const [[{ version }]] = await sequelize.query(
    "UPDATE events SET seat_version = seat_version + 1 WHERE id = :eventId RETURNING seat_version AS version",
    { replacements: { eventId }, transaction }
  );
  const claims = await SeatClaim.findAll({ where: { eventId, seatId: seatIds }, transaction });
  const claimBySeat = new Map(claims.map((claim) => [claim.seatId, claim]));
  const now = clock.now();
  const seats = seatIds.map((id) => ({ id, status: statusOf(claimBySeat.get(id), now) }));

  transaction.afterCommit(() => publishSeats({ eventId, version, seats }));
};

// Customers can open every event, organizers only their own
const getVisibleEvent = async (user, eventId, options = {}) => {
  const event = await Event.findByPk(eventId, options);
  if (!event || (user.role === "organizer" && event.organizerId !== user.id)) {
    throw new ApiError(httpStatus.NOT_FOUND, "Event not found");
  }
  return event;
};

const listEvents = async (user) => {
  const events = await Event.findAll({
    where: user.role === "organizer" ? { organizerId: user.id } : {},
    include: "venue",
    order: [["startsAt", "ASC"]],
  });
  return events.map(({ id, name, startsAt, venue }) => ({ id, name, startsAt, venue: venue.name }));
};

// REPEATABLE READ: the version and the seats are from the same moment
const getSeatMap = (user, eventId) =>
  sequelize.transaction(
    { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
    async (transaction) => {
      const event = await getVisibleEvent(user, eventId, { include: "venue", transaction });
      const sections = await Section.findAll({
        where: { venueId: event.venueId },
        include: { association: "rows", include: "seats" },
        order: [
          ["rows", "position", "ASC"],
          ["rows", "seats", "number", "ASC"],
        ],
        transaction,
      });
      const claims = await SeatClaim.findAll({
        where: { eventId },
        include: { association: "booking", attributes: ["userId"] },
        transaction,
      });
      const claimBySeat = new Map(claims.map((claim) => [claim.seatId, claim]));
      const now = clock.now();

      const toSeat = ({ id, number }) => {
        const claim = claimBySeat.get(id);
        const status = statusOf(claim, now);
        return { id, number, status, mine: status !== "AVAILABLE" && claim.booking.userId === user.id };
      };
      return {
        event: {
          id: event.id,
          name: event.name,
          venue: event.venue.name,
          startsAt: event.startsAt,
          maxSeats: event.maxSeats,
          holdMinutes: event.holdMinutes,
        },
        version: event.seatVersion,
        serverTime: now,
        sections: sections.map(({ id, name, price, rows }) => ({
          id,
          name,
          price,
          rows: rows.map((row) => ({ id: row.id, label: row.label, seats: row.seats.map(toSeat) })),
        })),
      };
    }
  );

module.exports = { seatsChanged, getVisibleEvent, listEvents, getSeatMap };
