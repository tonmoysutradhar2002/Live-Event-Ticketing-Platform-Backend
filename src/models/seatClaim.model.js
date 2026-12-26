const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const SeatClaim = sequelize.define(
  "SeatClaim",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    eventId: { type: DataTypes.UUID, allowNull: false },
    seatId: { type: DataTypes.UUID, allowNull: false },
    bookingId: { type: DataTypes.UUID, allowNull: false },
    expiresAt: { type: DataTypes.DATE },
  },
  { tableName: "seat_claims" }
);

module.exports = SeatClaim;
