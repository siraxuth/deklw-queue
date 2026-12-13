import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const deleted = await pool.query(
    "DELETE FROM queue_rooms WHERE expires_at <= now()",
  );
  await pool.query("DELETE FROM queue_limits WHERE expires_at <= now()");
  await pool.query("DELETE FROM queue_video_cache WHERE expires_at <= now()");
  await pool.query(
    "DELETE FROM queue_api_budget WHERE day < to_char(now()-interval '3 days','YYYY-MM-DD')",
  );
  await pool.query(
    "DELETE FROM queue_search_budget WHERE day < to_char(now()-interval '3 days','YYYY-MM-DD')",
  );
  await pool.query(
    "DELETE FROM queue_discovery_cache WHERE expires_at <= now()",
  );
  console.log(`Removed ${deleted.rowCount} expired rooms`);
} finally {
  await pool.end();
}
