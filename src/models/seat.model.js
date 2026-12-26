const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Seat = sequelize.define(
  "Seat",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    rowId: { type: DataTypes.UUID, allowNull: false },
    number: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: "seats" }
);

module.exports = Seat;
