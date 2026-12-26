// Pricing engine. Pure functions: no database and no clock.
// All money is integer poisha. All percentages are basis points (250 = 2.5%).

const BPS = 10000;
const POISHA_PER_BDT = 100;
const MS_PER_HOUR = 60 * 60 * 1000;

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

// Percentage of an amount, rounded half-up to the nearest poisha
const percentOf = (amount, bps) => Math.floor((amount * bps + BPS / 2) / BPS);

// Rounded half-up to whole BDT, still in poisha
const roundToBdt = (amount) =>
  Math.floor((amount + POISHA_PER_BDT / 2) / POISHA_PER_BDT) * POISHA_PER_BDT;

const isActive = (promotion, at) =>
  !promotion.endsAt || new Date(at) < new Date(promotion.endsAt);

// P1: the early bird discount of one seat
const earlyBirdFor = (seat, promotions, at) => {
  const discounts = promotions
    .filter((promotion) => promotion.type === "EARLY_BIRD" && isActive(promotion, at))
    .filter(({ sectionIds }) => !sectionIds || sectionIds.includes(seat.sectionId))
    .map((promotion) => percentOf(seat.price, promotion.percentBps));
  return Math.max(0, ...discounts);
};

// P2 or P3: only the larger one applies, and P2 (GROUP) wins a tie
const bestBookingDiscount = ({ promotions, coupon, at, seatCount, subtotal }) => {
  const options = promotions
    .filter(({ type, code }) => type === "GROUP" || (type === "COUPON" && code === coupon))
    .filter((promotion) => isActive(promotion, at))
    .filter(({ minSeats }) => seatCount >= (minSeats ?? 0))
    .filter(({ minSubtotal }) => subtotal >= (minSubtotal ?? 0))
    .map(({ type, code, percentBps, maxDiscount }) => ({
      type,
      code,
      amount: Math.min(percentOf(subtotal, percentBps), maxDiscount ?? Infinity),
    }));

  options.sort((a, b) => b.amount - a.amount || (a.type === "GROUP" ? -1 : 1));
  return options[0] ?? { code: null, amount: 0 };
};

// Splits the discount over the seats, in proportion to their prices.
// Every share is rounded down, then the poisha left over go to the largest remainders.
const splitDiscount = (discount, prices) => {
  const total = sum(prices);
  if (total === 0) {
    return prices.map(() => 0);
  }
  const shares = prices.map((price) => Math.floor((discount * price) / total));
  const left = discount - sum(shares);

  prices
    .map((price, index) => ({ index, remainder: (discount * price) % total }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index) // tie: the earlier seat
    .slice(0, left)
    .forEach(({ index }) => {
      shares[index] += 1;
    });
  return shares;
};

/**
 * seats:      [{ id, sectionId, price, rowPosition, number }]
 * promotions: rows of the promotions table
 * coupon:     the code the customer entered, or null
 * at:         server time when the hold was created
 * fees:       the event: { feeBps, feeMin, feeMax, vatBps }
 */
const priceBooking = (seats, promotions, coupon, at, fees) => {
  const sorted = [...seats].sort((a, b) => a.rowPosition - b.rowPosition || a.number - b.number);

  // 1. Gross
  const gross = sum(sorted.map((seat) => seat.price));

  // 2. Early bird
  const prices = sorted.map((seat) => seat.price - earlyBirdFor(seat, promotions, at));
  const subtotal = sum(prices);

  // 3. Booking discount
  const { code: discountCode, amount: discount } = bestBookingDiscount({
    promotions,
    coupon,
    at,
    seatCount: sorted.length,
    subtotal,
  });
  const netTotal = subtotal - discount;

  // 4. Service fee, 5. VAT, 6. Payable
  const serviceFee = Math.min(Math.max(percentOf(netTotal, fees.feeBps), fees.feeMin), fees.feeMax);
  const vat = percentOf(netTotal + serviceFee, fees.vatBps);
  const payable = roundToBdt(netTotal + serviceFee + vat);

  const shares = splitDiscount(discount, prices);
  return {
    gross,
    earlyBird: gross - subtotal,
    subtotal,
    discount,
    discountCode,
    serviceFee,
    vat,
    payable,
    seats: sorted.map((seat, index) => ({
      id: seat.id,
      price: seat.price,
      netPrice: prices[index] - shares[index],
    })),
  };
};

/**
 * Refund for one cancelled seat. The service fee and VAT are not refunded.
 *
 * netPrice: the net price saved with the booking
 * event:    { startsAt, refundTiers: [{ hours, bps }] }
 * at:       server time of the cancellation
 */
const refundSeat = (netPrice, event, at) => {
  const hoursLeft = (new Date(event.startsAt) - new Date(at)) / MS_PER_HOUR;
  const reached = event.refundTiers.filter((tier) => hoursLeft >= tier.hours);
  const percentBps = Math.max(0, ...reached.map((tier) => tier.bps));
  return { percentBps, amount: percentOf(netPrice, percentBps) };
};

module.exports = { priceBooking, refundSeat };
