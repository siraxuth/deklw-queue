import { test } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { createHash } from "node:crypto";
import type { PublicRoom, Video } from "../src/lib/domain";

const base = process.env.TEST_BASE_URL;
test(
  "HTTP integration: keyless room creation, host/guest separation, FIFO, SSE, lease, blacklist and recovery",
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
        (
          await call(
            "/api/rooms",
            hostCookies,
            { action: "create" },
            "https://evil.example",
          )
        ).status,
        403,
      );
      const created = await call("/api/rooms", hostCookies, {
        action: "create",
      });
      assert.equal(created.status, 200);
      room = created.value.room;
      assert.equal(
        (await call("/api/rooms", hostCookies, { action: "create" })).value
          .room,
        room,
      );
      const path = `/api/rooms/${room}`;
      assert.equal((await call(path, hostCookies)).value.host, true);
      assert.equal((await call(path, guestCookies)).value.host, false);
      assert.match(created.value.recovery, /^\d{12}$/);
      assert.equal(
        (await call(`${path}/recovery`, guestCookies, {})).status,
        403,
      );
      assert.equal(
        (await call(`${path}/recovery`, hostCookies, {})).value.code,
        created.value.recovery,
      );
      assert.equal(
        (await call(`${path}/recovery`, hostCookies, {})).value.code,
        created.value.recovery,
      );
      const publicText = JSON.stringify((await call(path, guestCookies)).value);
      assert.equal(publicText.includes(created.value.recovery), false);
      assert.equal(publicText.includes("recovery"), false);
      assert.equal(
        (await call("/api/rooms", new Map(), { action: "recover", code: "e5e4777f7b5f" }))
          .status,
        400,
      );
      const discoveryPath = `${path}/music`;
      const discovery = await call(discoveryPath, guestCookies, {
        mode: "popular",
        genre: "all",
      });
      assert.equal(discovery.status, 200);
      assert.equal(
        discovery.value.configured,
        Boolean(process.env.YOUTUBE_API_KEY),
      );
      assert.ok(Array.isArray(discovery.value.items));
      if (!discovery.value.configured)
        assert.deepEqual(discovery.value.items, []);
      assert.equal(
        (await call(discoveryPath, guestCookies, { mode: "search", q: "x" }))
          .status,
        400,
      );
      assert.equal(
        (
          await call(
            discoveryPath,
            guestCookies,
            { mode: "popular" },
            "https://evil.example",
          )
        ).status,
        403,
      );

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
      assert.equal(
        initial.joinUrl,
        `${process.env.TEST_PUBLIC_URL || base}/${room}/join`,
      );
      const requestId = crypto.randomUUID();
      const request = {
        action: "enqueue",
        url: "https://youtu.be/abcdefghijk",
        requestId,
      };
      assert.equal((await call(path, guestCookies, request)).status, 200);
      assert.equal((await call(path, guestCookies, request)).status, 200);
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "pause",
            currentKey: "old-lofi",
            paused: true,
          })
        ).status,
        200,
      );
      assert.equal((await call(path, hostCookies)).value.paused, false);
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
      assert.equal(
        (
          await call(path, guestCookies, {
            action: "release",
            device: "test-device",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "release",
            device: "second-device",
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "release",
            device: "test-device",
            currentKey: requestId,
            position: 12,
          })
        ).status,
        200,
      );
      assert.equal((await call(path, hostCookies)).value.playerDevice, null);
      assert.equal((await call(path, hostCookies)).value.position, 12);
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "claim",
            device: "second-device",
            takeover: false,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "release",
            device: "test-device",
          })
        ).status,
        409,
      );
      assert.equal(
        (await call(path, hostCookies)).value.playerDevice,
        "second-device",
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "release",
            device: "second-device",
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
      const secondGuest = new Map<string, string>();
      await call(path, secondGuest);
      const unknown = {
        ...fixture("123456789ab"),
        seconds: 0,
        durationPending: true,
      };
      await db.query(
        "UPDATE queue_video_cache SET video=$3::jsonb WHERE room_id=$1 AND video_id=$2",
        [room, unknown.id, JSON.stringify(unknown)],
      );
      const secondId = crypto.randomUUID();
      assert.equal(
        (
          await call(path, secondGuest, {
            action: "enqueue",
            url: "https://youtu.be/123456789ab",
            requestId: secondId,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await call(path, secondGuest, {
            action: "duration",
            device: "test-device",
            currentKey: secondId,
            duration: 1,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "duration",
            device: "second-device",
            currentKey: secondId,
            duration: 1,
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await call(path, hostCookies, {
            action: "started",
            device: "test-device",
            currentKey: secondId,
            duration: 601,
          })
        ).status,
        200,
      );
      const checked = (await call(path, hostCookies)).value as PublicRoom;
      assert.equal(checked.current, null);
      assert.equal(
        checked.entries.find((e) => e.id === secondId)?.status,
        "removed",
      );
      assert.match(
        checked.entries.find((e) => e.id === secondId)?.reason || "",
        /10/,
      );
      const recovered = await call("/api/rooms", recoveredCookies, {
        action: "recover",
        code: created.value.recovery.match(/.{1,4}/g).join(" "),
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
        2,
      );
      assert.equal(
        (await call(`${path}/recovery`, recoveredCookies, {})).value.code,
        created.value.recovery,
      );
      // Simulate a pre-upgrade room: reveal creates a stable numeric code,
      // while the old saved secret still works without a room ID.
      const legacy = "legacy-recovery-test-token-12345678";
      await db.query(
        "UPDATE queue_rooms SET recovery_hash=$2,recovery_code_hash=NULL,recovery_ciphertext=NULL WHERE id=$1",
        [room, createHash("sha256").update(legacy).digest("hex")],
      );
      const upgraded = await call(`${path}/recovery`, recoveredCookies, {});
      assert.match(upgraded.value.code, /^\d{12}$/);
      assert.equal(
        (await call(`${path}/recovery`, recoveredCookies, {})).value.code,
        upgraded.value.code,
      );
      const legacyRecovered = await call("/api/rooms", recoveredCookies, {
        action: "recover",
        code: legacy,
      });
      assert.equal(legacyRecovered.status, 200);
      assert.equal(legacyRecovered.value.room, room);
      created.value.recovery = upgraded.value.code;
      const rules = (await call(path, recoveredCookies)).value.rules;
      assert.equal(
        (
          await call(path, recoveredCookies, {
            action: "rules",
            rules: { ...rules, maxMinutes: 0 },
          })
        ).status,
        200,
      );
      assert.equal(
        (await call(path, recoveredCookies)).value.rules.maxMinutes,
        0,
      );
      const longVideo = { ...fixture("longvideo01"), seconds: 7200 };
      await db.query(
        "INSERT INTO queue_video_cache VALUES($1,$2,$3::jsonb,now()+interval '1 hour')",
        [room, longVideo.id, JSON.stringify(longVideo)],
      );
      const longGuest = new Map<string, string>();
      assert.equal(
        (
          await call(path, longGuest, {
            action: "enqueue",
            url: "https://youtu.be/longvideo01",
            requestId: crypto.randomUUID(),
          })
        ).status,
        200,
      );
      assert.equal(
        (await call(path, recoveredCookies)).value.current.video.seconds,
        7200,
      );
      assert.equal(
        (
          await call(path, recoveredCookies, {
            action: "rules",
            rules: { ...rules, maxMinutes: 10 },
          })
        ).status,
        200,
      );
      assert.equal((await call(path, recoveredCookies)).value.current, null);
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
