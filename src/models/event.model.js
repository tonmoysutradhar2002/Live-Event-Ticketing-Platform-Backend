const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Event = sequelize.define(
  "Event",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    venueId: { type: DataTypes.UUID, allowNull: false },
    organizerId: { type: DataTypes.UUID, allowNull: false },
    name: { type: DataTypes.TEXT, allowNull: false },
    startsAt: { type: DataTypes.DATE, allowNull: false },
    maxSeats: { type: DataTypes.INTEGER, allowNull: false },
    holdMinutes: { type: DataTypes.INTEGER, allowNull: false },
    feeBps: { type: DataTypes.INTEGER, allowNull: false },
    feeMin: { type: DataTypes.INTEGER, allowNull: false },
    feeMax: { type: DataTypes.INTEGER, allowNull: false },
    vatBps: { type: DataTypes.INTEGER, allowNull: false },
    seatVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    refundTiers: { type: DataTypes.JSONB, allowNull: false },
  },
  { tableName: "events" }
);

module.exports = Event;
