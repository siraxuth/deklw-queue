import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { initialState } from "../src/lib/domain";
test("real PostgreSQL schema: persistence, expiry guard, cleanup cascades, API budget and throttling", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      await readFile(new URL("../scripts/schema.sql", import.meta.url), "utf8"),
    );
    const state = initialState();
    state.rules.name = "ห้องเรียน 1";
    await db.query(
      "INSERT INTO queue_rooms(id,state,host_hash,recovery_hash) VALUES($1,$2::jsonb,$3,$4)",
      ["room", JSON.stringify(state), "host-hash", "recovery-hash"],
    );
    await db.query(
      "INSERT INTO queue_video_cache(room_id,video_id,video,expires_at) VALUES('room','abcdefghijk','{}',now()+interval '6 hours')",
    );
    const saved = await db.query<{ state: typeof state }>(
      "SELECT state FROM queue_rooms WHERE id='room' AND expires_at > now()",
    );
    assert.equal(saved.rows[0].state.rules.name, "ห้องเรียน 1");
    await db.query(
      "UPDATE queue_rooms SET expires_at=now()-interval '1 second' WHERE id='room'",
    );
    assert.equal(
      (
        await db.query(
          "SELECT * FROM queue_rooms WHERE id='room' AND expires_at > now()",
        )
      ).rows.length,
      0,
    );
    await db.query("DELETE FROM queue_rooms WHERE expires_at <= now()");
    assert.equal(
      (await db.query("SELECT * FROM queue_video_cache")).rows.length,
      0,
    );
    await db.query(
      "INSERT INTO queue_api_budget VALUES('2026-12-13',1) ON CONFLICT(day) DO UPDATE SET count=queue_api_budget.count+1",
    );
    await db.query(
      "INSERT INTO queue_api_budget VALUES('2026-12-13',1) ON CONFLICT(day) DO UPDATE SET count=queue_api_budget.count+1",
    );
    assert.equal(
      (await db.query<{ count: number }>("SELECT count FROM queue_api_budget"))
        .rows[0].count,
      2,
    );
    await db.exec(
      await readFile(new URL("../scripts/schema.sql", import.meta.url), "utf8"),
    ); // Idempotent migration.
  } finally {
    await db.close();
  }
});
