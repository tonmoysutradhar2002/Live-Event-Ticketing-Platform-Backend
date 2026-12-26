// Seat selection rules. Pure functions: no database and no clock.

// How many free seats are next to each other around this seat, itself included
const freeBlockSize = (seats, index) => {
  let start = index;
  let end = index;
  while (start > 0 && !seats[start - 1].taken) start -= 1;
  while (end < seats.length - 1 && !seats[end + 1].taken) end += 1;
  return end - start + 1;
};

// Free seats that become single because of this selection
const findNewLonelySeats = (seats, selectedIds) => {
  const after = seats.map((seat) => ({ ...seat, taken: seat.taken || selectedIds.has(seat.id) }));

  return after.filter((seat, index) => {
    if (seat.taken || freeBlockSize(after, index) > 1) {
      return false;
    }
    // 1: it was already alone. 2: only two seats were left here, so one customer may take
    // either of them (decision D2).
    return freeBlockSize(seats, index) > 2;
  });
};

/**
 * Returns every broken rule, or an empty list when the selection is fine.
 *
 * rows: all the rows that contain a selected seat, each with ALL its seats in order:
 *   [{ label: "C", seats: [{ id, number, taken }] }]
 *   "taken" means sold or held by somebody.
 */
const checkSelection = (rows, seatIds, maxSeats) => {
  const selectedIds = new Set(seatIds);
  const name = (row, seat) => `${row.label}-${seat.number}`;
  const violations = [];

  if (selectedIds.size > maxSeats) {
    violations.push({
      rule: "MAX_SEATS",
      seats: rows.flatMap((row) =>
        row.seats.filter((seat) => selectedIds.has(seat.id)).map((seat) => name(row, seat))
      ),
      message: `You can book at most ${maxSeats} seats`,
    });
  }

  rows.forEach((row) => {
    findNewLonelySeats(row.seats, selectedIds).forEach((seat) => {
      violations.push({
        rule: "LONELY_SEAT",
        seats: [name(row, seat)],
        message: `This selection leaves seat ${name(row, seat)} alone`,
      });
    });
  });

  return violations;
};

module.exports = { checkSelection };
