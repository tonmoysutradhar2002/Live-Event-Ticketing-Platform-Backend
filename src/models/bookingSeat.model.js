const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const BookingSeat = sequelize.define(
  "BookingSeat",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    bookingId: { type: DataTypes.UUID, allowNull: false },
    seatId: { type: DataTypes.UUID, allowNull: false },
    price: { type: DataTypes.INTEGER, allowNull: false },
    netPrice: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: "booking_seats" }
);

module.exports = BookingSeat;
