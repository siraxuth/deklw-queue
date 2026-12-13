import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertVideo,
  blacklist,
  durationSeconds,
  enqueue,
  finish,
  initialState,
  markStarted,
  observeDuration,
  publicRoom,
  selectNext,
  videoId,
  type Video,
} from "../src/lib/domain";
const song = (id = "abcdefghijk", title = "Good song"): Video => ({
  id,
  title,
  channel: "Artist",
  seconds: 180,
  live: false,
  thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
});
const start = 1_000_000;
test("accept official YouTube links, reject malicious hosts and playlist-only URLs", () => {
  for (const url of [
    "https://youtu.be/abcdefghijk?t=9",
    "https://www.youtube.com/watch?v=abcdefghijk&list=PLx",
    "https://music.youtube.com/watch?v=abcdefghijk",
    "https://youtube.com/shorts/abcdefghijk",
    "https://youtube.com/live/abcdefghijk",
  ])
    assert.equal(videoId(url), "abcdefghijk");
  for (const url of [
    "https://youtube.com.evil.test/watch?v=abcdefghijk",
    "http://youtu.be/abcdefghijk",
    "https://youtube.com/playlist?list=PLx",
    "https://youtube.com@evil.test/watch?v=abcdefghijk",
    "javascript:alert(1)",
    "https://youtu.be:9999/abcdefghijk",
  ])
    assert.throws(() => videoId(url));
});
test("YouTube duration supports days and unknown formats fail closed", () => {
  assert.equal(durationSeconds("P1DT2H3M4S"), 93784);
  assert.equal(durationSeconds("PT3M"), 180);
  assert.throws(() => durationSeconds("unknown"));
});
test("queue is FIFO; duplicate requests are idempotent and bound to requester", () => {
  const s = initialState();
  enqueue(s, song(), "a", "first", start);
  enqueue(s, song("123456789ab"), "b", "second", start);
  assert.equal(enqueue(s, song(), "a", "first", start), "first");
  assert.equal(s.entries.length, 2);
  assert.throws(() => enqueue(s, song(), "b", "first", start));
  markStarted(s, "first", start);
  finish(s, "first");
  assert.equal(s.current?.key, "second");
  finish(s, "first");
  assert.equal(s.current?.key, "second");
});
test("reject repeats pending or playing, permit repeat after cooldown", () => {
  const s = initialState();
  enqueue(s, song(), "a", "first", start);
  markStarted(s, "first", start);
  assert.throws(() => enqueue(s, song(), "b", "again", start));
  finish(s, "first");
  assert.throws(() => enqueue(s, song(), "b", "again", start + 60000));
  enqueue(s, song(), "b", "again", start + 21 * 60000);
  assert.equal(s.current?.key, "again");
});
test("per-user throttling and outstanding limits prevent flooding", () => {
  const s = initialState();
  s.rules.maxPending = 1;
  enqueue(s, song(), "a", "first", start);
  assert.throws(() =>
    enqueue(s, song("123456789ab"), "a", "second", start + 1),
  );
  enqueue(s, song("123456789ab"), "a", "second", start + 31000);
  assert.throws(() =>
    enqueue(s, song("123456789ac"), "a", "third", start + 62000),
  );
});
test("moderation rejects long videos, live and normalized forbidden words", () => {
  const s = initialState();
  assert.throws(() => assertVideo({ ...song(), seconds: 601 }, s.rules));
  assert.throws(() => assertVideo({ ...song(), live: true }, s.rules));
  assert.throws(() =>
    assertVideo(song("abcdefghijk", "ｐｏｒｎ compilation"), s.rules),
  );
  assertVideo({ ...song(), live: true }, s.rules, true);
});
test("approval defers playback and fallback is interrupted as soon as a song is approved/queued", () => {
  const s = initialState();
  s.rules.approval = true;
  s.fallback = [song("123456789ab")];
  enqueue(s, song(), "a", "first", start);
  assert.equal(s.entries[0].status, "pending");
  assert.equal(s.current?.video.id, "123456789ab");
  s.rules.approval = false;
  s.paused = true;
  enqueue(s, song("123456789ac"), "b", "second", start);
  assert.equal(s.current?.key, "second");
  assert.equal(s.paused, false);
  finish(s, "second");
  assert.equal(s.current?.video.id, "123456789ab");
  assert.equal(s.paused, false);
});
test("blacklist grace decrements only once on actual start, not selection or seek/reload", () => {
  const s = initialState();
  s.bans.abcdefghijk = { title: "Good song", remaining: 2 };
  enqueue(s, song(), "a", "one", start);
  assert.equal(s.bans.abcdefghijk.remaining, 2);
  markStarted(s, "one", start);
  markStarted(s, "one", start + 1);
  assert.equal(s.bans.abcdefghijk.remaining, 1);
  finish(s, "one");
  enqueue(s, song(), "a", "two", start + 21 * 60000);
  markStarted(s, "two", start + 21 * 60000);
  assert.equal(s.bans.abcdefghijk.remaining, 0);
  finish(s, "two");
  assert.throws(() => enqueue(s, song(), "b", "three", start + 42 * 60000));
});
test("blacklist zero removes active/pending songs immediately", () => {
  const s = initialState();
  enqueue(s, song(), "a", "first", start);
  blacklist(s, song(), 0);
  assert.equal(s.current, null);
  assert.equal(s.entries[0].status, "removed");
});
test("cancelling before start does not consume a blacklist allowance", () => {
  const s = initialState();
  s.bans.abcdefghijk = { title: "Good song", remaining: 1 };
  enqueue(s, song(), "a", "first", start);
  finish(s, "first", true);
  assert.equal(s.bans.abcdefghijk.remaining, 1);
  enqueue(s, song(), "b", "second", start);
  markStarted(s, "second", start);
  assert.equal(s.bans.abcdefghijk.remaining, 0);
});
test("blacklist applied to already-started song counts future plays and zero stops it", () => {
  const s = initialState();
  enqueue(s, song(), "a", "first", start);
  markStarted(s, "first", start);
  blacklist(s, song(), 1);
  assert.equal(s.bans.abcdefghijk.remaining, 1);
  assert.equal(s.current?.key, "first");
  blacklist(s, song(), 0);
  assert.equal(s.current, null);
});
test("failed fallback gets removed instead of looping forever", () => {
  const s = initialState();
  s.fallback = [song()];
  enqueue(s, song("123456789ab"), "a", "first", start);
  finish(s, "first");
  const fallback = s.current!.key;
  finish(s, fallback, true);
  assert.equal(s.current, null);
});
test("public snapshots never reveal requester identities, receipts or throttle data", () => {
  const s = initialState();
  enqueue(s, song(), "private-user-id", "one", start);
  const snapshot = JSON.stringify(
    publicRoom("room", s, false, new Date().toISOString()),
  );
  assert.ok(!snapshot.includes("private-user-id"));
  assert.ok(!snapshot.includes("receipts"));
  assert.ok(!snapshot.includes("lastRequests"));
});

test("keyless metadata queues without inventing duration, then host observations enforce the limit", () => {
  const s = initialState();
  const pending = { ...song(), seconds: 0, durationPending: true };
  enqueue(s, pending, "a", "keyless-one", start);
  assert.equal(s.current?.video.durationPending, true);
  observeDuration(s, "wrong-key", 180, start);
  assert.equal(s.current?.video.durationPending, true);
  observeDuration(s, "keyless-one", 601, start);
  assert.equal(s.current, null);
  assert.equal(s.entries[0].status, "removed");
  assert.match(s.entries[0].reason!, /10/);
  assert.equal(s.entries[0].startedAt, undefined);
});
test("verified keyless playback updates duration and charges blacklist allowance once", () => {
  const s = initialState();
  s.bans.abcdefghijk = { title: "Good song", remaining: 1 };
  enqueue(
    s,
    { ...song(), seconds: 0, durationPending: true },
    "a",
    "keyless-one",
    start,
  );
  observeDuration(s, "keyless-one", 0, start);
  assert.equal(s.bans.abcdefghijk.remaining, 1);
  observeDuration(s, "keyless-one", 180, start);
  observeDuration(s, "keyless-one", 180, start + 1);
  assert.equal(s.current?.video.seconds, 180);
  assert.equal(s.entries[0].video.durationPending, false);
  assert.equal(s.bans.abcdefghijk.remaining, 0);
});

test("a growing keyless stream cannot bypass max duration after its initial observation", () => {
  const s = initialState();
  enqueue(
    s,
    { ...song(), seconds: 0, durationPending: true },
    "a",
    "live-like",
    start,
  );
  observeDuration(s, "live-like", 60, start);
  assert.equal(s.current?.key, "live-like");
  observeDuration(s, "live-like", 601, start + 600000);
  assert.equal(s.current, null);
  assert.equal(s.entries[0].status, "removed");
});

test("keyless fallback broadcasts keep the live edge instead of persisting an elapsed broadcast clock", () => {
  const s = initialState();
  s.fallback = [{ ...song(), seconds: 0, durationPending: true }];
  selectNext(s);
  const key = s.current!.key;
  observeDuration(s, key, 30_000_000, start);
  assert.equal(s.current?.key, key);
  assert.equal(s.current?.video.seconds, 0);
  assert.equal(s.current?.video.durationPending, true);
  assert.equal(s.position, 0);
});

test("unlimited rooms accept long VODs but preserve live and word moderation", () => {
  const s = initialState();
  s.rules.maxMinutes = 0;
  const long = { ...song(), seconds: 7200 };
  enqueue(s, long, "a", "long", start);
  assert.equal(s.current?.video.seconds, 7200);
  assert.throws(
    () =>
      enqueue(s, { ...song("123456789ab"), live: true }, "b", "live", start),
    /ไลฟ์/,
  );
  assert.throws(
    () =>
      enqueue(
        s,
        { ...song("123456789ab"), title: "18+ forbidden" },
        "b",
        "blocked",
        start,
      ),
    /คำต้องห้าม/,
  );
  s.rules.maxMinutes = 10;
  assert.throws(
    () =>
      enqueue(s, { ...song("123456789ab"), seconds: 601 }, "b", "over", start),
    /10/,
  );
});
