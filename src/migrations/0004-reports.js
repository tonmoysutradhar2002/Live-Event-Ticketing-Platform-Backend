// Columns and indexes for the reports and for the worker. PERFORMANCE.md shows what they change.
const up = `
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Copied from the booking and the seat, so the section report does not have to join five tables.
-- sold_at is the time of the payment. It is empty before the payment and after a cancellation.
ALTER TABLE booking_seats
  ADD COLUMN event_id UUID REFERENCES events (id),
  ADD COLUMN section_id UUID REFERENCES sections (id),
  ADD COLUMN sold_at TIMESTAMPTZ;

UPDATE booking_seats bs
SET event_id = b.event_id,
    section_id = sr.section_id,
    sold_at = CASE WHEN EXISTS (SELECT 1 FROM refunds r WHERE r.booking_seat_id = bs.id) THEN NULL ELSE b.paid_at END
FROM bookings b, seats s
JOIN seat_rows sr ON sr.id = s.row_id
WHERE b.id = bs.booking_id AND s.id = bs.seat_id;

ALTER TABLE booking_seats
  ALTER COLUMN event_id SET NOT NULL,
  ALTER COLUMN section_id SET NOT NULL;

CREATE INDEX booking_seats_sold_idx ON booking_seats (event_id, sold_at) INCLUDE (section_id)
  WHERE sold_at IS NOT NULL;

-- The sales of an event by day, and the booking list with the newest first
CREATE INDEX bookings_sales_idx ON bookings (event_id, paid_at DESC, id DESC) INCLUDE (payable)
  WHERE paid_at IS NOT NULL;

-- Search for a part of an email address
CREATE INDEX users_email_search_idx ON users USING gin (email gin_trgm_ops);

CREATE INDEX refunds_created_at_idx ON refunds (created_at);
CREATE INDEX payments_problem_idx ON payments (created_at) WHERE status IN ('MISMATCH', 'REFUND_DUE');

-- The worker looks for expired holds every second
CREATE INDEX bookings_held_idx ON bookings (expires_at) WHERE status = 'HELD';
`;

// The extension stays, because something else may use it
const down = `
DROP INDEX bookings_sales_idx, users_email_search_idx, refunds_created_at_idx, payments_problem_idx, bookings_held_idx;
ALTER TABLE booking_seats DROP COLUMN event_id, DROP COLUMN section_id, DROP COLUMN sold_at;
`;

const run = (sql) => ({ context: db }) =>
  db.sequelize.transaction((transaction) => db.sequelize.query(sql, { transaction }));

module.exports = { up: run(up), down: run(down) };
