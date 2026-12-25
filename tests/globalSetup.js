// Creates and migrates the separate "<DB_NAME>_test" database before the tests
module.exports = async () => {
  const createDatabase = require("../src/utils/createDatabase");
  const sequelize = require("../src/config/database");
  const migrator = require("../src/utils/migrate");
  await createDatabase();
  await migrator.up();
  await sequelize.close();
};
