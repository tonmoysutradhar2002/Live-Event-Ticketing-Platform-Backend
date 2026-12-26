const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Promotion = sequelize.define(
  "Promotion",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    eventId: { type: DataTypes.UUID, allowNull: false },
    code: { type: DataTypes.TEXT, allowNull: false },
    type: { type: DataTypes.TEXT, allowNull: false },
    percentBps: { type: DataTypes.INTEGER, allowNull: false },
    sectionIds: { type: DataTypes.ARRAY(DataTypes.UUID) },
    minSeats: { type: DataTypes.INTEGER },
    minSubtotal: { type: DataTypes.INTEGER },
    maxDiscount: { type: DataTypes.INTEGER },
    endsAt: { type: DataTypes.DATE },
  },
  { tableName: "promotions" }
);

module.exports = Promotion;
