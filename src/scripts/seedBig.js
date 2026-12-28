// npm run seed:big     adds a stadium event with 200,000 paid bookings, to measure the reports
// Use a separate database for it, because nobody can use a seat map with 420,000 seats.
const sequelize = require("../config/database");
const { User, Venue } = require("../models");

const VENUE = "Load Test Stadium";

// Bookings have 1, 2 and 3 seats in turn, so 3 bookings always fill 6 seats next to each other.
// Every 50th booking is cancelled. The payments are spread over the 90 days before 2026-12-28.
const STEPS = [
  `CREATE TEMP TABLE sizes ON COMMIT DROP AS SELECT 200000 AS bookings, 20000 AS customers, 60 AS row_length, 7000 AS row_count`,

  `INSERT INTO users (id, full_name, email, role, is_email_verified, created_at, updated_at)
   SELECT gen_random_uuid(), 'Load Customer ' || n, 'load' || lpad(n::text, 5, '0') || '@example.com', 'customer', true, now(), now()
   FROM sizes, generate_series(1, customers) AS n
   ON CONFLICT DO NOTHING`,

  `INSERT INTO sections (venue_id, name, price)
   SELECT v.id, x.name, x.price
   FROM venues v, (VALUES ('NORTH', 350000), ('EAST', 225000), ('SOUTH', 150000), ('WEST', 127500)) AS x (name, price)
   WHERE v.name = :venue`,

  `INSERT INTO seat_rows (section_id, label, position)
   SELECT sec.id, left(sec.name, 1) || n, n
   FROM sizes, generate_series(1, row_count) AS n
   JOIN LATERAL (SELECT (ARRAY['NORTH', 'EAST', 'SOUTH', 'WEST'])[(n - 1) % 4 + 1] AS name) AS x ON true
   JOIN sections sec ON sec.name = x.name AND sec.venue_id = (SELECT id FROM venues WHERE name = :venue)`,

  `INSERT INTO seats (row_id, number)
   SELECT sr.id, n
   FROM seat_rows sr
   JOIN sections sec ON sec.id = sr.section_id
   JOIN venues v ON v.id = sec.venue_id AND v.name = :venue
   CROSS JOIN sizes CROSS JOIN generate_series(1, row_length) AS n`,

  `INSERT INTO events (venue_id, organizer_id, name, starts_at, max_seats, hold_minutes, fee_bps, fee_min, fee_max, vat_bps, refund_tiers)
   SELECT id, :organizerId, 'Load Test Concert', '2027-02-01T19:00:00+06:00', 6, 8, 250, 4000, 15000, 500,
          '[{"hours": 72, "bps": 9000}, {"hours": 24, "bps": 5000}]'
   FROM venues WHERE name = :venue`,

  // Which seats belong to booking number n
  `CREATE TEMP TABLE sold ON COMMIT DROP AS
   SELECT s.id AS seat_id, sec.price, sec.id AS section_id,
          (x.pos / 6) * 3 + (ARRAY[1, 2, 2, 3, 3, 3])[x.pos % 6 + 1] AS n
   FROM sizes, seats s
   JOIN seat_rows sr ON sr.id = s.row_id
   JOIN sections sec ON sec.id = sr.section_id
   JOIN venues v ON v.id = sec.venue_id AND v.name = :venue
   CROSS JOIN LATERAL (SELECT (sr.position - 1) * 60 + s.number - 1 AS pos) AS x`,
  `DELETE FROM sold USING sizes WHERE n > bookings`,

  `CREATE TEMP TABLE new_bookings ON COMMIT DROP AS
   SELECT n, gen_random_uuid() AS id, sum(price)::int AS gross,
          timestamptz '2026-12-28T00:00:00+06:00' - random() * interval '90 days' AS paid_at
   FROM sold GROUP BY n`,

  `INSERT INTO bookings (id, user_id, event_id, status, idempotency_key, held_at, expires_at, paid_at,
                         gross, early_bird, discount, service_fee, vat, payable, created_at, updated_at)
   SELECT nb.id, u.id, e.id, CASE WHEN nb.n % 50 = 0 THEN 'CANCELLED' ELSE 'PAID' END, 'load-' || nb.n,
          nb.paid_at - interval '2 minutes', nb.paid_at + interval '6 minutes', nb.paid_at,
          nb.gross, 0, 0, fee, vat, (nb.gross + fee + vat + 50) / 100 * 100, nb.paid_at, nb.paid_at
   FROM sizes CROSS JOIN new_bookings nb
   CROSS JOIN LATERAL (SELECT least(greatest((nb.gross * 250 + 5000) / 10000, 4000), 15000) AS fee) AS f
   CROSS JOIN LATERAL (SELECT ((nb.gross + fee) * 500 + 5000) / 10000 AS vat) AS v
   JOIN users u ON u.email = 'load' || lpad((nb.n % customers + 1)::text, 5, '0') || '@example.com'
   JOIN events e ON e.venue_id = (SELECT id FROM venues WHERE name = :venue)`,

  `INSERT INTO booking_seats (booking_id, seat_id, event_id, section_id, sold_at, price, net_price, created_at, updated_at)
   SELECT b.id, sold.seat_id, b.event_id, sold.section_id, CASE WHEN b.status = 'PAID' THEN b.paid_at END,
          sold.price, sold.price, b.paid_at, b.paid_at
   FROM new_bookings nb JOIN bookings b ON b.id = nb.id JOIN sold USING (n)`,

  `INSERT INTO seat_claims (event_id, seat_id, booking_id)
   SELECT b.event_id, bs.seat_id, b.id
   FROM new_bookings nb JOIN bookings b ON b.id = nb.id JOIN booking_seats bs ON bs.booking_id = b.id
   WHERE b.status = 'PAID'`,

  `INSERT INTO payments (booking_id, payment_ref, amount, status, created_at, updated_at)
   SELECT b.id, 'PAY-' || b.id, b.payable, 'SUCCEEDED', b.paid_at, b.paid_at
   FROM new_bookings nb JOIN bookings b ON b.id = nb.id`,

  `INSERT INTO tickets (booking_seat_id, code)
   SELECT bs.id, 'TKT-' || bs.id
   FROM new_bookings nb JOIN booking_seats bs ON bs.booking_id = nb.id`,

  `INSERT INTO refunds (booking_seat_id, percent_bps, amount, created_at, updated_at)
   SELECT bs.id, 9000, bs.net_price / 10 * 9, nb.paid_at + interval '1 hour', nb.paid_at + interval '1 hour'
   FROM new_bookings nb JOIN bookings b ON b.id = nb.id JOIN booking_seats bs ON bs.booking_id = b.id
   WHERE b.status = 'CANCELLED'`,
];

const seedBig = async () => {
  const organizer = await User.findOne({ where: { email: "organizer@example.com" } });
  if (!organizer) {
    throw new Error("Run npm run seed first, the event needs the test organizer");
  }
  if (await Venue.findOne({ where: { name: VENUE } })) {
    return false;
  }
  await sequelize.transaction(async (transaction) => {
    await Venue.create({ name: VENUE }, { transaction });
    const replacements = { venue: VENUE, organizerId: organizer.id };
    for (const sql of STEPS) {
      await sequelize.query(sql, { replacements, transaction });
    }
  });
  await sequelize.query("VACUUM ANALYZE"); // the planner needs to know the new sizes
  return true;
};

seedBig()
  .then((added) => console.log(added ? "Added 200,000 paid bookings" : `"${VENUE}" already exists, nothing to add`))
  .catch((err) => {
    console.error("Seed failed:", err.message || err);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
