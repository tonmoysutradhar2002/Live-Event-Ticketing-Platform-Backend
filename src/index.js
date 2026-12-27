const app = require("./app");
const config = require("./config/config");
const logger = require("./config/logger");
const sequelize = require("./config/database");
const migrator = require("./utils/migrate");
require("./models");

// My Local IP Address
const myIp = process.env.BACKEND_IP;

let server;
const connectDB = async () => {
  await sequelize.authenticate();
  const pending = await migrator.pending();
  if (pending.length) {
    throw new Error("Database is not up to date. Run: npm run migrate");
  }
};

connectDB().then(() => {
  logger.info("Connected to PostgreSQL");
  server = app.listen(config.port, myIp, () => {
    // logger.info(`Listening to port ${config.port}`);
    logger.info(`Listening to ip http://${myIp}:${config.port}`);
  });

  //initializing socket io
  const socketIo = require("socket.io");
  const socketIO = require("./utils/socketIO");
  const Redis = require("ioredis");
  const { createAdapter } = require("@socket.io/redis-adapter");

  // Seat changes come in through Redis, also from the worker
  const redis = [new Redis(config.redisUrl), new Redis(config.redisUrl)];
  redis.forEach((client) => client.on("error", (err) => logger.error(`Redis: ${err.message || err.code}`)));
  const io = socketIo(server, {
    cors: { origin: config.corsOrigin },
    transports: ["websocket"],
    adapter: createAdapter(...redis),
    // A lost connection is noticed within 10 seconds
    pingInterval: 5000,
    pingTimeout: 5000,
  });

  socketIO(io);

});

const exitHandler = () => {
  if (server) {
    server.close(() => {
      logger.info("Server closed");
      process.exit(1);
    });
  } else {
    process.exit(1);
  }
};

const unexpectedErrorHandler = (error) => {
  logger.error(error);
  exitHandler();
};

process.on("uncaughtException", unexpectedErrorHandler);
process.on("unhandledRejection", unexpectedErrorHandler);

process.on("SIGTERM", () => {
  logger.info("SIGTERM received");
  if (server) {
    server.close();
  }
});
