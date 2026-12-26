const { priceBooking, refundSeat } = require("../src/pricing/engine");
const { venue, event, promotions: seedPromotions } = require("../src/seeds/dhakaWinterConcert");

// The seed data in the shape the engine expects. A section name is used as its id.
const promotions = seedPromotions.map(({ sections, ...promotion }) => ({
  ...promotion,
  sectionIds: sections,
}));
const rowLabels = venue.sections.flatMap((section) => section.rows);

const toSeat = (id) => {
  const [label, number] = id.split("-");
  const section = venue.sections.find(({ rows }) => rows.includes(label));
  return {
    id,
    sectionId: section.name,
    price: section.price,
    rowPosition: rowLabels.indexOf(label),
    number: Number(number),
  };
};
const price = (seats, at, coupon = "STAGE15") =>
  priceBooking(seats.map(toSeat), promotions, coupon, at, event);

const bdt = (amount) => Math.round(amount * 100);

const X = ["C-1", "C-2", "G-1", "G-2", "G-3"];
const Y = ["A-1", "A-2", "A-3", "A-4", "A-5", "A-6"];
const Z = ["H-1", "H-2", "H-3", "H-4"];
const LAST_EARLY_BIRD = "2026-12-31T23:59:59+06:00";
const NEW_YEAR = "2027-01-01T00:00:00+06:00";

test("TC-08: X with early bird, the coupon wins", () => {
  expect(price(X, LAST_EARLY_BIRD)).toMatchObject({
    gross: bdt(8325),
    earlyBird: bdt(999),
    subtotal: bdt(7326),
    discount: bdt(600),
    discountCode: "STAGE15",
    serviceFee: bdt(150),
    vat: bdt(343.8),
    payable: bdt(7220),
  });
});

test("TC-09: X without early bird, the group discount wins", () => {
  expect(price(X, NEW_YEAR)).toMatchObject({
    earlyBird: 0,
    subtotal: bdt(8325),
    discount: bdt(666),
    discountCode: "GROUP",
    serviceFee: bdt(150),
    vat: bdt(390.45),
    payable: bdt(8199),
  });
});

test("TC-10: Y gets the group discount", () => {
  expect(price(Y, NEW_YEAR)).toMatchObject({
    discount: bdt(1680),
    discountCode: "GROUP",
    vat: bdt(973.5),
    payable: bdt(20444),
  });
});

test("TC-11: the subtotal of Z is too low for the coupon", () => {
  expect(price(Z, LAST_EARLY_BIRD)).toMatchObject({
    subtotal: bdt(4488),
    discount: bdt(359.04),
    discountCode: "GROUP",
    serviceFee: bdt(103.22),
    vat: bdt(211.61),
    payable: bdt(4444),
  });
});

describe("net prices", () => {
  const expected = [
    { id: "C-1", price: bdt(2250), netPrice: bdt(1817.83) },
    { id: "C-2", price: bdt(2250), netPrice: bdt(1817.84) },
    { id: "G-1", price: bdt(1275), netPrice: bdt(1030.11) },
    { id: "G-2", price: bdt(1275), netPrice: bdt(1030.11) },
    { id: "G-3", price: bdt(1275), netPrice: bdt(1030.11) },
  ];

  test("TC-12: the net prices of the TC-08 booking", () => {
    expect(price(X, LAST_EARLY_BIRD).seats).toEqual(expected);
  });

  test("the order in which seats are selected does not matter", () => {
    expect(price([...X].reverse(), LAST_EARLY_BIRD).seats).toEqual(expected);
  });

  test("they always add up to subtotal - discount", () => {
    const all = [...X, ...Y, ...Z];
    for (let start = 0; start < all.length; start += 1) {
      for (let size = 1; size <= 6 && start + size <= all.length; size += 1) {
        for (const at of [LAST_EARLY_BIRD, NEW_YEAR]) {
          const result = price(all.slice(start, start + size), at);
          const total = result.seats.reduce((sum, seat) => sum + seat.netPrice, 0);
          expect(total).toBe(result.subtotal - result.discount);
        }
      }
    }
  });
});

describe("refunds", () => {
  // The event starts on 15 January 2027 at 19:00
  const refund = (netPrice, at) => refundSeat(bdt(netPrice), event, at);

  test("TC-13: exactly 72 hours before the event is 90%", () => {
    const at = "2027-01-12T19:00:00+06:00";
    const c1 = refund(1817.83, at);
    const g3 = refund(1030.11, at);
    expect(c1).toEqual({ percentBps: 9000, amount: bdt(1636.05) });
    expect(g3).toEqual({ percentBps: 9000, amount: bdt(927.1) });
    expect(c1.amount + g3.amount).toBe(bdt(2563.15));
  });

  test("TC-13: one second later is 50%", () => {
    const at = "2027-01-12T19:00:01+06:00";
    const c1 = refund(1817.83, at);
    const g3 = refund(1030.11, at);
    expect(c1).toEqual({ percentBps: 5000, amount: bdt(908.92) });
    expect(g3).toEqual({ percentBps: 5000, amount: bdt(515.06) });
    expect(c1.amount + g3.amount).toBe(bdt(1423.98));
  });

  test("less than 24 hours before the event is 0%", () => {
    expect(refund(1000, "2027-01-14T19:00:00+06:00").percentBps).toBe(5000);
    expect(refund(1000, "2027-01-14T19:00:01+06:00")).toEqual({ percentBps: 0, amount: 0 });
    expect(refund(1000, "2027-01-15T20:00:00+06:00")).toEqual({ percentBps: 0, amount: 0 });
  });
});

describe("limits", () => {
  test("STAGE15 ends on 10 January 2027 at 00:00", () => {
    const seats = ["C-1", "C-2", "C-3"];
    expect(price(seats, "2027-01-09T23:59:59+06:00").discount).toBe(bdt(600));
    expect(price(seats, "2027-01-10T00:00:00+06:00").discount).toBe(0);
  });

  test("the coupon must be entered", () => {
    expect(price(["C-1", "C-2", "C-3"], NEW_YEAR, null).discount).toBe(0);
    expect(price(["C-1", "C-2", "C-3"], NEW_YEAR, "WRONG").discount).toBe(0);
  });

  test("the service fee is at least 40 BDT", () => {
    expect(price(["G-1"], NEW_YEAR).serviceFee).toBe(bdt(40));
  });

  test("the group discount wins a tie", () => {
    const tie = [
      { code: "SAME", type: "COUPON", percentBps: 800 },
      { code: "GROUP", type: "GROUP", percentBps: 800, minSeats: 4 },
    ];
    expect(priceBooking(Z.map(toSeat), tie, "SAME", NEW_YEAR, event).discountCode).toBe("GROUP");
  });
});
