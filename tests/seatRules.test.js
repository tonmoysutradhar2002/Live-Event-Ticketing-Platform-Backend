const { checkSelection } = require("../src/services/seatRules.service");

// Seat ids are the same as the names, for example "C-7"
const createRow = (label, size, takenNumbers = []) => ({
  label,
  seats: Array.from({ length: size }, (_, i) => ({
    id: `${label}-${i + 1}`,
    number: i + 1,
    taken: takenNumbers.includes(i + 1),
  })),
});

const check = (row, seats) => checkSelection([row].flat(), seats, 6);
const lonelySeats = (row, seats) =>
  check(row, seats)
    .filter((violation) => violation.rule === "LONELY_SEAT")
    .flatMap((violation) => violation.seats);

describe("at most 6 seats", () => {
  test("TC-01: 7 seats are blocked", () => {
    const seats = [1, 2, 3, 4, 5, 6, 7].map((number) => `C-${number}`);
    expect(check(createRow("C", 12), seats)).toEqual([
      { rule: "MAX_SEATS", seats, message: "You can book at most 6 seats" },
    ]);
  });

  test("6 seats are allowed", () => {
    expect(check(createRow("A", 10), ["A-1", "A-2", "A-3", "A-4", "A-5", "A-6"])).toEqual([]);
  });
});

describe("no lonely seat", () => {
  test("TC-02: C-6, C-7 leaves C-5 alone, but C-5, C-6 is fine", () => {
    const row = createRow("C", 12, [1, 2, 3, 4]);
    expect(check(row, ["C-6", "C-7"])).toEqual([
      { rule: "LONELY_SEAT", seats: ["C-5"], message: "This selection leaves seat C-5 alone" },
    ]);
    expect(check(row, ["C-5", "C-6"])).toEqual([]);
  });

  test("TC-03: D-2, D-3, D-5 leaves D-1 and D-4 alone", () => {
    expect(lonelySeats(createRow("D", 12), ["D-2", "D-3", "D-5"])).toEqual(["D-1", "D-4"]);
  });

  test("TC-04: a seat that was already alone can be booked", () => {
    expect(check(createRow("F", 12, [1, 3]), ["F-2"])).toEqual([]);
  });

  test("a seat that was already alone is not reported for another selection", () => {
    expect(check(createRow("F", 12, [1, 3]), ["F-4", "F-5"])).toEqual([]);
  });

  test("the wall counts at the end of the row too", () => {
    expect(lonelySeats(createRow("C", 12), ["C-10", "C-11"])).toEqual(["C-12"]);
  });

  test("the last seat of one row is not next to the first seat of another", () => {
    const rows = [createRow("A", 10), createRow("B", 10)];
    expect(lonelySeats(rows, ["A-9", "B-2"])).toEqual(["A-10", "B-1"]);
  });
});

describe("D2: only two free seats are left side by side", () => {
  test("one customer may take either of them", () => {
    const row = createRow("C", 12, [1, 2, 3, 6, 7, 8, 9, 10, 11, 12]);
    expect(check(row, ["C-4"])).toEqual([]);
    expect(check(row, ["C-5"])).toEqual([]);
  });

  test("with three free seats the rule still applies", () => {
    const row = createRow("C", 12, [1, 2, 3, 7, 8, 9, 10, 11, 12]);
    expect(lonelySeats(row, ["C-5"])).toEqual(["C-4", "C-6"]);
    expect(lonelySeats(row, ["C-4", "C-5"])).toEqual(["C-6"]);
    expect(check(row, ["C-4"])).toEqual([]);
  });
});

test("all violations are returned at once", () => {
  const seats = [2, 3, 4, 5, 6, 7, 8].map((number) => `C-${number}`);
  expect(check(createRow("C", 12), seats).map((violation) => violation.rule)).toEqual([
    "MAX_SEATS",
    "LONELY_SEAT",
  ]);
});
