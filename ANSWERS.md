# Answers

Every number comes from my own code. Run this to see them again (no database needed):

```sh
npm run answers
```

The script uses the same pricing engine and signature code as the API. `tests/report.test.js` also makes the six bookings
through the API and checks Q2 and Q5 with the real reports.

## Q1. Payable amounts

| Booking   | Payable (BDT) | Discounts                                       |
| --------- | ------------: | ----------------------------------------------- |
| B1        |         7,508 | none                                            |
| B2        |         7,808 | early bird, group 633.60 (larger than 600)      |
| B3        |         3,623 | early bird, the subtotal is too low for STAGE15 |
| B4        |         4,117 | none, early bird ended at that second           |
| B5        |         7,910 | group 642                                       |
| B6        |        20,444 | group 1,680                                     |
| **Total** |    **51,410** |                                                 |

## Q2. Revenue per business day (Dhaka)

| Day        | Bookings | Revenue (BDT) |
| ---------- | -------- | ------------: |
| 2026-12-30 | B1       |         7,508 |
| 2026-12-31 | B2, B3   |        11,431 |
| 2027-01-01 | B4       |         4,117 |
| 2027-01-10 | B5, B6   |        28,354 |

With UTC days, three bookings fall on the wrong day, because Dhaka is 6 hours ahead:

| Booking | Paid (UTC)       | Paid (Dhaka)     | Day with UTC | Right day  |
| ------- | ---------------- | ---------------- | ------------ | ---------- |
| B2      | 12-30 18:15      | 12-31 00:15      | 2026-12-30   | 2026-12-31 |
| B4      | 12-31 18:00      | 01-01 00:00      | 2026-12-31   | 2027-01-01 |
| B5      | 01-09 18:00      | 01-10 00:00      | 2027-01-09   | 2027-01-10 |

## Q3. B5 step by step

Seats D-5, D-6, D-7 (GOLD) and H-8 (SILVER), held at 2027-01-10 00:00:00 in Dhaka.

| Step             | Calculation                                          |  Amount (BDT) |
| ---------------- | ---------------------------------------------------- | ------------: |
| 1. Gross         | 3 x 2,250 + 1,275                                    |      8,025.00 |
| 2. Early bird    | ended on 2027-01-01, so the subtotal stays the same  |          0.00 |
| 3. Discount      | group, 4 seats: 8% of 8,025                          |        642.00 |
| 4. Service fee   | 2.5% of 7,383 = 184.58, more than the maximum of 150 |        150.00 |
| 5. VAT           | 5% of (7,383 + 150)                                  |        376.65 |
| 6. Payable       | 7,383 + 150 + 376.65 = 7,909.65, rounded             |  **7,910.00** |

STAGE15 does not apply, because it is valid only **before** 2027-01-10 00:00 in Dhaka. The hold was made at exactly that
second (18:00 UTC on 9 January), so the coupon had just ended. One second earlier it would have been compared with the
group discount, and 642 would still have won against the coupon, which is capped at 600.

## Q4. B2 cancels C-3 and C-4

At 2027-01-12T13:00:01Z it is 19:00:01 in Dhaka. The event starts on 2027-01-15 at 19:00:00, so 71 hours, 59 minutes and
59 seconds are left. That is one second too late for 90%, so the **50%** tier applies.

| Seat      | Net price | Refund (50%) |
| --------- | --------: | -----------: |
| C-3       |  1,821.60 |       910.80 |
| C-4       |  1,821.60 |       910.80 |
| **Total** |           | **1,821.60** |

## Q5. Occupancy after Q4

| Section | Sold | Seats | Occupancy |
| ------- | ---: | ----: | --------: |
| VIP     |    8 |    20 |    40.00% |
| GOLD    |    5 |    48 |    10.42% |
| SILVER  |    7 |    90 |     7.78% |

## Q6. The row of 12

**4 seats.** For example, seats 3, 6, 9 and 12 are sold. The free seats are then 1-2, 4-5, 7-8 and 10-11, and taking one
seat of any pair leaves the other one alone.

Why it cannot be fewer: look at each group of free seats next to each other.

- One seat: it is already alone, so it can be booked.
- Three or more seats: the seat at the end can be booked, because at least two stay together.
- Two seats: nobody can book just one.

So the row is stuck only when every group has exactly two seats. With `k` sold seats there are at most `k + 1` groups, so
at most `2(k + 1)` free seats. The row has 12 seats, so `k + 2(k + 1) >= 12`, which gives `k >= 3.33`. That means at least
4 seats. The script also tries every possible order of single bookings and finds the same number.

This is the plain rule. My own code allows a customer to take one of the last two seats (decision D2), so there a row
does not get stuck.

## Q7. Signature of evt_1002

```
122db64ebf4ce33508c07469890222bfa31bc97269f8592d17cc77e9f5589b88
```

It is the HMAC-SHA256 of `1798700300.{raw body}`. The same code gives the published signature for the example `evt_1001`.
