const { Sequelize } = require("sequelize");
const config = require("./config");

const { host, port, username, password, name } = config.database;

const sequelize = new Sequelize(name, username, password, {
  host,
  port,
  dialect: "postgres",
  logging: false,
  pool: { max: 20, min: 2, acquire: 30000, idle: 10000 },
  define: {
    // camelCase in JS, snake_case columns in PostgreSQL
    underscored: true,
    timestamps: true,
  },
});

module.exports = sequelize;
