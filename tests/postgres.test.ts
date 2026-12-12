import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initialState, enqueue, type Video } from "../src/lib/domain";
test(
  "PostgreSQL integration: row locking, FIFO and idempotency under concurrent writes, notifications, inactive-room expiry",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    const { pool, mutateRoom, readRoom } = await import("../src/lib/server/db");
    const id = `test-${crypto.randomUUID()}`;
    try {
      await pool.query(
        await readFile(
          new URL("../scripts/schema.sql", import.meta.url),
          "utf8",
        ),
      );
      await pool.query(
        "INSERT INTO queue_rooms(id,state,host_hash,recovery_hash) VALUES($1,$2,'host','recovery')",
        [id, JSON.stringify(initialState())],
      );
      const reads = await Promise.all(
        Array.from({ length: 50 }, () => readRoom(id)),
      );
      assert.ok(
        reads.every((row) => row === reads[0]),
        "Concurrent viewers share the same in-flight database read",
      );
      const before = await readRoom(id);
      const v = (index: number): Video => ({
        id: String(index).padStart(11, "0"),
        title: `Test ${index}`,
        channel: "Test",
        seconds: 180,
        live: false,
        thumbnail: "",
      });
      await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          mutateRoom(id, (row) =>
            enqueue(row.state, v(i), `user-${i}`, `request-${i}`, Date.now()),
          ),
        ),
      );
      const after = await readRoom(id);
      assert.equal(after.state.entries.length, 30);
      assert.equal(after.state.version, 30);
      assert.equal(after.expires_at.getTime(), before.expires_at.getTime()); // Guests do not renew expiry.
      await Promise.all(
        Array.from({ length: 10 }, () =>
          mutateRoom(id, (row) =>
            enqueue(row.state, v(0), "user-0", "request-0", Date.now()),
          ),
        ),
      );
      assert.equal((await readRoom(id)).state.entries.length, 30);
      const listener = await pool.connect();
      await listener.query("LISTEN queue_changes");
      const notified = new Promise<string>((resolve) =>
        listener.once("notification", (n) => resolve(n.payload!)),
      );
      await mutateRoom(
        id,
        (row) => {
          row.state.rules.name = "Updated";
        },
        true,
      );
      assert.equal(
        await Promise.race([
          notified,
          new Promise((resolve) => setTimeout(() => resolve("timeout"), 3000)),
        ]),
        id,
      );
      await listener.query("UNLISTEN queue_changes");
      listener.release();
      assert.ok(
        (await readRoom(id)).expires_at.getTime() >=
          before.expires_at.getTime(),
      );
      await pool.query(
        "UPDATE queue_rooms SET expires_at=now()-interval '1 second' WHERE id=$1",
        [id],
      );
      await assert.rejects(() => readRoom(id));
      await assert.rejects(() => mutateRoom(id, () => {}));
    } finally {
      await pool.query("DELETE FROM queue_rooms WHERE id=$1", [id]);
      await pool.end();
    }
  },
);
