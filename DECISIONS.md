# Decisions

C1-C4 are checkpoints, answered before building that part. D1-D7 are decision points.

## C1. Two holds in the same empty row (Part A)

> Row E is empty. One customer holds E-1 and E-2, another holds E-4 and E-5 at the same instant. What goes wrong if only the requested seats are locked, and what is locked instead?

Ans: If I lock only the requested seats, both holds succeed and E-3 is left alone.

The first customer locks E-1 and E-2. The second locks E-4 and E-5. These are
different seats, so nobody waits. Neither hold is saved yet, so each request
still sees the other side of E-3 as free and passes the lonely seat check. After
both are saved, E-2 and E-4 are taken and E-3 is a single free seat.

A unique constraint on the seat does not help here, because the two customers
never ask for the same seat.

So I lock the whole row, not the seats. Each hold first runs SELECT ... FOR UPDATE
on the rows it needs in seat_rows, and only then reads which seats are taken. The
second customer has to wait. When it is their turn, they can see that E-1 and E-2
are taken, so their request is blocked because it would leave E-3 alone.

If a selection covers more than one row, I always lock the rows in the same order
(by row id), so two requests cannot deadlock.

## D1. Making a double sale impossible (Part A)

> Row locks, a constraint, an isolation level, or a mix? Which alternative was rejected and why?

I use a mix of a row lock and a unique constraint.

The constraint is `UNIQUE (event_id, seat_id)` on `seat_claims`, where every held or sold seat has one row. Even if my
code has a bug, PostgreSQL refuses the second claim. The lock is `SELECT ... FOR UPDATE` on the whole seat row. It
makes requests for the same row wait for each other, so the lonely seat check always sees the latest seats, and a
customer gets a clear 409 instead of a database error.

I rejected the SERIALIZABLE isolation level. It would also be correct, but it cancels transactions that conflict, and
the code has to retry them. When many people want the same row, that means many retries. With the lock they simply
wait their turn.

## D2. Two free seats, one customer (Part A)

> Only two free seats remain, side by side, and a customer wants one. Should the lonely-seat rule block them?

No, I let them book it. When exactly two free seats are left side by side, a customer may take either one.

Whichever seat they choose, the other one will be alone, so they have no better choice in that gap. If I blocked
them, both seats could stay empty until a pair comes, and one sold seat is better than none. If three or more seats
are free together, the rule works as normal, so TC-02 and TC-03 still pass.

The downside is that a single seat is sometimes left over. I accept that, because a seat that is already alone can
still be booked by one person.

## C2. Money and rounding (Part B)

> Why is money in a float risky? Show by hand how the service fee and the VAT in TC-11 are rounded.

A float cannot store most decimal amounts exactly. In JavaScript, 0.1 + 0.2 gives 0.30000000000000004. An error
that small can still push an amount to the wrong side of a rounding step, and then the total is off by one poisha. So
I keep all money as whole poisha in integers.

TC-11 by hand, for H-1 to H-4:

| Step                    | Calculation                   | Exact    | Rounded      |
| ----------------------- | ----------------------------- | -------- | ------------ |
| Subtotal after discount | 4,488.00 - 359.04             | 4,128.96 | 4,128.96     |
| Service fee             | 2.5% of 4,128.96              | 103.224  | **103.22**   |
| VAT                     | 5% of (4,128.96 + 103.22)     | 211.609  | **211.61**   |
| Payable                 | 4,128.96 + 103.22 + 211.61    | 4,443.79 | **4,444**    |

The fee is 10,322.4 poisha. The part after the point is below half, so it rounds down to 10,322. It is also between
the limits of 40 and 150 BDT, so it stays as it is. The VAT is 21,160.9 poisha, which rounds up to 21,161. Only the
payable is rounded to whole BDT.

## C3. Crash after the payment commit (Part C)

> The server commits the payment, then crashes before it answers the webhook and before it queues the ticket job. What happens next, step by step?

1. The commit is done, so the payment is SUCCEEDED, the booking is PAID and the webhook event is saved. Nothing is lost.
2. The gateway got no 2xx answer, so it sends the webhook again with the same `event_id` and a new timestamp.
3. The server is back and checks the signature. It saves this delivery too, and sees that the payment has already
   succeeded, so it does not change the booking a second time.
4. It still queues the ticket job, because it cannot know if the first try did that. Then it answers 200.
5. The job creates one ticket per seat. If it runs twice, `UNIQUE (booking_seat_id)` on `tickets` stops a second one.

If every retry fails as well, the worker still finds the booking: it regularly looks for paid bookings without tickets.
If the crash happens before the commit, everything is rolled back and the retry starts from the beginning.

## D3. Payment after the hold expired (Part C)

> What happens when the seats are still free, and what when somebody else bought them? What does the customer see?

If all the seats are still free, I confirm the booking. The customer has paid and nobody else wants the seats, so a
refund would help nobody. The check runs under the same row locks as a new hold, so nobody can take a seat in between.

If even one seat belongs to somebody else, the new owner keeps it. The booking stays EXPIRED and the payment is marked
REFUND_DUE for the full amount. I do not confirm only some of the seats, because the customer chose them together.

In the first case the customer sees a normal paid booking with tickets. In the second case they see that the payment
came after the hold ended, that the seats are gone, and that the full amount will be refunded.

## D4. Booking states (Part C)

> Which states and transitions are allowed? What stops an illegal transition?

The allowed transitions are listed under "Status values" in [README.md](README.md#status-values).

A failed payment is not a booking state. The booking stays HELD, so the customer can try again until the hold ends.

Every status change goes through one function. It locks the booking row, reads the current status and checks it against
the list of allowed transitions. Anything else is refused, so a late "failed" webhook cannot undo a paid booking. The
database helps too: a CHECK allows only the known states, and another one allows `paid_at` only for PAID and CANCELLED.

## D5. Seat map design (Part D)

> How does a customer find good seats on a small phone, what comes first, and which idea was dropped?

The first thing a customer needs is which seats are free and what they cost. So the stage is at the top, the sections
follow from front to back, and each section shows its price above its rows. The nearest seats come first, and nobody has
to open a section to look inside.

Every seat has a number or an icon, not only a colour: a cross for sold, a lock for held, a star for your own. On a phone
the chosen seats, the price and the "Hold seats" button stay at the bottom of the screen, so they are always in reach.

I dropped the idea of fitting every row on the screen of a phone. With 15 seats in a row, a seat would be only about 20 px
wide at 360 px, and people would tap the wrong one. Seats are now 28 px and long rows scroll sideways. The price for this
is that the last seats of a row are hidden at first, so a line above the map tells people to swipe.

| Phone (360 px) | Desktop |
| --- | --- |
| ![Seat map on a phone](docs/seat-map-mobile.png) | ![Seat map on a desktop](docs/seat-map-desktop.png) |

## D6. Missed WebSocket messages (Part D)

> A browser misses 20 messages while its network is down. How does it notice, and how does it catch up?

Every event has a version number that goes up by one with each seat change, in the same transaction as the change. Each
WebSocket message carries the new version, and the seat map is loaded together with its version.

The browser compares the numbers. If the next message is exactly one higher, it applies the change. If it is higher than
that, something was missed. After a lost connection it asks for the current version when it connects again, so it notices
even if no new message comes.

To catch up it loads the whole seat map again and does not ask for the 20 missed messages. One seat map is small, and the
result is always correct, no matter how much was missed. Messages with an old version are ignored.

## C4. Slow deep pages (Part F)

> Why can page 5,000 of the booking list be slow even with an index, and what was done about it?

An index puts the rows in the right order, but it does not know which row is number 100,000. With `OFFSET 99980` the
database starts at the first entry, walks past 99,980 rows and throws them away, only to return the next 20. So every
page is slower than the one before. In my test with 200,000 bookings this took 349 ms.

Now the browser sends the id of the last booking it has seen. The query asks for rows older than that one, by `paid_at` and
then `id`. The index (event_id, paid_at, id) can jump straight to this place, so page 5,001 takes about 12 ms, the same as
the first page. The `id` is needed because two bookings can have the same payment time, and without it one could be
skipped. New bookings also do not move the pages while somebody is reading.

The downside is that people can only go to the next page and back, not straight to page 5,000. For that, the date range
and the email search are faster anyway.

## D7. 20,000 people in one minute (Part F)

> What breaks first, and what would change, in which order?

20,000 people in one minute is about 330 seat maps per second. I expect the API to break first, not the database locks. Every
request reads all seats and claims, builds the whole JSON again and uses the single thread of one Node process. The
answers get slow, browsers try again, and that makes it worse. I have not run a load test for this, so I would do that
first and check the order below.

1. **Cache the seat map.** The rows, seats and prices do not change, and the statuses change only with the version
   number. So one copy per version in Redis is enough for everybody. Only the customer's own seats need a small extra query.
2. **Start more API processes behind a load balancer.** This works without new code, because the live updates already go
   through Redis and the login is a JWT.
3. **Collect live updates.** One hold now sends a message to all 20,000 open maps. I would send the changes of about 200 ms
   together. The version check stays the same.
4. **Protect PostgreSQL.** A connection pooler such as PgBouncer, because every new API process opens its own connections.
5. **A waiting room**, if it is still too much. It lets people in at the speed that the holds can handle.

I would not change the row locks. They are what makes a double sale impossible, and only people who want the same row wait
for each other.
