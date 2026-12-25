// npm run migrate            runs every pending migration
// npm run migrate -- down    reverts the last migration
const path = require("path");
const { Umzug, SequelizeStorage } = require("umzug");
const sequelize = require("../config/database");

const migrator = new Umzug({
  migrations: {
    // glob needs forward slashes, also on Windows
    glob: ["migrations/*.js", { cwd: path.join(__dirname, "..") }],
  },
  context: sequelize.getQueryInterface(),
  storage: new SequelizeStorage({ sequelize }),
  logger: undefined,
});

module.exports = migrator;

if (require.main === module) {
  const down = process.argv[2] === "down";
  (down ? migrator.down() : migrator.up())
    .then((done) => {
      const names = done.map((migration) => migration.name).join(", ");
      console.log(names ? `${down ? "Reverted" : "Migrated"}: ${names}` : "Nothing to do");
    })
    .catch((err) => {
      console.error("Migration failed:", err.message || err);
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}
