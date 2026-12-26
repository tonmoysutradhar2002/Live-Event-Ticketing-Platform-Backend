const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Booking = sequelize.define(
  "Booking",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    userId: { type: DataTypes.UUID, allowNull: false },
    eventId: { type: DataTypes.UUID, allowNull: false },
    status: { type: DataTypes.TEXT, allowNull: false },
    idempotencyKey: { type: DataTypes.TEXT, allowNull: false },
    coupon: { type: DataTypes.TEXT },
    heldAt: { type: DataTypes.DATE, allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    paidAt: { type: DataTypes.DATE },
    gross: { type: DataTypes.INTEGER, allowNull: false },
    earlyBird: { type: DataTypes.INTEGER, allowNull: false },
    discount: { type: DataTypes.INTEGER, allowNull: false },
    serviceFee: { type: DataTypes.INTEGER, allowNull: false },
    vat: { type: DataTypes.INTEGER, allowNull: false },
    payable: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: "bookings" }
);

module.exports = Booking;
