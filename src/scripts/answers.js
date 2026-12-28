// npm run answers     prints the numbers of ANSWERS.md, with the same code as the API. No database needed.
const { DateTime } = require("luxon");
const concert = require("../seeds/dhakaWinterConcert");
const sampleBookings = require("../seeds/sampleBookings");
const { priceBooking, refundSeat } = require("../pricing/engine");
const { sign } = require("../utils/signature");

const bdt = (poisha) => (poisha / 100).toFixed(2);
const title = (text) => console.log(`\n${text}`);

// The seats and promotions of the seed file, with section names as ids
const { sections } = concert.venue;
const seatByName = new Map();
let rowPosition = 0;
sections.forEach(({ name: sectionId, price, rows, seatsPerRow }) =>
  rows.forEach((label) => {
    rowPosition += 1;
    for (let number = 1; number <= seatsPerRow; number += 1) {
      const id = `${label}-${number}`;
      seatByName.set(id, { id, sectionId, price, rowPosition, number });
    }
  })
);
const promotions = concert.promotions.map((promotion) => ({ ...promotion, sectionIds: promotion.sections }));

const priced = sampleBookings.map((booking) => ({
  ...booking,
  price: priceBooking(booking.seats.map((name) => seatByName.get(name)), promotions, booking.coupon, booking.at, concert.event),
}));
const find = (name) => priced.find((booking) => booking.name === name);

title("Q1. Payable");
priced.forEach(({ name, price }) => console.log(name, bdt(price.payable)));
console.log("Total", bdt(priced.reduce((total, { price }) => total + price.payable, 0)));

title("Q2. Revenue per day");
const dayIn = (at, zone) => DateTime.fromISO(at, { zone }).toISODate();
const revenue = {};
priced.forEach(({ name, at, price }) => {
  const day = dayIn(at, "Asia/Dhaka");
  revenue[day] = (revenue[day] ?? 0) + price.payable;
  const utcDay = dayIn(at, "utc");
  console.log(name, "Dhaka", day, "UTC", utcDay, day === utcDay ? "" : "<- wrong day with UTC");
});
Object.entries(revenue).forEach(([day, amount]) => console.log(day, bdt(amount)));

title("Q3. B5");
const { seats: b5Seats, discountCode, ...b5 } = find("B5").price;
Object.entries(b5).forEach(([step, amount]) => console.log(step, bdt(amount)));
console.log("discount from", discountCode);
b5Seats.forEach(({ id, netPrice }) => console.log(id, "net", bdt(netPrice)));

title("Q4. B2 cancels C-3 and C-4 at 2027-01-12T13:00:01Z");
const refunds = find("B2")
  .price.seats.filter(({ id }) => ["C-3", "C-4"].includes(id))
  .map((seat) => ({ ...seat, ...refundSeat(seat.netPrice, concert.event, "2027-01-12T13:00:01Z") }));
refunds.forEach(({ id, netPrice, percentBps, amount }) =>
  console.log(id, "net", bdt(netPrice), `x ${percentBps / 100}% =`, bdt(amount))
);
console.log("Refund", bdt(refunds.reduce((total, { amount }) => total + amount, 0)));

title("Q5. Occupancy after Q4");
const soldSeats = sampleBookings.flatMap(({ seats }) => seats).filter((name) => !["C-3", "C-4"].includes(name));
sections.forEach(({ name, rows, seatsPerRow }) => {
  const sold = soldSeats.filter((seat) => seatByName.get(seat).sectionId === name).length;
  const capacity = rows.length * seatsPerRow;
  console.log(name, `${sold} / ${capacity} =`, `${((sold * 100) / capacity).toFixed(2)}%`);
});

title("Q6. Fewest single seats sold before a row of 12 is stuck");
// The plain rule of the question, without the exception of decision D2.
// It tries every order in which single customers can buy, one more seat at a time.
const SEATS = Array.from({ length: 12 }, (_, i) => i + 1);
const isFree = (taken, seat) => SEATS.includes(seat) && !taken.includes(seat);
const isLonely = (taken, seat) => isFree(taken, seat) && !isFree(taken, seat - 1) && !isFree(taken, seat + 1);
const canBook = (taken, seat) =>
  isFree(taken, seat) &&
  [seat - 1, seat + 1].every((next) => isLonely(taken, next) || !isLonely([...taken, seat], next));

let arrangements = [[]];
let stuck = [];
while (stuck.length === 0) {
  const next = new Map();
  arrangements.forEach((taken) =>
    SEATS.filter((seat) => canBook(taken, seat)).forEach((seat) => {
      const more = [...taken, seat].sort((x, y) => x - y);
      next.set(more.join(", "), more);
    })
  );
  arrangements = [...next.values()];
  stuck = arrangements.filter((taken) => taken.length < 12 && !SEATS.some((seat) => canBook(taken, seat)));
}
console.log(stuck[0].length, "seats. Arrangements (sold seats):");
stuck.forEach((taken) => console.log(taken.join(", ")));

title("Q7. Signature of evt_1002");
const SECRET = "whsec_fullstack_test"; // the test secret from the assessment
const example = '{"event_id":"evt_1001","type":"payment.succeeded","payment_ref":"PAY-1001","amount":7220}';
const body = '{"event_id":"evt_1002","type":"payment.failed","payment_ref":"PAY-1002","amount":4060}';
console.log("evt_1001 (given example)", sign("1798700000", example, SECRET));
console.log("evt_1002", sign("1798700300", body, SECRET));
