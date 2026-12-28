# Code review of Appendix D

The most serious problems come first. Line numbers count from the first line of the snippet
(`create_hold` is 1-12, `payment_webhook` 14-23, `sales_report` 25-37).

## Must be fixed before anything else

### 1. Two customers can hold the same seat (lines 5-9)

The code first checks if a hold exists and then creates one. Two requests can both do the check before either of them
creates the hold.

**Example:** Rahim and Karim click C-1 at the same moment. Both checks find nothing, both get a hold, and both pay.

**Fix:** a unique constraint on (event, seat) in the database, and one transaction that locks the rows before the check.

### 2. A sold seat is on sale again after 8 minutes (line 6)

Only holds that have not expired are checked. Nothing looks at paid bookings, and the webhook does not extend the hold.

**Example:** Rahim pays for C-1. Nine minutes after his hold the check finds nothing, and Karim can buy C-1 too.

**Fix:** a sold seat must stay taken. For example, keep one claim per seat, without an end time once it is paid.

### 3. SQL injection in the report (lines 27-30)

`date` from the address and `event_id` are put straight into the SQL text.

**Example:** `?date=2027-01-01' OR '1'='1` returns the bookings of every event. Other input can read other tables.

**Fix:** use query parameters (`cur.execute(sql, [event_id, day])`) or the ORM, and check that `date` is a date.

### 4. Everybody can act as somebody else (line 3)

The user comes from `user_id` in the request body, and the view does not require a login.

**Example:** I send `user_id: 7` and hold seats in the name of customer 7.

**Fix:** require a login and use `request.user`.

### 5. Everybody can read the sales report (lines 25-26)

There is no check who is asking. The answer contains the email addresses of customers.

**Example:** a visitor without an account opens the report of any event and copies all emails.

**Fix:** only the organizer of this event may see it. Customers get 403.

### 6. No real webhook has a valid signature (line 17)

The signature is calculated over `json.dumps(body)`, not over the bytes that arrived. `json.dumps` adds spaces after `,`
and `:`. The timestamp, which is part of the signed text, is missing too.

**Example:** the gateway signs `1798700000.{"event_id":"evt_1001",...}` and the code checks `{"event_id": "evt_1001", ...}`.
They never match, so nobody who pays gets a booking.

**Fix:** HMAC over `{X-Timestamp}.{request.body}`, with the raw body.

### 7. A refused webhook is answered with 200 "ok" (lines 18 and 23)

**Example:** because of problem 6 the signature does not match. The gateway gets 200, thinks everything is fine and never
sends the event again. The payment is lost and nobody notices.

**Fix:** answer 401 for a bad signature and log it. Answer 200 only when the event is saved.

### 8. The amount is never checked (lines 19-21)

**Example:** the booking costs 7,220 BDT and the event says 1 BDT was paid. The booking still becomes PAID.

**Fix:** compare `amount` with the payable of the booking. If it is different, do not confirm, and show it to the organizer.

### 9. Late and repeated events break the booking (lines 20-22)

The status is simply overwritten, whatever it was before, and nothing remembers which events were handled.

**Example:** "succeeded" arrives, then a late "failed". The paid booking becomes FAILED. Or "succeeded" arrives three times
and the customer gets three ticket emails. Or it arrives after the hold ended, and the booking becomes PAID although
the seat now belongs to somebody else.

**Fix:** lock the booking, allow only legal status changes, check that the seats are still free, and make repeated events
do nothing.

## Wrong results

### 10. Half a selection stays held (lines 5-10)

Holds are saved one by one, without a transaction.

**Example:** I ask for C-1, C-2 and C-3, and C-3 is taken. I get an error, but C-1 and C-2 are blocked for 8 minutes, and
every open map already shows them as held.

**Fix:** all seats in one transaction, and send the live update only after the commit.

### 11. The booking rules are missing (lines 4-8)

There is no limit of 6 seats and no lonely-seat rule. Nobody checks that the seats belong to this event, and unknown ids
disappear silently.

**Example:** one request holds 150 seats. Or it sends seats of another event, and that event is blocked.

**Fix:** check all rules on the server, inside the transaction, and return every broken rule at once.

### 12. The price is wrong (lines 11-12)

It uses floats and only adds 5%. The discounts, the service fee and the rounding to whole BDT are missing.

**Example:** for C-1, C-2, G-1, G-2 and G-3 with STAGE15 on 31 December the right price is 7,220 BDT. This code gives 8,741.25.

**Fix:** integer poisha and one pricing function with all steps. Save the price with the booking.

### 13. The report counts the wrong bookings (line 30)

`created_at::date` uses the time zone of the database session, usually UTC. It is also the time when the booking was made,
not when it was paid, and unpaid bookings are not filtered out.

**Example:** a booking paid on 31 December at 00:15 in Dhaka is reported on 30 December. An expired hold counts as a sale.

**Fix:** only paid bookings, by the time of payment, from midnight to midnight in Asia/Dhaka.

### 14. "Seat taken" is a 200 answer and names no seat (line 7)

**Example:** the web app gets status 200 and thinks the hold worked. The customer does not learn which seat is gone.

**Fix:** answer 409 with the list of all taken seats.

### 15. A second click makes a second attempt (line 8)

There is no idempotency key.

**Example:** the network drops the answer and the app sends the request again. The customer is told that the seats are
taken, but they are held by the customer's own first request.

**Fix:** an `Idempotency-Key` header. The same key returns the same hold.

### 16. Old webhooks can be sent again (lines 16-18)

`X-Timestamp` is never read.

**Example:** somebody who has copied a valid request can send it again weeks later.

**Fix:** refuse a timestamp that is more than 5 minutes away.

## Speed and safety under load

### 17. The number of queries grows with the bookings (lines 33-36)

Each booking loads its user, its seats and every seat again. There is no pagination either.

**Example:** 1,000 bookings with 3 seats need about 5,000 queries.

**Fix:** `select_related("user")`, `prefetch_related("seats__seat")`, and pages.

### 18. The email is sent inside the webhook (line 22)

**Example:** the mail server is slow. The gateway gets no answer in time and sends the event again, so there are more
emails. If the server stops just before this line, the customer never gets a ticket.

**Fix:** a background job that is safe to run twice, and a check that finds paid bookings without a ticket.

### 19. The time comes from `datetime.now()` (lines 6 and 9)

It has no time zone, and tests cannot set it.

**Example:** the server runs in UTC and the database compares in Dhaka time. The hold is 6 hours too long or already over.

**Fix:** one clock function with a time zone, used everywhere.

### 20. The signature is compared with `==` (line 18)

**Example:** the comparison stops at the first wrong character, so the answer time tells a little about the signature.

**Fix:** `hmac.compare_digest`.
