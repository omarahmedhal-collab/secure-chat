require("dotenv").config({ quiet: true });

const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { Client, escapeIdentifier } = require("pg");
const { connectionConfig } = require("./db");

async function createDatabase() {
  const maintenance = new Client({ ...connectionConfig, database: "postgres" });
  try {
    await maintenance.connect();
    // PostgreSQL does not accept a parameter for a database identifier.
    await maintenance.query(`CREATE DATABASE ${escapeIdentifier(connectionConfig.database)}`);
  } catch (error) {
    if (error.code !== "42P04") throw error;
  } finally {
    await maintenance.end();
  }
}

async function connectDatabase() {
  const client = new Client(connectionConfig);
  try {
    await client.connect();
    return client;
  } catch (error) {
    await client.end();
    if (error.code !== "3D000") throw error;
  }

  await createDatabase();
  const created = new Client(connectionConfig);
  try {
    await created.connect();
    return created;
  } catch (error) {
    await created.end();
    throw error;
  }
}

async function setup() {
  const schema = await readFile(path.join(__dirname, "schema.sql"), "utf8");
  const seed = process.argv.includes("--seed")
    ? await readFile(path.join(__dirname, "seed.test.sql"), "utf8")
    : "";
  const client = await connectDatabase();
  try {
    await client.query("BEGIN");
    // Serialize setup runs against the same database.
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [735481, 1]);
    await client.query(schema);
    if (seed) await client.query(seed);
    await client.query("COMMIT");
    console.log("PostgreSQL schema is ready.");
  } finally {
    // Closing a connection rolls back any uncommitted setup.
    await client.end();
  }
}

// A test runner may discover this file by name. Only the setup command applies the schema.
if (process.argv.includes("--apply")) {
  setup().catch((error) => {
    console.error("Database setup failed:", error.code || error.name, error.message);
    process.exitCode = 1;
  });
}
