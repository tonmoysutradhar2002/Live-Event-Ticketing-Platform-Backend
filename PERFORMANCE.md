# Report performance

Every report answers in less than 300 ms with 200,000 paid bookings in one event.

## How to repeat it

```sh
npm run seed
npm run seed:big
```

`seed:big` adds the "Load Test Concert": 200,000 paid bookings (4,000 of them cancelled later), 400,000 booked seats,
20,000 customers, 420,000 seats in 4 sections, spread over 90 days. It takes about 2 minutes. Use a separate database for
it (`DB_NAME`), because nobody can work with a seat map of that size.

## Results

Time of the whole HTTP request on the server, 20 requests each after 2 warm-up requests, in milliseconds.
Laptop with an Intel i5-1135G7 and 8 GB of memory, PostgreSQL 17 on the same machine.

| Report                                  | Median | Slowest | Queries |
| --------------------------------------- | -----: | ------: | ------: |
| Daily sales, 91 days                    |     88 |     137 |       3 |
| Sections, 91 days                       |    136 |     288 |       4 |
| Daily sales, 7 days                     |     22 |      34 |       3 |
| Sections, 7 days                        |     93 |     138 |       4 |
| Booking list, 10 rows                   |     13 |      25 |       3 |
| Booking list, 100 rows                  |     20 |      38 |       3 |
| Booking list, page 5,001 (20 per page)  |     12 |      26 |       3 |
| Booking list, search for one email      |     10 |      15 |       3 |
| Booking list, search for a part         |     28 |      35 |       3 |
| Booking list, only cancelled            |     12 |      15 |       3 |
| Payment problems                        |      6 |       9 |       3 |

The number of queries does not depend on the number of rows. Two of them are the same everywhere: who is signed in, and
does this event belong to them. `tests/report.test.js` checks it with 10 and 100 rows.

The very first request after loading the data was slower, about 1 second, because PostgreSQL had to read from the disk.

## The slowest query: seats sold per section

### Before

Five tables were joined to find the section of every sold seat, and all seats of the venue were joined once more to count
the capacity. No index helps here, because almost every row is needed. `EXPLAIN ANALYZE`, shortened:

```
Sort (actual time=651.717..663.092 rows=4)
  ->  Hash Join
        ->  Merge Left Join
              ->  Finalize GroupAggregate (actual time=225.549..225.639 rows=4)      -- capacity
                    ->  Hash Join (actual time=4.282..110.891 rows=140000 loops=3)
                          ->  Parallel Seq Scan on seats
                          ->  Seq Scan on seat_rows
              ->  Finalize GroupAggregate (actual time=425.990..437.276 rows=4)      -- sold
                    ->  Hash Join (actual time=232.817..367.097 rows=130666 loops=3)
                          ->  Parallel Hash Join (actual time=230.169..337.508 rows=130666 loops=3)
                                ->  Parallel Seq Scan on seats
                                ->  Parallel Hash Join (actual time=46.548..177.771 rows=130666 loops=3)
                                      ->  Hash Anti Join
                                            ->  Parallel Seq Scan on booking_seats
                                            ->  Seq Scan on refunds
                                      ->  Parallel Seq Scan on bookings
                          ->  Seq Scan on seat_rows
Execution Time: 663.828 ms
```

### What changed

- `booking_seats` now has `event_id`, `section_id` and `sold_at`. `sold_at` is set in the same transaction as the payment
  and emptied in the same transaction as a cancellation. The report reads one table instead of five.
- Capacity and sold seats are two separate queries that run at the same time.

The price for this: three more columns, and the payment and the cancellation must keep `sold_at` right. The tests check
the report after a cancellation.

### After

```
Finalize GroupAggregate (actual time=180.728..188.784 rows=4)                       -- sold
  ->  Gather Merge
        ->  Partial HashAggregate (actual time=103.760..103.762 rows=4 loops=3)
              ->  Parallel Seq Scan on booking_seats (actual time=0.040..64.365 rows=130666 loops=3)
                    Filter: (sold_at >= ... AND sold_at < ... AND event_id = ...)
Execution Time: 188.844 ms

Sort (actual time=142.950..142.954 rows=4)                                          -- capacity
  ->  HashAggregate
        ->  Nested Loop (actual time=0.301..139.157 rows=7000)
              ->  Hash Join (actual time=0.121..4.740 rows=7000)
              ->  Aggregate (actual time=0.019..0.019 rows=1 loops=7000)
                    ->  Index Only Scan using seats_row_id_number_key on seats
Execution Time: 143.039 ms
```

`EXPLAIN ANALYZE` itself adds time. The sequential scan is right here: the date range contains almost all rows of the
table.

## The other changes

| Report       | Before | After | Change                                                                                  |
| ------------ | -----: | ----: | --------------------------------------------------------------------------------------- |
| Sections     | 784 ms | 173 ms | See above                                                                               |
| Daily sales  | 538 ms | 91 ms | One small index range per day, instead of converting and sorting 200,000 times on disk |
| Booking list | 217 ms |  5 ms | Index `bookings_sales_idx (event_id, paid_at DESC, id DESC)`                            |
| Email search | 186 ms | 22 ms | Trigram index `users_email_search_idx`, for a part of the address                       |
| Payment problems | 185 ms | 4 ms | Small index with only the problem payments                                            |

These are medians of 7 runs of the service function, without HTTP. The worker also got an index for expired holds
(`bookings_held_idx`), because it looks for them every second.

## Deep pages

The booking list does not use `OFFSET`. It remembers the last booking of the page before. `OFFSET 99980` took 349 ms for
the same 20 rows, because the database read 100,000 rows first. The reason is in [DECISIONS.md](DECISIONS.md), C4.
