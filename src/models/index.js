const Token = require("./token.model");
const User = require("./user.model");

// Relations
User.hasMany(Token, { foreignKey: "userId", as: "tokens", onDelete: "CASCADE" });
Token.belongsTo(User, { foreignKey: "userId", as: "user" });

module.exports = {
  Token,
  User,
};
