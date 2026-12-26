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

Money columns are integer poisha with `CHECK (>= 0)`.
