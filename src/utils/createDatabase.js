// Creates the database named in DB_NAME if it does not exist yet.
const { Client } = require("pg");
const config = require("../config/config");

const createDatabase = async () => {
  const { host, port, username, password, name } = config.database;

  const client = new Client({
    host,
    port,
    user: username,
    password,
    database: "postgres", // default database that always exists
  });
  try {
    await client.connect();
    const { rowCount } = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [name]
    );
    if (rowCount) {
      console.log(`Database "${name}" already exists`);
    } else {
      await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
      console.log(`Database "${name}" created`);
    }
  } finally {
    await client.end();
  }
};

module.exports = createDatabase;

if (require.main === module) {
  createDatabase().catch((err) => {
    console.error("Error creating database:", err.message || err);
    process.exitCode = 1;
  });
}
