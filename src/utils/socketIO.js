const jwt = require("jsonwebtoken");
const config = require("../config/config");
const logger = require("../config/logger");
const { tokenTypes } = require("../config/tokens");
const { User } = require("../models");
const { eventRoom } = require("../realtime/publisher");
const { getVisibleEvent } = require("../services/seat.service");

// The client connects with: io(url, { transports: ["websocket"], auth: { token } })
const authenticate = async (socket, next) => {
  try {
    const payload = jwt.verify(socket.handshake.auth?.token, config.jwt.secret);
    if (payload.type !== tokenTypes.ACCESS) {
      throw new Error("Invalid token type");
    }
    const user = await User.findByPk(payload.sub);
    if (!user || user.isDeleted) {
      throw new Error("User not found");
    }
    socket.user = { id: user.id, role: user.role };
    next();
  } catch (error) {
    next(new Error("Unauthorized"));
  }
};

const socketIO = (io) => {
  io.use(authenticate);

  io.on("connection", (socket) => {
    // Answers with the current version, so the client knows if its seat map is still correct.
    // The room is joined first, so no change can be missed in between.
    socket.on("watch-event", async (eventId, callback) => {
      const reply = typeof callback === "function" ? callback : () => {};
      try {
        await getVisibleEvent(socket.user, eventId);
        await socket.join(eventRoom(eventId));
        const event = await getVisibleEvent(socket.user, eventId);
        reply({ version: event.seatVersion });
      } catch (error) {
        logger.debug(`watch-event refused: ${error.message}`);
        reply({ error: "Event not found" });
      }
    });

    socket.on("unwatch-event", (eventId) => socket.leave(eventRoom(eventId)));
  });
};

module.exports = socketIO;
