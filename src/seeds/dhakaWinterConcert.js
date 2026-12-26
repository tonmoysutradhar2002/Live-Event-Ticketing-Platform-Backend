// Seed data only. To load another venue, copy this file, change it and run:
//   npm run seed -- path/to/file.js
const bdt = (amount) => amount * 100; // the database stores poisha

module.exports = {
  venue: {
    name: "Dhaka Concert Hall",
    sections: [
      { name: "VIP", price: bdt(3500), rows: ["A", "B"], seatsPerRow: 10 },
      { name: "GOLD", price: bdt(2250), rows: ["C", "D", "E", "F"], seatsPerRow: 12 },
      { name: "SILVER", price: bdt(1275), rows: ["G", "H", "J", "K", "L", "M"], seatsPerRow: 15 },
    ],
  },

  event: {
    name: "Dhaka Winter Concert",
    startsAt: "2027-01-15T19:00:00+06:00",
    maxSeats: 6,
    holdMinutes: 8,
    feeBps: 250, // 2.5%
    feeMin: bdt(40),
    feeMax: bdt(150),
    vatBps: 500, // 5%
    refundTiers: [
      { hours: 72, bps: 9000 },
      { hours: 24, bps: 5000 },
    ],
  },

  promotions: [
    {
      code: "EARLYBIRD",
      type: "EARLY_BIRD",
      percentBps: 1200,
      sections: ["GOLD", "SILVER"],
      endsAt: "2027-01-01T00:00:00+06:00",
    },
    { code: "GROUP", type: "GROUP", percentBps: 800, minSeats: 4 },
    {
      code: "STAGE15",
      type: "COUPON",
      percentBps: 1500,
      minSubtotal: bdt(5000),
      maxDiscount: bdt(600),
      endsAt: "2027-01-10T00:00:00+06:00",
    },
  ],
};
