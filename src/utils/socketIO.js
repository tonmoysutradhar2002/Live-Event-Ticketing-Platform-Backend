const jwt = require("jsonwebtoken");
const config = require("../config/config");
const logger = require("../config/logger");
const { tokenTypes } = require("../config/tokens");
const { User } = require("../models");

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
    logger.debug(`Socket ${socket.id} connected`);

    socket.on("join-room", (data, callback) => {
      const reply = typeof callback === "function" ? callback : () => {};
      if (data?.roomId) {
        socket.join("room" + data.roomId);
        reply("Join room successful");
      } else {
        reply("Must provide a valid room id");
      }
    });

    socket.on("leave-room", (data) => {
      if (data?.roomId) {
        socket.leave("room" + data.roomId);
      }
    });

    socket.on("disconnect", () => {
      logger.debug(`Socket ${socket.id} disconnected`);
    });
  });
};

module.exports = socketIO;
