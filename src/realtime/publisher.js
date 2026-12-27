// Sends seat changes to every open seat map. Works from the API and from the worker,
// because it goes through Redis.
const Redis = require("ioredis");
const { Emitter } = require("@socket.io/redis-emitter");
const config = require("../config/config");
const logger = require("../config/logger");

const eventRoom = (eventId) => `event:${eventId}`;

let emitter;
const getEmitter = () => {
  if (!emitter) {
    const redis = new Redis(config.redisUrl);
    const logError = (err) => logger.error(`Live updates: ${err.message || err.code}`);
    redis.on("error", logError);
    // A failed publish must not stop the server. The maps catch up with the version number.
    emitter = new Emitter({ publish: (channel, data) => redis.publish(channel, data).catch(logError) });
  }
  return emitter;
};

const publishSeats = (message) => {
  getEmitter().to(eventRoom(message.eventId)).emit("seats", message);
};

module.exports = { eventRoom, publishSeats };
