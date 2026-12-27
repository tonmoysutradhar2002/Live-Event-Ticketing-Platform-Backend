// Goes up by one with every seat change, so a browser can see that it missed one
const run = (sql) => ({ context: db }) => db.sequelize.query(sql);

module.exports = {
  up: run("ALTER TABLE events ADD COLUMN seat_version INTEGER NOT NULL DEFAULT 0"),
  down: run("ALTER TABLE events DROP COLUMN seat_version"),
};
