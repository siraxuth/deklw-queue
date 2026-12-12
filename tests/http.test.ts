import { test } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import type { PublicRoom, Video } from "../src/lib/domain";

const base = process.env.TEST_BASE_URL;
test(
  "HTTP integration: enrollment, host/guest separation, metadata failure, FIFO, SSE, lease, blacklist and recovery",
  { skip: !base || !process.env.TEST_DATABASE_URL },
  async () => {
    const db = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const hostCookies = new Map<string, string>();
    const guestCookies = new Map<string, string>();
    const recoveredCookies = new Map<string, string>();
    async function call(
      path: string,
      jar: Map<string, string>,
      body?: unknown,
      origin = base!,
    ) {
      const response = await fetch(`${base}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
          ...(body
            ? { "Content-Type": "application/json", Origin: origin }
            : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      for (const cookie of response.headers.getSetCookie()) {
        const pair = cookie.split(";")[0];
        const i = pair.indexOf("=");
        jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
      return { status: response.status, value: await response.json() };
    }
    let room: string | undefined;
    try {
      assert.equal(
        (await call("/api/rooms", guestCookies, { action: "create" })).status,
        403,
      );
      assert.equal(
        (
          await call("/api/session", hostCookies, {
            code: process.env.TEST_SCHOOL_CODE || "qa-school-code",
          })
        ).status,
        200,
      );
      const created = await call("/api/rooms", hostCookies, {
        action: "create",
      });
      assert.equal(created.status, 200);
      room = created.value.room;
      const path = `/api/rooms/${room}`;
      assert.equal((await call(path, hostCookies)).value.host, true);
      assert.equal((await call(path, guestCookies)).value.host, false);
      assert.equal(
        (await call(path, guestCookies, { action: "pause", paused: true }))
          .status,
        403,
      );
      assert.equal(
        (
          await call(
            path,
            hostCookies,
            { action: "pause", paused: true },
            "https://evil.example",
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await call(path, guestCookies, {
            action: "preview",
            url: "https://youtu.be/zzzzzzzzzzz",
          })
        ).status,
        503,
      ); // Test server has no API key.
      const fixture = (id: string): Video => ({
        id,
        title: `Integration fixture ${id}`,
        channel: "QA fixtures",
        seconds: 180,
        live: false,
        thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      });
      for (const id of ["abcdefghijk", "123456789ab"])
        await db.query(
          "INSERT INTO queue_video_cache VALUES($1,$2,$3::jsonb,now()+interval '1 hour')",
          [room, id, JSON.stringify(fixture(id))],
        );
      const eventsAbort = new AbortController();
      const events = await fetch(`${base}${path}/events`, {
        headers: {
          Cookie: [...guestCookies].map(([k, v]) => `${k}=${v}`).join("; "),
        },
        signal: eventsAbort.signal,
      });
      assert.equal(events.status, 200);
      const reader = events.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      async function frame(): Promise<PublicRoom> {
        while (true) {
          const end = buffer.indexOf("\n\n");
          if (end >= 0) {
            const value = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const data = value
              .split("\n")
              .find((line) => line.startsWith("data: "));
            if (data) return JSON.parse(data.slice(6));
            continue;
          }
          const result = await Promise.race([
            reader.read(),
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error("SSE delivery timed out")),
                5000,
              ),
            ),
          ]);
          if (result.done) throw new Error("SSE closed");
          buffer += decoder.decode(result.value, { stream: true });
        }
      }
      const initial = await frame();
      assert.equal(initial.id, room);
      const requestId = crypto.randomUUID();
      const request = {
        action: "enqueue",
        url: "https://youtu.be/abcdefghijk",
        requestId,
      };
      assert.equal((await call(path, guestCookies, request)).status, 200);
      assert.equal((await call(path, guestCookies, request)).status, 200);
      const changed = await frame();
      assert.equal(changed.current?.key, requestId);
      assert.equal(changed.entries.length, 1);
      eventsAbort.abort();
      await reader.cancel().catch(() => {});
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "blacklist",
            videoId: "abcdefghijk",
            remaining: 1,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "claim",
            device: "test-device",
            takeover: false,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "claim",
            device: "second-device",
            takeover: false,
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "heartbeat",
            device: "second-device",
          })
        ).status,
        409,
      );
      for (let i = 0; i < 2; i++)
        assert.equal(
          (
            await call(path, hostCookies, {
              action: "started",
              device: "test-device",
              currentKey: requestId,
            })
          ).status,
          200,
        );
      assert.equal(
        (await call(path, hostCookies)).value.bans.abcdefghijk.remaining,
        0,
      );
      assert.equal(
        (await call(path, hostCookies, { action: "seek", position: 45 }))
          .status,
        200,
      );
      assert.equal((await call(path, hostCookies)).value.position, 45);
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "skip",
            currentKey: requestId,
          })
        ).status,
        200,
      );
      assert.equal((await call(path, hostCookies)).value.current, null);
      assert.equal(
        (
          await call(path, guestCookies, {
            action: "preview",
            url: "https://youtu.be/abcdefghijk",
          })
        ).status,
        400,
      );
      const recovered = await call("/api/rooms", recoveredCookies, {
        action: "recover",
        room,
        code: created.value.recovery,
      });
      assert.equal(recovered.status, 200);
      assert.equal(
        (await call(path, hostCookies, { action: "pause", paused: true }))
          .status,
        403,
      );
      assert.equal((await call(path, recoveredCookies)).value.host, true);
      assert.equal(
        (await call(path, recoveredCookies)).value.entries.length,
        1,
      );
      await db.query(
        "UPDATE queue_rooms SET expires_at=now()-interval '1 second' WHERE id=$1",
        [room],
      );
      assert.equal((await call(path, recoveredCookies)).status, 404);
      assert.equal(
        (
          await call("/api/rooms", recoveredCookies, {
            action: "recover",
            room,
            code: created.value.recovery,
          })
        ).status,
        404,
      );
    } finally {
      if (room) await db.query("DELETE FROM queue_rooms WHERE id=$1", [room]);
      await db.end();
    }
  },
);
