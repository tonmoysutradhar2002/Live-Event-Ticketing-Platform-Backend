# Decisions

C1-C4 are checkpoints, answered before building that part. D1-D7 are decision points.

## C1. Two holds in the same empty row (Part A)

> Row E is empty. One customer holds E-1 and E-2, another holds E-4 and E-5 at the same instant. What goes wrong if only the requested seats are locked, and what is locked instead?

_TODO_

## D1. Making a double sale impossible (Part A)

> Row locks, a constraint, an isolation level, or a mix? Which alternative was rejected and why?

_TODO_

## D2. Two free seats, one customer (Part A)

> Only two free seats remain, side by side, and a customer wants one. Should the lonely-seat rule block them?

_TODO_

## C2. Money and rounding (Part B)

> Why is money in a float risky? Show by hand how the service fee and the VAT in TC-11 are rounded.

_TODO_

## C3. Crash after the payment commit (Part C)

> The server commits the payment, then crashes before it answers the webhook and before it queues the ticket job. What happens next, step by step?

_TODO_

## D3. Payment after the hold expired (Part C)

> What happens when the seats are still free, and what when somebody else bought them? What does the customer see?

_TODO_

## D4. Booking states (Part C)

> Which states and transitions are allowed? What stops an illegal transition?

The allowed transitions are listed under "Status values" in [README.md](README.md#status-values).

_TODO_

## D5. Seat map design (Part D)

> How does a customer find good seats on a small phone, what comes first, and which idea was dropped?

_TODO_

## D6. Missed WebSocket messages (Part D)

> A browser misses 20 messages while its network is down. How does it notice, and how does it catch up?

_TODO_

## C4. Slow deep pages (Part F)

> Why can page 5,000 of the booking list be slow even with an index, and what was done about it?

_TODO_

## D7. 20,000 people in one minute (Part F)

> What breaks first, and what would change, in which order?

_TODO_
