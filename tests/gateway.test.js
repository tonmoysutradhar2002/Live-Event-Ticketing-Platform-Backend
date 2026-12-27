jest.mock("../src/queues/webhook.queue");
const http = require("http");
const request = require("supertest");
const app = require("../src/app");
const config = require("../src/config/config");
const sequelize = require("../src/config/database");
const { addWebhook } = require("../src/queues/webhook.queue");
const { sendWebhook } = require("../src/services/gateway.service");
const { isValidSignature } = require("../src/utils/signature");
const { Payment } = require("../src/models");
const { resetVenue, createCustomers, postHold } = require("./helpers");

let payment;

beforeAll(async () => {
  const { event, seatIds } = await resetVenue();
  const [customer] = await createCustomers(1);
  const res = await postHold({ customer, body: { eventId: event.id, seatIds: [seatIds["C-1"], seatIds["C-2"]] } });
  const { id, price } = res.body.data.attributes.booking;
  payment = await Payment.create({ bookingId: id, paymentRef: "PAY-1", amount: price.payable, status: "PENDING" });
});
beforeEach(() => addWebhook.mockClear());
afterAll(() => sequelize.close());

test("the pay page has four buttons", async () => {
  const res = await request(app).get("/gateway/pay/PAY-1");
  expect(res.status).toBe(200);
  expect(res.text.match(/<button/g)).toHaveLength(4);
  expect((await request(app).get("/gateway/pay/PAY-2")).status).toBe(404);
});

test.each([
  ["succeed", "payment.succeeded", [0]],
  ["fail", "payment.failed", [0]],
  ["twice", "payment.succeeded", [0, 0]],
  ["late", "payment.succeeded", [9 * 60 * 1000]],
])("the %s button", async (action, type, delays) => {
  const res = await request(app).post("/gateway/pay/PAY-1").type("form").send({ action });
  expect(res.status).toBe(303);
  expect(res.headers.location).toBe(`${config.corsOrigin}/bookings/${payment.bookingId}`);

  const calls = addWebhook.mock.calls;
  expect(calls.map(([, delay = 0]) => delay)).toEqual(delays);
  expect(new Set(calls.map(([body]) => body)).size).toBe(1); // both have the same event_id
  expect(JSON.parse(calls[0][0])).toMatchObject({ type, payment_ref: "PAY-1", amount: payment.amount / 100 });
});

test("a webhook is signed, and an answer that is not 2xx is an error so that it is retried", async () => {
  const received = [];
  const answers = [500, 200];
  const shop = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      received.push({ headers: req.headers, rawBody: Buffer.concat(chunks) });
      res.writeHead(answers.shift()).end();
    });
  });
  await new Promise((resolve) => shop.listen(0, "127.0.0.1", resolve));
  const originalUrl = config.gateway.webhookUrl;
  config.gateway.webhookUrl = `http://127.0.0.1:${shop.address().port}`;

  await expect(sendWebhook('{"event_id":"evt_1"}')).rejects.toThrow("500");
  await sendWebhook('{"event_id":"evt_1"}');
  config.gateway.webhookUrl = originalUrl;
  await new Promise((resolve) => {
    shop.close(resolve);
    shop.closeAllConnections();
  });

  expect(received).toHaveLength(2);
  received.forEach(({ headers, rawBody }) =>
    expect(
      isValidSignature({
        timestamp: headers["x-timestamp"],
        signature: headers["x-signature"],
        rawBody,
        secret: config.webhookSecret,
        now: new Date(),
      })
    ).toBe(true)
  );
});
