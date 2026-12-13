import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { youtube } from "../src/lib/server/youtube";
import { pool } from "../src/lib/server/db";

const item = () => ({
  id: "abcdefghijk",
  snippet: {
    title: "Good song",
    channelTitle: "Artist",
    liveBroadcastContent: "none",
  },
  contentDetails: {
    duration: "PT3M15S",
    contentRating: {},
    regionRestriction: {},
  },
  status: {
    embeddable: true,
    privacyStatus: "public",
    uploadStatus: "processed",
  },
});
test("YouTube metadata boundary verifies duration, age, embedding, region, malformed responses and quota failures", async () => {
  process.env.YOUTUBE_API_KEY = "isolated-test-key";
  process.env.YOUTUBE_REGION = "TH";
  let current = item();
  let status = 200;
  let body: unknown = null;
  let budget = 1;
  mock.method(pool, "query", async (sql: string) => ({
    rows: sql.startsWith("INSERT INTO queue_api_budget")
      ? [{ count: budget }]
      : [],
  }));
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json(body ?? { items: [current] }, { status }),
  );
  try {
    const video = await youtube("abcdefghijk", "room");
    assert.equal(video.seconds, 195);
    assert.equal(video.title, "Good song");
    assert.equal(video.live, false);
    current.snippet.liveBroadcastContent = "live";
    current.contentDetails.duration = "P0D";
    const live = await youtube("abcdefghijk", "room");
    assert.equal(live.live, true);
    assert.equal(live.seconds, 0);
    current = item();
    current.status.embeddable = false;
    await assert.rejects(() => youtube("abcdefghijk", "room"), /ไม่อนุญาต/);
    current = item();
    current.contentDetails.contentRating = { ytRating: "ytAgeRestricted" };
    await assert.rejects(() => youtube("abcdefghijk", "room"), /จำกัดอายุ/);
    current = item();
    current.contentDetails.regionRestriction = { blocked: ["TH"] };
    await assert.rejects(() => youtube("abcdefghijk", "room"), /ประเทศ/);
    current = item();
    body = { items: [] };
    await assert.rejects(() => youtube("abcdefghijk", "room"), /ไม่พบเพลง/);
    body = { items: [{ id: "bad" }] };
    await assert.rejects(() => youtube("abcdefghijk", "room"), /ไม่สมบูรณ์/);
    body = null;
    status = 403;
    await assert.rejects(() => youtube("abcdefghijk", "room"), /ปฏิเสธคำขอ/);
    status = 200;
    const calls = fetchMock.mock.callCount();
    budget = 9001;
    await assert.rejects(() => youtube("abcdefghijk", "room"), /โควตา/);
    assert.equal(fetchMock.mock.callCount(), calls);
  } finally {
    mock.restoreAll();
    delete process.env.YOUTUBE_API_KEY;
  }
});

test("keyless oEmbed retrieves real titles without Data API quotas or accepting injected HTML", async () => {
  delete process.env.YOUTUBE_API_KEY;
  let status = 200;
  let body: unknown = {
    title: "Example song",
    author_name: "Artist",
    provider_name: "YouTube",
    type: "video",
    html: "<script>ignored</script>",
  };
  const queries: string[] = [];
  let target = "";
  mock.method(pool, "query", async (sql: string) => {
    queries.push(sql);
    return { rows: [] };
  });
  mock.method(globalThis, "fetch", async (url: URL | RequestInfo) => {
    target = String(url);
    return Response.json(body, { status });
  });
  try {
    const video = await youtube("abcdefghijk", "room");
    assert.equal(video.title, "Example song");
    assert.equal(video.seconds, 0);
    assert.equal(video.durationPending, true);
    assert.equal(new URL(target).hostname, "www.youtube.com");
    assert.equal(new URL(target).pathname, "/oembed");
    assert.ok(!target.includes("key="));
    assert.ok(!queries.some((sql) => sql.includes("queue_api_budget")));
    assert.ok(!("html" in video));
    status = 403;
    await assert.rejects(() => youtube("abcdefghijk", "room"), /ไม่เปิดเผย/);
    status = 200;
    body = { title: "incomplete" };
    await assert.rejects(() => youtube("abcdefghijk", "room"), /ไม่สมบูรณ์/);
  } finally {
    mock.restoreAll();
  }
});
