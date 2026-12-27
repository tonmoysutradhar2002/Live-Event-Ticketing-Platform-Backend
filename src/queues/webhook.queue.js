// Webhooks that the fake gateway still has to send. They are kept in Redis, so a restart loses none.
const { Queue } = require("bullmq");
const config = require("../config/config");

const QUEUE_NAME = "gateway-webhooks";

let queue;
// Connects on first use, so tests do not need Redis
const getQueue = () => {
  queue = queue || new Queue(QUEUE_NAME, { connection: { url: config.redisUrl } });
  return queue;
};

const addWebhook = (body, delay = 0) =>
  getQueue().add("send", { body }, {
    delay,
    attempts: 6, // the first try and 5 retries
    backoff: { type: "exponential", delay: 2000 }, // 2, 4, 8, 16 and 32 seconds
    removeOnComplete: true,
  });

module.exports = { QUEUE_NAME, addWebhook };
