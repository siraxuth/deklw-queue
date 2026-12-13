import { readFile } from "node:fs/promises";
import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const result = await pool.query(
    await readFile(new URL("./cleanup.sql", import.meta.url), "utf8"),
  );
  const deleted = Array.isArray(result) ? result[0] : result;
  console.log(`Removed ${deleted.rowCount} expired rooms`);
} finally {
  await pool.end();
}
