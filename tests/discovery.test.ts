import { test, mock } from "node:test";
import assert from "node:assert/strict";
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
