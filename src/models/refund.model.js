const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Refund = sequelize.define(
  "Refund",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    bookingSeatId: { type: DataTypes.UUID, allowNull: false },
    percentBps: { type: DataTypes.INTEGER, allowNull: false },
    amount: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: "refunds" }
);

module.exports = Refund;
