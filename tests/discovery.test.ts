import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { rankMusic } from "../src/lib/discovery";
import { defaultRules, type Video } from "../src/lib/domain";
import { discover, discoveryInput } from "../src/lib/server/discovery";
import { pool } from "../src/lib/server/db";
const item = (id: string) => ({
  id,
  snippet: {
    title: "Song",
    channelTitle: "Artist",
    liveBroadcastContent: "none",
  },
  contentDetails: { duration: "PT3M" },
  status: { privacyStatus: "public", embeddable: true },
});
test("music discovery hydrates safe search results, batches metadata, caches publicly and separates search budget", async () => {
  process.env.YOUTUBE_API_KEY = "test-private-key";
  let result: unknown;
  const requests: URL[] = [];
  const budgets: string[] = [];
  mock.method(pool, "query", async (sql: string, values: unknown[]) => {
    if (sql.startsWith("SELECT result"))
      return { rows: result ? [{ result }] : [] };
    if (sql.startsWith("INSERT INTO queue_discovery_cache"))
      result = JSON.parse(String(values[1]));
    if (sql.startsWith("INSERT INTO queue_") && sql.includes("budget")) {
      budgets.push(sql);
      return { rows: [{ count: 1 }] };
    }
    return { rows: [] };
  });
  mock.method(globalThis, "fetch", async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    requests.push(url);
    return Response.json(
      url.pathname.endsWith("search")
        ? {
            items: [
              { id: { videoId: "abcdefghijk" } },
              { id: { videoId: "12345678901" } },
            ],
          }
        : {
            items: [
              item("abcdefghijk"),
              {
                ...item("12345678901"),
                status: { privacyStatus: "public", embeddable: false },
              },
            ],
          },
    );
  });
  try {
    const input = discoveryInput.parse({
      mode: "search",
      q: "เพลง",
      genre: "pop",
    });
    const [a, b] = await Promise.all([discover(input), discover(input)]);
    assert.deepEqual(a, b);
    assert.equal(a.videos.length, 1);
    assert.equal(a.videos[0].seconds, 180);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].searchParams.get("safeSearch"), "strict");
    assert.equal(requests[0].searchParams.get("videoCategoryId"), "10");
    assert.equal(requests[0].searchParams.get("q"), "เพลง pop music");
    assert.equal(requests[1].searchParams.get("id"), "abcdefghijk,12345678901");
    assert.ok(budgets.some((sql) => sql.includes("queue_search_budget")));
    assert.ok(budgets.some((sql) => sql.includes("queue_api_budget")));
    await discover(input);
    assert.equal(requests.length, 2);
    assert.ok(!JSON.stringify(a).includes("test-private-key"));
    result = undefined;
    requests.length = 0;
    await discover(discoveryInput.parse({ mode: "popular" }));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].searchParams.get("chart"), "mostPopular");
    assert.equal(requests[0].searchParams.get("regionCode"), "TH");
    await discover(
      discoveryInput.parse({ mode: "popular", q: "ignored", genre: "rock" }),
    );
    assert.equal(requests.length, 1);
  } finally {
    mock.restoreAll();
    delete process.env.YOUTUBE_API_KEY;
  }
});
test("invalid discovery requests and exhausted search budgets never reach YouTube", async () => {
  assert.equal(discoveryInput.safeParse({ mode: "search" }).success, false);
  assert.equal(
    discoveryInput.safeParse({ mode: "search", q: "x" }).success,
    false,
  );
  assert.equal(
    discoveryInput.safeParse({ mode: "search", genre: "invented" }).success,
    false,
  );
  assert.equal(
    discoveryInput.safeParse({ mode: "search", genre: "lofi" }).success,
    true,
  );
  process.env.YOUTUBE_API_KEY = "isolated";
  mock.method(pool, "query", async (sql: string) => ({
    rows: sql.includes("queue_search_budget") ? [{ count: 91 }] : [],
  }));
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [] }),
  );
  try {
    await assert.rejects(
      () => discover(discoveryInput.parse({ mode: "search", q: "quota" })),
      /โควตาค้นหา/,
    );
    assert.equal(fetchMock.mock.callCount(), 0);
  } finally {
    mock.restoreAll();
    delete process.env.YOUTUBE_API_KEY;
  }
});

test("eligible songs lead results under the exact room cap; unlimited keeps long songs eligible", () => {
  const video = (id: string, seconds: number, title = "song"): Video => ({
    id,
    title,
    seconds,
    channel: "artist",
    live: false,
    thumbnail: "https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg",
  });
  const videos = [
    video("long", 3600),
    video("short", 180),
    video("exact", 600),
    video("over", 601),
    video("word", 60, "18+"),
    video("ban", 120),
  ];
  const bans = { ban: { title: "song", remaining: 0 } };
  const limited = rankMusic(videos, defaultRules, bans);
  assert.deepEqual(
    limited.filter((v) => !v.blocked).map((v) => v.video.id),
    ["short", "exact"],
  );
  assert.deepEqual(
    limited.slice(0, 2).map((v) => v.video.id),
    ["short", "exact"],
  );
  const unlimited = rankMusic(videos, { ...defaultRules, maxMinutes: 0 }, bans);
  assert.deepEqual(
    unlimited.filter((v) => !v.blocked).map((v) => v.video.id),
    ["long", "short", "exact", "over"],
  );
  assert.ok(unlimited.find((v) => v.video.id === "word")?.blocked);
  assert.ok(unlimited.find((v) => v.video.id === "ban")?.blocked);
});
test("limited music searches combine short and medium bands and share candidates across exact room limits", async () => {
  process.env.YOUTUBE_API_KEY = "band-test";
  let cached: unknown;
  let failMedium = false;
  const requests: URL[] = [];
  mock.method(pool, "query", async (sql: string, values: unknown[]) => {
    if (sql.startsWith("SELECT result"))
      return { rows: cached ? [{ result: cached }] : [] };
    if (sql.startsWith("INSERT INTO queue_discovery_cache"))
      cached = JSON.parse(String(values[1]));
    return { rows: sql.includes("budget") ? [{ count: 1 }] : [] };
  });
  mock.method(globalThis, "fetch", async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    requests.push(url);
    if (
      failMedium &&
      url.pathname.endsWith("search") &&
      url.searchParams.get("videoDuration") === "medium"
    )
      return Response.json({ error: {} }, { status: 503 });
    return Response.json(
      url.pathname.endsWith("search")
        ? {
            items: [
              {
                id: {
                  videoId:
                    url.searchParams.get("videoDuration") === "short"
                      ? "abcdefghijk"
                      : "12345678901",
                },
              },
            ],
          }
        : {
            items: [
              item("abcdefghijk"),
              { ...item("12345678901"), contentDetails: { duration: "PT8M" } },
            ],
          },
    );
  });
  try {
    const input = discoveryInput.parse({ mode: "search", genre: "thai" });
    const result = await discover(input, 10);
    assert.equal(result.videos.length, 2);
    assert.deepEqual(
      requests
        .filter((r) => r.pathname.endsWith("search"))
        .map((r) => r.searchParams.get("videoDuration"))
        .sort(),
      ["medium", "short"],
    );
    assert.ok(requests[0].searchParams.get("q")?.includes("official MV"));
    assert.ok(requests[0].searchParams.get("q")?.includes("-รวมเพลง"));
    assert.equal(requests.length, 3);
    await discover(input, 5);
    assert.equal(requests.length, 3);
    cached = undefined;
    failMedium = true;
    const partial = await discover(
      discoveryInput.parse({ mode: "search", q: "partial", genre: "thai" }),
      10,
    );
    assert.ok(partial.notice);
    assert.equal(partial.videos.length, 1);
    assert.equal(
      rankMusic(result.videos, { ...defaultRules, maxMinutes: 5 }, {}).filter(
        (v) => !v.blocked,
      ).length,
      1,
    );
  } finally {
    mock.restoreAll();
    delete process.env.YOUTUBE_API_KEY;
  }
});
