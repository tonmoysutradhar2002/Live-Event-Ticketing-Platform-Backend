const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");
const { toJSON } = require("./plugins");
const { tokenTypes } = require("../config/tokens");

const Token = sequelize.define(
  "Token",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    token: { type: DataTypes.TEXT, allowNull: false },
    userId: { type: DataTypes.UUID, allowNull: false },
    type: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        isIn: [
          [
            tokenTypes.REFRESH,
            tokenTypes.RESET_PASSWORD,
            tokenTypes.VERIFY_EMAIL,
          ],
        ],
      },
    },
    expires: { type: DataTypes.DATE, allowNull: false },
    blacklisted: { type: DataTypes.BOOLEAN, defaultValue: false },
  },
  {
    tableName: "tokens",
    indexes: [{ fields: ["token"] }, { fields: ["user_id"] }],
  }
);

toJSON(Token);

module.exports = Token;
