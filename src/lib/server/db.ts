import { Client, Pool, type PoolClient } from "pg";
import { EventEmitter } from "node:events";
import { AppError, type RoomState } from "../domain";

const globalDb = globalThis as unknown as {
  queuePool?: Pool;
  queueEvents?: EventEmitter;
  listener?: Client;
  connecting?: Promise<void>;
};
export const pool = (globalDb.queuePool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 12,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 30000,
}));
export const events = (globalDb.queueEvents ??= new EventEmitter());
events.setMaxListeners(2000);
export type RoomRow = {
  id: string;
  state: RoomState;
  host_hash: string;
  recovery_hash: string;
  recovery_code_hash?: string | null;
  recovery_ciphertext?: string | null;
  recovery_previous_code_hash?: string | null;
  expires_at: Date;
};
const reads = new Map<string, Promise<RoomRow>>();
export async function readRoom(id: string): Promise<RoomRow> {
  const pending = reads.get(id);
  if (pending) return pending;
  const query = (async () => {
    const result = await pool.query<RoomRow>(
      "SELECT * FROM queue_rooms WHERE id=$1 AND expires_at > now()",
      [id],
    );
    if (!result.rows[0]) throw new AppError("ไม่พบห้องหรือห้องหมดอายุแล้ว", 404);
    return result.rows[0];
  })();
  reads.set(id, query);
  try {
    return await query;
  } finally {
    if (reads.get(id) === query) reads.delete(id);
  }
}
export async function mutateRoom<T>(
  id: string,
  fn: (row: RoomRow, client: PoolClient) => T | Promise<T>,
  active = false,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<RoomRow>(
      "SELECT * FROM queue_rooms WHERE id=$1 AND expires_at > now() FOR UPDATE",
      [id],
    );
    const row = result.rows[0];
    if (!row) throw new AppError("ไม่พบห้องหรือห้องหมดอายุแล้ว", 404);
    const value = await fn(row, client);
    row.state.version++;
    await client.query(
      "UPDATE queue_rooms SET state=$2::jsonb, expires_at=CASE WHEN $3 THEN now()+interval '7 days' ELSE expires_at END WHERE id=$1",
      [id, JSON.stringify(row.state), active],
    );
    await client.query("SELECT pg_notify('queue_changes', $1)", [id]);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function startListener() {
  if (globalDb.listener) return;
  if (globalDb.connecting) return globalDb.connecting;
  globalDb.connecting = (async () => {
    const client = new Client({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 15000,
    });
    const reset = () => {
      if (globalDb.listener === client) globalDb.listener = undefined;
    };
    client.on("error", () => {
      reset();
      void client.end().catch(() => {});
    });
    client.on("end", reset);
    client.on("notification", (message) => {
      if (message.payload) events.emit(message.payload);
    });
    try {
      await client.connect();
      await client.query("LISTEN queue_changes");
      globalDb.listener = client;
    } catch {
      await client.end().catch(() => {});
    }
  })();
  try {
    await globalDb.connecting;
  } finally {
    globalDb.connecting = undefined;
  }
}
export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
) {
  const result = await pool.query<{ count: number }>(
    `INSERT INTO queue_limits (key, count, expires_at) VALUES ($1,1,now()+$2*interval '1 second')
    ON CONFLICT (key) DO UPDATE SET count=CASE WHEN queue_limits.expires_at < now() THEN 1 ELSE queue_limits.count+1 END,
    expires_at=CASE WHEN queue_limits.expires_at < now() THEN now()+$2*interval '1 second' ELSE queue_limits.expires_at END RETURNING count`,
    [key, windowSeconds],
  );
  if (result.rows[0].count > limit)
    throw new AppError("ส่งคำขอถี่เกินไป กรุณารอสักครู่", 429);
}
