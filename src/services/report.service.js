// Reports for organizers. Plain SQL, because the database adds up the numbers much faster than JavaScript.
// The number of queries is always the same, no matter how many bookings there are.
const { QueryTypes } = require("sequelize");
const sequelize = require("../config/database");
const { getVisibleEvent } = require("./seat.service");

// A business day goes from midnight to midnight in Dhaka
const TIME_ZONE = "Asia/Dhaka";
const startOf = (day) => `((${day})::timestamp AT TIME ZONE '${TIME_ZONE}')`;
const FROM = startOf("CAST(:from AS date)");
const TO = startOf("CAST(:to AS date) + 1"); // the last day is included

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const sumOf = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

// Revenue is what customers paid on that day. Refunds are next to it, on the day of the cancellation.
// Every day reads only its own part of the indexes, and a day without sales still gives a row.
const getDailySales = async (user, eventId, { from, to }) => {
  await getVisibleEvent(user, eventId);
  const days = await select(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS date, sales.bookings::float8, sales.revenue::float8, refunded.refunds::float8
     FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') AS d (day)
     CROSS JOIN LATERAL (
       SELECT count(*) AS bookings, coalesce(sum(b.payable), 0) AS revenue
       FROM bookings b
       WHERE b.event_id = :eventId
         AND b.paid_at >= ${startOf("d.day")} AND b.paid_at < ${startOf("d.day + interval '1 day'")}
     ) AS sales
     CROSS JOIN LATERAL (
       SELECT coalesce(sum(r.amount), 0) AS refunds
       FROM refunds r
       JOIN booking_seats bs ON bs.id = r.booking_seat_id
       WHERE bs.event_id = :eventId
         AND r.created_at >= ${startOf("d.day")} AND r.created_at < ${startOf("d.day + interval '1 day'")}
     ) AS refunded
     ORDER BY d.day`,
    { eventId, from, to }
  );
  return {
    days,
    total: { bookings: sumOf(days, "bookings"), revenue: sumOf(days, "revenue"), refunds: sumOf(days, "refunds") },
  };
};

const getCapacities = (venueId) =>
  select(
    `SELECT sec.id, sec.name, sum(seats_in_row.count)::int AS capacity
     FROM sections sec
     JOIN seat_rows sr ON sr.section_id = sec.id
     CROSS JOIN LATERAL (SELECT count(*) FROM seats s WHERE s.row_id = sr.id) AS seats_in_row
     WHERE sec.venue_id = :venueId
     GROUP BY sec.id
     ORDER BY min(sr.position)`,
    { venueId }
  );

const getSoldSeats = (eventId, { from, to }) =>
  select(
    `SELECT section_id AS id, count(*)::int AS seats
     FROM booking_seats
     WHERE event_id = :eventId AND sold_at >= ${FROM} AND sold_at < ${TO}
     GROUP BY section_id`,
    { eventId, from, to }
  );

// Seats sold in the date range that are not cancelled, and which part of the section that is
const getSectionSales = async (user, eventId, range) => {
  const event = await getVisibleEvent(user, eventId);
  const [sections, sold] = await Promise.all([getCapacities(event.venueId), getSoldSeats(eventId, range)]);
  const seatsBySection = new Map(sold.map(({ id, seats }) => [id, seats]));

  return sections.map(({ id, name, capacity }) => {
    const seatsSold = seatsBySection.get(id) ?? 0;
    const occupancyPercent = capacity ? Math.round((seatsSold * 10000) / capacity) / 100 : 0;
    return { id, name, seatsSold, capacity, occupancyPercent };
  });
};

// % and _ have a special meaning in LIKE
const escapeLike = (text) => text.replace(/[\\%_]/g, "\\$&");

// The newest sales first. "after" is the id of the last booking of the page before,
// so the database starts right there and does not count through the earlier pages.
const listSales = async (user, eventId, { from, to, email, status, after, limit }) => {
  await getVisibleEvent(user, eventId);
  const conditions = [
    "b.event_id = :eventId",
    `b.paid_at >= ${FROM}`,
    `b.paid_at < ${TO}`,
    status && "b.status = :status",
    email && "u.email ILIKE :email",
    after &&
      `(b.paid_at, b.id) < ((SELECT paid_at FROM bookings WHERE id = :after), CAST(:after AS uuid))`,
  ].filter(Boolean);

  const rows = await select(
    `WITH page AS (
       SELECT b.id, b.status, b.paid_at, b.coupon, b.payable, u.email, u.full_name
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY b.paid_at DESC, b.id DESC
       LIMIT :rowCount
     )
     SELECT page.id, page.status, page.paid_at AS "paidAt", page.coupon, page.payable, page.email,
            page.full_name AS "customer", seats.names AS seats, seats.refunds::float8 AS refunds
     FROM page
     CROSS JOIN LATERAL (
       SELECT json_agg(sr.label || '-' || s.number ORDER BY sr.position, s.number) AS names,
              coalesce(sum(r.amount), 0) AS refunds
       FROM booking_seats bs
       JOIN seats s ON s.id = bs.seat_id
       JOIN seat_rows sr ON sr.id = s.row_id
       LEFT JOIN refunds r ON r.booking_seat_id = bs.id
       WHERE bs.booking_id = page.id
     ) AS seats
     ORDER BY page.paid_at DESC, page.id DESC`,
    {
      eventId,
      from,
      to,
      status,
      email: email && `%${escapeLike(email)}%`,
      after,
      rowCount: limit + 1, // one more, to know if there is a next page
    }
  );
  const bookings = rows.slice(0, limit);
  return { bookings, next: rows.length > limit ? bookings[bookings.length - 1].id : null };
};

// Money that came in but did not confirm a booking, with the reason. The newest 100.
const listPaymentProblems = async (user, eventId) => {
  await getVisibleEvent(user, eventId);
  return select(
    `SELECT p.payment_ref AS "paymentRef", p.status, p.reason, p.amount, p.updated_at AS "updatedAt",
            b.id AS "bookingId", u.email
     FROM payments p
     JOIN bookings b ON b.id = p.booking_id
     JOIN users u ON u.id = b.user_id
     WHERE b.event_id = :eventId AND p.status IN ('MISMATCH', 'REFUND_DUE')
     ORDER BY p.created_at DESC
     LIMIT 100`,
    { eventId }
  );
};

module.exports = { getDailySales, getSectionSales, listSales, listPaymentProblems };
