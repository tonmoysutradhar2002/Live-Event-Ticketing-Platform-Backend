// All money is integer poisha. All percentages are basis points (250 = 2.5%).
const up = `
CREATE TABLE venues (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sections (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id    UUID NOT NULL REFERENCES venues (id),
  name        TEXT NOT NULL,
  price       INTEGER NOT NULL CHECK (price >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (venue_id, name)
);

CREATE TABLE seat_rows (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id  UUID NOT NULL REFERENCES sections (id),
  label       TEXT NOT NULL,
  position    INTEGER NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (section_id, label)
);

CREATE TABLE seats (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  row_id      UUID NOT NULL REFERENCES seat_rows (id),
  number      INTEGER NOT NULL CHECK (number > 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (row_id, number)
);

CREATE TABLE events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id      UUID NOT NULL REFERENCES venues (id),
  organizer_id  UUID NOT NULL REFERENCES users (id),
  name          TEXT NOT NULL,
  starts_at     TIMESTAMPTZ NOT NULL,
  max_seats     INTEGER NOT NULL CHECK (max_seats > 0),
  hold_minutes  INTEGER NOT NULL CHECK (hold_minutes > 0),
  fee_bps       INTEGER NOT NULL CHECK (fee_bps BETWEEN 0 AND 10000),
  fee_min       INTEGER NOT NULL CHECK (fee_min >= 0),
  fee_max       INTEGER NOT NULL CHECK (fee_max >= fee_min),
  vat_bps       INTEGER NOT NULL CHECK (vat_bps BETWEEN 0 AND 10000),
  refund_tiers  JSONB NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE promotions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id      UUID NOT NULL REFERENCES events (id),
  code          TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('EARLY_BIRD', 'GROUP', 'COUPON')),
  percent_bps   INTEGER NOT NULL CHECK (percent_bps BETWEEN 1 AND 10000),
  section_ids   UUID[],                               -- NULL: every section
  min_seats     INTEGER CHECK (min_seats > 0),        -- NULL: no minimum
  min_subtotal  INTEGER CHECK (min_subtotal >= 0),    -- NULL: no minimum
  max_discount  INTEGER CHECK (max_discount >= 0),    -- NULL: no cap
  ends_at       TIMESTAMPTZ,                          -- NULL: never ends
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, code)
);

CREATE TABLE bookings (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users (id),
  event_id         UUID NOT NULL REFERENCES events (id),
  status           TEXT NOT NULL CHECK (status IN ('HELD', 'PAID', 'EXPIRED', 'CANCELLED')),
  idempotency_key  TEXT NOT NULL,
  coupon           TEXT,
  held_at          TIMESTAMPTZ NOT NULL,
  expires_at       TIMESTAMPTZ NOT NULL CHECK (expires_at > held_at),
  paid_at          TIMESTAMPTZ,
  gross            INTEGER NOT NULL CHECK (gross >= 0),
  early_bird       INTEGER NOT NULL CHECK (early_bird >= 0),
  discount         INTEGER NOT NULL CHECK (discount >= 0),
  service_fee      INTEGER NOT NULL CHECK (service_fee >= 0),
  vat              INTEGER NOT NULL CHECK (vat >= 0),
  payable          INTEGER NOT NULL CHECK (payable >= 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key),
  UNIQUE (id, event_id),
  CONSTRAINT bookings_paid_at_check CHECK ((paid_at IS NOT NULL) = (status IN ('PAID', 'CANCELLED')))
);

CREATE TABLE booking_seats (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  UUID NOT NULL REFERENCES bookings (id),
  seat_id     UUID NOT NULL REFERENCES seats (id),
  price       INTEGER NOT NULL CHECK (price >= 0),
  net_price   INTEGER NOT NULL CHECK (net_price >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, seat_id)
);

-- One row for each seat that is held or sold. The first UNIQUE makes a double sale impossible.
CREATE TABLE seat_claims (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    UUID NOT NULL,
  seat_id     UUID NOT NULL REFERENCES seats (id),
  booking_id  UUID NOT NULL,
  expires_at  TIMESTAMPTZ,                            -- NULL: paid, never expires
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, seat_id),
  FOREIGN KEY (booking_id, event_id) REFERENCES bookings (id, event_id)
);
CREATE INDEX seat_claims_booking_id_idx ON seat_claims (booking_id);

CREATE TABLE payments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   UUID NOT NULL REFERENCES bookings (id),
  payment_ref  TEXT NOT NULL UNIQUE,
  amount       INTEGER NOT NULL CHECK (amount >= 0),
  status       TEXT NOT NULL CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'MISMATCH', 'REFUND_DUE')),
  reason       TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_booking_id_idx ON payments (booking_id);

-- event_id is not unique, because the same event can be delivered many times and all are kept
CREATE TABLE webhook_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     TEXT NOT NULL,
  type         TEXT NOT NULL,
  payment_ref  TEXT NOT NULL,
  raw_body     TEXT NOT NULL,
  received_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX webhook_events_payment_ref_idx ON webhook_events (payment_ref);

CREATE TABLE tickets (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_seat_id  UUID NOT NULL UNIQUE REFERENCES booking_seats (id),
  code             TEXT NOT NULL UNIQUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_seat_id  UUID NOT NULL UNIQUE REFERENCES booking_seats (id),
  percent_bps      INTEGER NOT NULL CHECK (percent_bps BETWEEN 0 AND 10000),
  amount           INTEGER NOT NULL CHECK (amount >= 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

const down = `
DROP TABLE refunds, tickets, webhook_events, payments, seat_claims, booking_seats,
  bookings, promotions, events, seats, seat_rows, sections, venues;
`;

// One transaction, so a failed migration leaves nothing half done
const run = (sql) => ({ context: db }) =>
  db.sequelize.transaction((transaction) => db.sequelize.query(sql, { transaction }));

module.exports = { up: run(up), down: run(down) };
