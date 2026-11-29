const { Pool } = require("pg");

const connectionConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || "secure_chat",
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  connectionTimeoutMillis: 5000
};

const pool = new Pool(connectionConfig);
pool.on("error", (error) => {
  console.error("PostgreSQL pool error:", error.code || error.name);
});

function query(text, params) {
  return pool.query(text, params);
}

async function testConnection() {
  const result = await query("SELECT NOW()");
  return result.rows[0].now;
}

module.exports = { connectionConfig, query, testConnection, end: () => pool.end() };
