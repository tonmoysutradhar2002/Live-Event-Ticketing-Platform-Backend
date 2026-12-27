const { Queue } = require("bullmq");
const config = require("../config/config");
const logger = require("../config/logger");

const QUEUE_NAME = "tickets";

let queue;
// Connects on first use, so tests do not need Redis
const getQueue = () => {
  queue = queue || new Queue(QUEUE_NAME, { connection: { url: config.redisUrl } });
  return queue;
};

// Never throws. If Redis is down, the worker finds the booking later (see createMissingTickets).
const addTicketJob = async (bookingId) => {
  try {
    await getQueue().add("create", { bookingId }, {
      attempts: 5,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true,
    });
  } catch (err) {
    logger.error(`Could not queue tickets for booking ${bookingId}: ${err.message}`);
  }
};

module.exports = { QUEUE_NAME, addTicketJob };
