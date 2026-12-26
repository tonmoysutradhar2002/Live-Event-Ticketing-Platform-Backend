const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Section = sequelize.define(
  "Section",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    venueId: { type: DataTypes.UUID, allowNull: false },
    name: { type: DataTypes.TEXT, allowNull: false },
    price: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: "sections" }
);

module.exports = Section;
