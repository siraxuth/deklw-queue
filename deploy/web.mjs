import { readFile } from "node:fs/promises";
import { URL, pathToFileURL } from "node:url";
import { Pool } from "pg";
import { setInterval, clearInterval } from "node:timers";

class DeploymentConfigError extends Error {}

export function deploymentConfig(env) {
  let publicUrl;
  try {
    publicUrl = new URL(env.APP_URL);
  } catch {
    throw new DeploymentConfigError("Set APP_URL to the public HTTPS origin");
  }
  if (
    publicUrl.protocol !== "https:" ||
    publicUrl.username ||
    publicUrl.password ||
    publicUrl.pathname !== "/" ||
    publicUrl.search ||
    publicUrl.hash
  )
    throw new DeploymentConfigError(
      "APP_URL must be an HTTPS origin without a path",
    );
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32)
    throw new DeploymentConfigError(
      "SESSION_SECRET must contain at least 32 characters",
    );
  let databaseUrl;
  if (env.DATABASE_URL) {
    try {
      databaseUrl = new URL(env.DATABASE_URL);
    } catch {
      throw new DeploymentConfigError("Invalid DATABASE_URL");
    }
    if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol))
      throw new DeploymentConfigError("Invalid DATABASE_URL protocol");
  } else {
    if (!env.PGPASSWORD)
      throw new DeploymentConfigError("Missing application database password");
    databaseUrl = new URL("postgresql://db:5432/queue");
    databaseUrl.hostname = env.PGHOST || "db";
    databaseUrl.port = env.PGPORT || "5432";
    databaseUrl.username = encodeURIComponent(env.PGUSER || "queue");
    databaseUrl.password = encodeURIComponent(env.PGPASSWORD);
    databaseUrl.pathname = `/${encodeURIComponent(env.PGDATABASE || "queue")}`;
  }
  return {
    DATABASE_URL: databaseUrl.toString(),
    APP_URL: publicUrl.origin,
    COOKIE_SECURE: "true",
    NODE_ENV: "production",
    HOSTNAME: env.HOSTNAME || "0.0.0.0",
    PORT: env.PORT || "3000",
  };
}

export async function initializeDatabase(pool) {
  const schema = await readFile(
    new URL("../scripts/schema.sql", import.meta.url),
    "utf8",
  );
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('dekgp-queue-schema'))",
    );
    await client.query(schema);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function start() {
  Object.assign(process.env, deploymentConfig(process.env));
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 10000,
    query_timeout: 30000,
  });
  let timer;
  try {
    await initializeDatabase(pool);
    const cleanupSql = await readFile(
      new URL("../scripts/cleanup.sql", import.meta.url),
      "utf8",
    );
    let cleaning = false;
    async function cleanup() {
      if (cleaning) return;
      cleaning = true;
      try {
        await pool.query(cleanupSql);
      } catch {
        console.error(
          "Room cleanup failed; retrying on the next maintenance interval",
        );
      } finally {
        cleaning = false;
      }
    }
    await cleanup();
    timer = setInterval(
      () => {
        void cleanup();
      },
      15 * 60 * 1000,
    );
    timer.unref();
    const shutdown = () => {
      clearInterval(timer);
      void pool.end();
    };
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
    console.log("Database ready; cleanup scheduled every 15 minutes");
    await import("../server.js");
  } catch (error) {
    if (timer) clearInterval(timer);
    await pool.end();
    throw error;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  start().catch((error) => {
    console.error(
      error instanceof DeploymentConfigError
        ? error.message
        : "Web startup failed; check database connectivity",
      { code: typeof error?.code === "string" ? error.code : undefined },
    );
    process.exitCode = 1;
  });
