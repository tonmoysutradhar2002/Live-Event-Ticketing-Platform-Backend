# Live Event Ticketing Platform

Customers hold seats, pay and get tickets. Organizers see sales reports.
Built with Express, PostgreSQL (Sequelize), Redis and Socket.IO.

The seat map with live updates, holds, pricing, payments, tickets and cancelling work. So do
the reports for organizers. The web app is in
[its own repository](https://github.com/tonmoysutradhar2002/Live-Event-Ticketing-Platform-Dashboard).

More: [DECISIONS.md](DECISIONS.md), [ANSWERS.md](ANSWERS.md), [PERFORMANCE.md](PERFORMANCE.md), [REVIEW.md](REVIEW.md).

## Setup

Requires Node.js 20+, PostgreSQL and Redis.

```sh
npm install
cp .env.example .env    # then fill in the values
npm run db:create
npm run migrate
npm run seed            # the concert and two test users
npm run dev
npm run worker          # in a second terminal: tickets, expired holds and gateway webhooks
```

These variables must have a value. The rest can stay empty.

| Variable                            | Example                  |
| ----------------------------------- | ------------------------ |
| `NODE_ENV`                          | `development`            |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | your PostgreSQL login    |
| `REDIS_URL`                         | `redis://localhost:6379` |
| `JWT_SECRET`, `WEBHOOK_SECRET`      | long random values       |

### With Docker

```sh
docker compose up --build
```

Then open http://localhost:3333. This starts PostgreSQL, Redis, the API (http://localhost:3000), the worker and the web app,
with the tables and the seed data ready. No `.env` file is needed. The ports 3000, 3333 and 6379 must be free.

The web app is built from its own repository on GitHub, so the first start needs internet and takes some minutes.

No emails are sent in Docker. The code for a new account is in the log: `docker compose logs api`.

### Test accounts

| Role      | Email                   | Password   |
| --------- | ----------------------- | ---------- |
| Customer  | `customer@example.com`  | `1qazxsw2` |
| Organizer | `organizer@example.com` | `1qazxsw2` |

### Loading another venue

Copy `src/seeds/dhakaWinterConcert.js`, change the sections, rows, prices, limits or promotions, then run:

```sh
npm run seed -- path/to/file.js
```

## Scripts

| Script              | What it does                                                                  |
| ------------------- | ----------------------------------------------------------------------------- |
| `npm run dev`       | Start the API and restart it on changes                                       |
| `npm start`         | Start the API                                                                 |
| `npm run db:create` | Create the database                                                           |
| `npm run migrate`   | Run new migrations (`npm run migrate -- down` reverts the last)               |
| `npm run seed`      | Add the Dhaka Winter Concert and the test users. Never deletes                |
| `npm run seed:big`  | Add an event with 200,000 paid bookings, see [PERFORMANCE.md](PERFORMANCE.md) |
| `npm run answers`   | Print the numbers of [ANSWERS.md](ANSWERS.md)                                 |
| `npm test`          | Run the tests on a separate `<DB_NAME>_test` database                         |

## API

All paths start with `/api/v1` and need `Authorization: Bearer <access token>`.

### Events

- `GET /events`: customers see every event, organizers only their own.
- `GET /events/:id/seats`: the seat map with prices, the status of each seat (`AVAILABLE`, `HELD` or `SOLD`), its `version`
  and the server time.

### Live seat updates (WebSocket)

```js
const socket = io(API_URL, {
  transports: ["websocket"],
  auth: { token: accessToken },
});
socket.emit("watch-event", eventId, ({ version, error }) => {}); // the current version
socket.on("seats", ({ eventId, version, seats }) => {}); // seats: [{ id, status }]
```

If `version` is more than one higher than the last one, load the seat map again.

### `POST /holds` (customer)

Holds every seat or none. Needs an `Idempotency-Key` header: a retry with the same key returns the same hold.

```json
{ "eventId": "...", "seatIds": ["...", "..."], "coupon": "STAGE15" }
```

| Answer | When                                                                          |
| ------ | ----------------------------------------------------------------------------- |
| 201    | The hold, with its price in poisha and `expiresAt`                            |
| 409    | Some seats are taken. `violations` has `SEAT_TAKEN` with exactly those seats  |
| 429    | More than `HOLDS_PER_MINUTE` (30 by default) holds by one account             |
| 422    | A rule is broken. `violations` lists all of them (`MAX_SEATS`, `LONELY_SEAT`) |

### Bookings and payments (customer)

- `GET /bookings`: the last 50 bookings of the customer.
- `GET /bookings/:id`: the booking with its price, seats and payments. Another customer's booking answers 404.
- `POST /bookings/:id/payments`: starts a payment and returns `payUrl`, the page of the fake gateway.

- `POST /bookings/:id/cancel` with `{ "seatIds": ["..."] }`: cancels seats of a paid booking. Each cancelled seat shows
  its `refund`, and the seats are on sale again.

Tickets are created by the worker after the payment, so `ticketCode` can be empty for a moment.

The gateway page has four buttons. The late button waits `GATEWAY_LATE_SECONDS` (540 by default). To test a late
payment without waiting 9 minutes, set it to a lower value and let the hold run out.

### Reports (organizer, only for own events)

The days are business days in Dhaka, both included. Customers get 403, and another organizer's event answers 404.

- `GET /reports/:eventId/daily?from=2026-12-30&to=2027-01-10`: bookings, revenue and refunds of every day, also the empty
  ones. Revenue counts on the day of the payment, a refund on the day of the cancellation.
- `GET /reports/:eventId/sections?from=&to=`: seats sold (without the cancelled ones), capacity and occupancy.
- `GET /reports/:eventId/bookings?from=&to=&email=&status=&limit=&after=`: paid bookings, the newest first. `email` finds a
  part of the address, `status` is `PAID` or `CANCELLED`. For the next page send `next` of the answer as `after`.
- `GET /reports/:eventId/payment-problems`: payments with a wrong amount or that must be refunded, with the reason.

### `POST /webhooks/payment` (gateway, without `/api/v1`)

| Answer | When                                                                       |
| ------ | -------------------------------------------------------------------------- |
| 200    | The event is saved and handled. A repeated event changes nothing           |
| 401    | Bad signature, or a timestamp more than 5 minutes away. Nothing is changed |
| 404    | The event is saved, but the payment is unknown                             |

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|loads pages| W[Web: Next.js]
  B <-->|REST and WebSocket| A[API: Express + Socket.IO]
  A --> P[(PostgreSQL)]
  A --> R[(Redis)]
  R --> K[Worker: BullMQ]
  K --> P
  K -->|seat events| R
  R -->|seat events| A
  A --> G[Fake gateway]
  G -->|signed webhook| A
```

## Database schema

```mermaid
erDiagram
  users ||--o{ tokens : has
  users ||--o{ events : organizes
  users ||--o{ bookings : makes
  venues ||--o{ sections : has
  venues ||--o{ events : hosts
  sections ||--o{ seat_rows : has
  seat_rows ||--o{ seats : has
  events ||--o{ promotions : offers
  events ||--o{ bookings : receives
  events ||--o{ seat_claims : has
  seats ||--o{ seat_claims : "claimed by"
  seats ||--o{ booking_seats : "booked in"
  bookings ||--o{ booking_seats : contains
  bookings ||--o{ seat_claims : holds
  bookings ||--o{ payments : has
  booking_seats ||--o| tickets : gets
  booking_seats ||--o| refunds : gets
```

`webhook_events` has no foreign key, so that every verified delivery can be stored.

### Main columns

Ids and timestamps are left out. All money is integer poisha (1 BDT = 100 poisha).
Percentages are integer basis points (250 = 2.5%), so no float is used.

| Table          | Columns                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| events         | venue_id, organizer_id, name, starts_at, max_seats, hold_minutes, fee_bps, fee_min, fee_max, vat_bps, refund_tiers, seat_version         |
| sections       | venue_id, name, price                                                                                                                    |
| seat_rows      | section_id, label, position                                                                                                              |
| seats          | row_id, number                                                                                                                           |
| promotions     | event_id, code, type (EARLY_BIRD, GROUP, COUPON), percent_bps, section_ids, min_seats, min_subtotal, max_discount, ends_at               |
| bookings       | user_id, event_id, status, idempotency_key, coupon, held_at, expires_at, paid_at, gross, early_bird, discount, service_fee, vat, payable |
| booking_seats  | booking_id, seat_id, event_id, section_id, price, net_price, sold_at (for the reports, empty when not paid or cancelled)                 |
| seat_claims    | event_id, seat_id, booking_id, expires_at (empty once paid)                                                                              |
| payments       | booking_id, payment_ref, amount, status, reason                                                                                          |
| webhook_events | event_id (from the gateway), type, payment_ref, raw_body, received_at                                                                    |
| tickets        | booking_seat_id, code                                                                                                                    |
| refunds        | booking_seat_id, percent_bps, amount                                                                                                     |

- Limits, fees and refund tiers are columns of `events`, so another venue or event needs no code change.
- `refund_tiers` is a JSON list such as `[{"hours": 72, "bps": 9000}, {"hours": 24, "bps": 5000}]`.
- The price is saved on the booking when the hold is created and does not change after that.
- A claim whose `expires_at` has passed counts as free. The next hold deletes it, so this works without the worker.
- Cancelling a seat adds a `refunds` row (the amount can be 0) and deletes its claim, so it is on sale again.

### Status values

| Booking from | To        | When                                                     |
| ------------ | --------- | -------------------------------------------------------- |
| HELD         | PAID      | A verified webhook with the right amount                 |
| HELD         | EXPIRED   | The hold time has passed                                 |
| EXPIRED      | PAID      | A late payment, and all the seats are still free         |
| PAID         | CANCELLED | Every seat is cancelled (after some seats it stays PAID) |

Payment status is `PENDING`, `SUCCEEDED`, `FAILED`, `MISMATCH` or `REFUND_DUE`:

- `FAILED`: the booking stays HELD, so the customer can try again until the hold ends.
- `MISMATCH`: the amount is not the payable. The booking is not confirmed and `reason` tells the organizer why.
- `REFUND_DUE`: a late payment for seats that somebody else already has. The booking stays EXPIRED.
- A success after a failure is accepted. A failure after a success is ignored.

## Constraints and indexes

| Table         | Constraint (each UNIQUE also creates an index)                            |
| ------------- | ------------------------------------------------------------------------- |
| seat_claims   | UNIQUE (event_id, seat_id); FK (booking_id, event_id) to bookings         |
| bookings      | UNIQUE (user_id, idempotency_key); UNIQUE (id, event_id); CHECK on status |
| booking_seats | UNIQUE (booking_id, seat_id)                                              |
| payments      | UNIQUE (payment_ref); CHECK on status                                     |
| tickets       | UNIQUE (booking_seat_id); UNIQUE (code)                                   |
| refunds       | UNIQUE (booking_seat_id)                                                  |
| venues        | UNIQUE (name)                                                             |
| sections      | UNIQUE (venue_id, name)                                                   |
| seat_rows     | UNIQUE (section_id, label)                                                |
| seats         | UNIQUE (row_id, number)                                                   |
| promotions    | UNIQUE (event_id, code)                                                   |

Money columns are integer poisha with `CHECK (>= 0)`. `bookings` also has a CHECK that `paid_at` is set only when the
status is PAID or CANCELLED.

Extra indexes: `seat_claims (booking_id)`, `payments (booking_id)` and `webhook_events (payment_ref)`.

Indexes for the reports and the worker ([PERFORMANCE.md](PERFORMANCE.md)):

| Index                                                                   | Used for                      |
| ----------------------------------------------------------------------- | ----------------------------- |
| bookings (event_id, paid_at DESC, id DESC) INCLUDE (payable), only paid | Daily sales, booking list     |
| bookings (expires_at), only HELD                                        | Finding expired holds         |
| booking_seats (event_id, sold_at) INCLUDE (section_id), only sold       | Seats sold in a short range   |
| users (email), trigram                                                  | Search for a part of an email |
| refunds (created_at)                                                    | Refunds per day               |
| payments (created_at), only MISMATCH and REFUND_DUE                     | Payment problems              |

## Tests

```sh
npm test
```

The tests need PostgreSQL and the `DB_*` values in `.env`, but no Redis. They create their own `<DB_NAME>_test` database. The
concurrency tests (TC-05, TC-06, TC-07 and TC-16) use real parallel connections.

## Trade-offs

- **A hold locks whole rows of seats**, not only the chosen seats. Customers in the same row wait for each other for a
  moment, but the lonely-seat rule is always right.
- **Every seat change updates the event** to raise the version number. Changes of one event finish one after another. In
  return a browser always notices a missed message.
- **The tokens are in `localStorage`.** The reasons and the risk are in the README of the web app.
- **`booking_seats` keeps copies for the reports** (section, event, time of sale). It makes the report fast, but the payment
  and the cancellation must keep them right.
- **Two repositories.** Docker Compose builds the web app from GitHub, so the first start needs internet.

## Not finished

- Refunds are calculated and saved, but no money is sent back, because the fake gateway has no refund call.
- Tickets are shown on the booking page. They are not sent by email.
- An organizer cannot create events in the web app. Events come from seed files.
- The browser checks of the web app were done with scripts that are not part of the repository.
- The bonus tasks (GitHub Actions, live demo, waiting list) are not done.
