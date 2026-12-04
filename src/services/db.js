
let pool = null;

async function initDb() {
  if (!process.env.DATABASE_URL) return;

  const { Pool } = require("pg");

  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true"
      ? { rejectUnauthorized: false }
      : undefined,
    max: 5,
    idleTimeoutMillis: 30000
  });

  await pool.query("SELECT 1");
  console.log("PostgreSQL connected.");
}

function getPool() {
  return pool;
}

module.exports = { initDb, getPool };
