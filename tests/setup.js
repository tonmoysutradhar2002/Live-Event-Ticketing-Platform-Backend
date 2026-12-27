// The tests do not need Redis, so messages to the open seat maps are only recorded
process.env.HOLDS_PER_MINUTE = "100000";
jest.mock("../src/realtime/publisher", () => ({
  ...jest.requireActual("../src/realtime/publisher"),
  publishSeats: jest.fn(),
}));
