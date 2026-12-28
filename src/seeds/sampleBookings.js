// The six paid bookings of the assessment (Appendix B). Hold time = payment time.
const COUPON = "STAGE15";

module.exports = [
  { name: "B1", at: "2026-12-30T17:45:00Z", seats: ["A-1", "A-2"], coupon: null },
  { name: "B2", at: "2026-12-30T18:15:00Z", seats: ["C-1", "C-2", "C-3", "C-4"], coupon: COUPON },
  { name: "B3", at: "2026-12-31T17:59:59Z", seats: ["G-1", "G-2", "G-3"], coupon: COUPON },
  { name: "B4", at: "2026-12-31T18:00:00Z", seats: ["G-4", "G-5", "G-6"], coupon: COUPON },
  { name: "B5", at: "2027-01-09T18:00:00Z", seats: ["D-5", "D-6", "D-7", "H-8"], coupon: COUPON },
  { name: "B6", at: "2027-01-10T06:30:00Z", seats: ["A-3", "A-4", "A-5", "A-6", "A-7", "A-8"], coupon: null },
];
