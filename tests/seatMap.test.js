const http = require("http");
const express = require("express");
const request = require("supertest");
const { Server } = require("socket.io");
const { io: connect } = require("socket.io-client");
const app = require("../src/app");
const sequelize = require("../src/config/database");
const clock = require("../src/utils/clock");
const socketIO = require("../src/utils/socketIO");
const { eventRoom, publishSeats } = require("../src/realtime/publisher");
const { createHoldLimiter } = require("../src/middlewares/rateLimiter");
const { expireHolds } = require("../src/services/booking.service");
const { User } = require("../src/models");
const { resetVenue, createCustomers, postHold, createToken } = require("./helpers");

jest.mock("../src/queues/ticket.queue");

const HOLD_TIME = "2026-12-31T12:00:00+06:00";

let event;
let seatIds;
let alice;
let bob;

const get = (user, path) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${user.token}`);
const getMap = async (user) => (await get(user, `/events/${event.id}/seats`)).body.data.attributes;
const findSeat = (map, name) => {
  const [label, number] = name.split("-");
  const rows = map.sections.flatMap((section) => section.rows);
  return rows.find((row) => row.label === label).seats.find((seat) => seat.number === Number(number));
};
const hold = (customer, names) =>
  postHold({ customer, body: { eventId: event.id, seatIds: names.map((name) => seatIds[name]) } });

beforeEach(async () => {
  publishSeats.mockReset();
  clock.setNow(HOLD_TIME);
  ({ event, seatIds } = await resetVenue());
  [alice, bob] = await createCustomers(2);
});
afterEach(() => clock.setNow(null));
afterAll(() => sequelize.close());

test("the seat map shows sections, prices and the status of each seat", async () => {
  await hold(alice, ["C-1", "C-2"]);
  const map = await getMap(alice);
  expect(map.event).toMatchObject({ name: "Dhaka Winter Concert", maxSeats: 6 });
  expect(map.sections.map(({ name, price }) => [name, price]).sort()).toEqual([
    ["GOLD", 225000],
    ["SILVER", 127500],
    ["VIP", 350000],
  ]);
  expect(findSeat(map, "C-1")).toMatchObject({ status: "HELD", mine: true });
  expect(findSeat(map, "C-3")).toMatchObject({ status: "AVAILABLE", mine: false });
  expect(findSeat(await getMap(bob), "C-1")).toMatchObject({ status: "HELD", mine: false });

  clock.setNow("2026-12-31T12:08:00+06:00");
  expect(findSeat(await getMap(bob), "C-1").status).toBe("AVAILABLE");
});

test("every change raises the version by one and is published", async () => {
  await hold(alice, ["C-1", "C-2"]);
  expect((await hold(bob, ["C-1", "C-2"])).status).toBe(409); // a refused hold publishes nothing
  await hold(bob, ["D-1", "D-2"]);
  clock.setNow("2026-12-31T12:08:00+06:00");
  await expireHolds();

  const messages = publishSeats.mock.calls.map(([message]) => message);
  expect(messages.map((message) => message.version)).toEqual([1, 2, 3, 4]);
  expect(messages[0].seats).toEqual([
    { id: seatIds["C-1"], status: "HELD" },
    { id: seatIds["C-2"], status: "HELD" },
  ]);
  expect(messages[3].seats.every((seat) => seat.status === "AVAILABLE")).toBe(true);
  expect((await getMap(alice)).version).toBe(4);
});

test("parallel changes get different versions", async () => {
  const customers = await createCustomers(6, "parallel");
  await Promise.all(["C", "D", "E", "F", "G", "H"].map((row, i) => hold(customers[i], [`${row}-1`, `${row}-2`])));
  const versions = publishSeats.mock.calls.map(([message]) => message.version);
  expect(versions.sort()).toEqual([1, 2, 3, 4, 5, 6]);
});

describe("live updates", () => {
  let server;
  let io;
  const sockets = [];

  beforeEach(async () => {
    server = http.createServer(app);
    io = new Server(server, { transports: ["websocket"] });
    socketIO(io);
    // Redis is replaced by a direct call. The room and the message are the same.
    publishSeats.mockImplementation((message) => io.to(eventRoom(message.eventId)).emit("seats", message));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  });
  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.close());
    return io.close();
  });

  const watch = async (user) => {
    const socket = connect(`http://127.0.0.1:${server.address().port}`, {
      transports: ["websocket"],
      auth: { token: user.token },
    });
    sockets.push(socket);
    return { socket, reply: await socket.emitWithAck("watch-event", event.id) };
  };

  test("TC-21: an open map is updated within 1 second, a lost one sees that it is behind", async () => {
    const online = await watch(bob);
    const offline = await watch(alice);
    offline.socket.disconnect();

    const received = new Promise((resolve) => online.socket.once("seats", resolve));
    const started = Date.now();
    await hold(alice, ["C-1", "C-2"]);
    expect(await received).toMatchObject({ eventId: event.id, version: 1 });
    expect(Date.now() - started).toBeLessThan(1000);

    offline.socket.connect();
    expect(offline.reply.version).toBe(0);
    const reply = await offline.socket.emitWithAck("watch-event", event.id);
    expect(reply.version).toBe(1);
    expect(findSeat(await getMap(alice), "C-1").status).toBe("HELD");
  });

  test("an organizer cannot watch the event of somebody else", async () => {
    const other = await User.create({ email: "other@example.com", password: "password1", role: "organizer" });
    expect((await watch({ token: createToken(other) })).reply).toEqual({ error: "Event not found" });
  });
});

test("organizers only see their own events", async () => {
  const owner = { token: createToken(await User.findByEmail("organizer@example.com")) };
  const other = {
    token: createToken(await User.create({ email: "other@example.com", password: "password1", role: "organizer" })),
  };
  const eventsOf = async (user) => (await get(user, "/events")).body.data.attributes.events;
  expect(await eventsOf(owner)).toHaveLength(1);
  expect(await eventsOf(other)).toHaveLength(0);
  expect(await eventsOf(alice)).toHaveLength(1);
  expect((await get(other, `/events/${event.id}/seats`)).status).toBe(404);
});

test("customers list only their own bookings, newest first", async () => {
  await hold(alice, ["C-1", "C-2"]);
  await hold(alice, ["D-1", "D-2"]);
  await hold(bob, ["E-1", "E-2"]);
  const { bookings } = (await get(alice, "/bookings")).body.data.attributes;
  expect(bookings.map((booking) => booking.seats.map((seat) => seat.name))).toEqual([
    ["D-1", "D-2"],
    ["C-1", "C-2"],
  ]);
});

test("holds are limited per account", async () => {
  const limited = express();
  limited.use((req, res, next) => {
    req.user = { id: req.get("user") };
    next();
  });
  limited.post("/", createHoldLimiter(2), (req, res) => res.sendStatus(201));
  limited.use((err, req, res, next) => res.sendStatus(err.statusCode)); // eslint-disable-line no-unused-vars

  const post = async (user) => (await request(limited).post("/").set("user", user)).status;
  expect([await post("a"), await post("a"), await post("a")]).toEqual([201, 201, 429]);
  expect(await post("b")).toBe(201);
});
