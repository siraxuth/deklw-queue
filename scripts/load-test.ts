import { performance } from "node:perf_hooks";
// Run only against an isolated, seeded test deployment; no production mutations.
const base = process.env.LOAD_TEST_URL;
const roomIds = process.env.LOAD_TEST_ROOMS?.split(",").filter(Boolean);
if (!base || !roomIds?.length)
  throw new Error(
    "Set LOAD_TEST_URL and LOAD_TEST_ROOMS (20 comma-separated test room IDs). Set LOAD_TEST_HOST_COOKIE to a test host cookie to measure event latency.",
  );
const controllers: AbortController[] = [];
const times: number[] = [];
const connections: Promise<void>[] = [];
let opened = 0;
let failed = 0;
let probeTimestamp: number | null = null;
const failures: Record<string, number> = {};
function fail(reason: string) {
  failed++;
  failures[reason] = (failures[reason] || 0) + 1;
}
const started = performance.now();
for (const id of roomIds)
  for (let i = 0; i < 50; i++) {
    const controller = new AbortController();
    controllers.push(controller);
    connections.push(
      (async () => {
        try {
          const response = await fetch(`${base}/api/rooms/${id}`, {
            signal: controller.signal,
          });
          if (!response.ok) {
            fail(`snapshot:${response.status}`);
            return;
          }
          const cookie = response.headers
            .getSetCookie()
            .map((v) => v.split(";")[0])
            .join("; ");
          const events = await fetch(`${base}/api/rooms/${id}/events`, {
            headers: { Cookie: cookie },
            signal: controller.signal,
          });
          if (!events.ok || !events.body) {
            fail(`stream:${events.status}`);
            return;
          }
          const reader = events.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let first = true;
          let measured = false;
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let end: number;
            while ((end = buffer.indexOf("\n\n")) >= 0) {
              const frame = buffer.slice(0, end);
              buffer = buffer.slice(end + 2);
              const data = frame
                .split("\n")
                .find((line) => line.startsWith("data: "));
              if (!data) continue;
              if (first) {
                opened++;
                first = false;
              }
              const room = JSON.parse(data.slice(6));
              if (room.rules?.name.startsWith("Load probe ")) {
                const timestamp = Number(room.rules.name.slice(11));
                if (!measured && timestamp === probeTimestamp) {
                  times.push(Date.now() - timestamp);
                  measured = true;
                }
              }
            }
          }
        } catch (error) {
          if (!controller.signal.aborted)
            fail(`fetch:${error instanceof Error ? error.name : "unknown"}`);
        }
      })(),
    );
  }
await new Promise((resolve) => setTimeout(resolve, 20000));
if (process.env.LOAD_TEST_HOST_COOKIE) {
  const id = roomIds[0];
  const cookie = process.env.LOAD_TEST_HOST_COOKIE;
  const response = await fetch(`${base}/api/rooms/${id}`, {
    headers: { Cookie: cookie },
  });
  const snapshot = await response.json();
  probeTimestamp = Date.now();
  const probe = await fetch(`${base}/api/rooms/${id}`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: new URL(base).origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "rules",
      rules: { ...snapshot.rules, name: `Load probe ${probeTimestamp}` },
    }),
  });
  if (!probe.ok) console.error("Latency probe rejected:", probe.status);
}
await new Promise((resolve) => setTimeout(resolve, 10000));
controllers.forEach((c) => c.abort());
await Promise.all(connections);
times.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      expected: roomIds.length * 50,
      opened,
      failed,
      failures,
      latencySamples: times.length,
      elapsedSeconds: (performance.now() - started) / 1000,
      deliveryP95Ms: times.length
        ? times[Math.floor(times.length * 0.95)]
        : null,
      note: "Measure CPU/RAM externally. Latency sample covers the first room only. Network/API playback is separate.",
    },
    null,
    2,
  ),
);
if (
  failed ||
  opened < roomIds.length * 50 ||
  (Boolean(process.env.LOAD_TEST_HOST_COOKIE) && times.length < 50) ||
  (times.length && times[Math.floor(times.length * 0.95)] > 2000)
)
  process.exitCode = 1;
