// Background jobs. Runs as its own process: npm run worker
const { Worker } = require("bullmq");
const config = require("./config/config");
const logger = require("./config/logger");
const sequelize = require("./config/database");
const { QUEUE_NAME: WEBHOOK_QUEUE } = require("./queues/webhook.queue");
const { QUEUE_NAME: TICKET_QUEUE } = require("./queues/ticket.queue");
const { sendWebhook } = require("./services/gateway.service");
const { createTickets, createMissingTickets } = require("./services/ticket.service");
const { expireHolds } = require("./services/booking.service");

const connection = { url: config.redisUrl };

const workers = [
  new Worker(WEBHOOK_QUEUE, (job) => sendWebhook(job.data.body), { connection, concurrency: 5 }),
  new Worker(TICKET_QUEUE, (job) => createTickets(job.data.bookingId), { connection, concurrency: 5 }),
];

workers.forEach((worker) => {
  worker.on("completed", (job) => logger.info(`${worker.name}: job ${job.id} done`));
  worker.on("failed", (job, err) =>
    logger.error(`${worker.name}: job ${job?.id} failed (try ${job?.attemptsMade}): ${err.message}`)
  );
  worker.on("error", (err) => logger.error(`${worker.name}: ${err.message || err.code}`));
});

// Runs a task again and again. The next run waits until the last one is finished.
const repeat = async (task, seconds) => {
  try {
    const count = await task();
    if (count) {
      logger.info(`${task.name}: ${count} bookings`);
    }
  } catch (err) {
    logger.error(`${task.name}: ${err.message}`);
  }
  setTimeout(() => repeat(task, seconds), seconds * 1000);
};
repeat(expireHolds, 1);
repeat(createMissingTickets, 60);
logger.info("Worker started");

const stop = async () => {
  await Promise.all(workers.map((worker) => worker.close()));
  await sequelize.close();
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
