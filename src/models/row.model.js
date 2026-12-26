const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Row = sequelize.define(
  "Row",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    sectionId: { type: DataTypes.UUID, allowNull: false },
    label: { type: DataTypes.TEXT, allowNull: false },
    position: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: "seat_rows" }
);

module.exports = Row;
