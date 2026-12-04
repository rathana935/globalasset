const path = require("path");
const fs = require("fs/promises");

let pool = null;

async function initDb() {
  if (!process.env.DATABASE_URL) {
    console.log("DATABASE_URL not set; running without PostgreSQL.");
    return;
  }

  const { Pool } = require("pg");
  const nextPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true"
      ? { rejectUnauthorized: false }
      : undefined,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });

  nextPool.on("error", error => {
    console.error("Unexpected PostgreSQL pool error:", error.message);
  });

  try {
    await nextPool.query("SELECT 1");
    const schemaPath = path.join(__dirname, "../../database/schema.sql");
    const schema = await fs.readFile(schemaPath, "utf8");
    await nextPool.query(schema);
    pool = nextPool;
    console.log("PostgreSQL connected; database schema is ready.");
  } catch (error) {
    await nextPool.end().catch(() => {});
    throw error;
  }
}

function getPool() {
  return pool;
}

module.exports = { initDb, getPool };
