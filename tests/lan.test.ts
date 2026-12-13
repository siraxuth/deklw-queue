import { test } from "node:test";
import assert from "node:assert/strict";
import { requestId } from "../src/lib/client";
import { initialState, publicRoom } from "../src/lib/domain";
import { originGuard, clientIp } from "../src/lib/server/auth";

test("HTTP Wi-Fi clients generate valid unique UUIDs without crypto.randomUUID", () => {
  const insecureContextCrypto = {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  };
  const a = requestId(insecureContextCrypto);
  const b = requestId(insecureContextCrypto);
  assert.match(
    a,
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  );
  assert.notEqual(a, b);
});
test("QR URLs use the configured LAN address regardless of the host page origin", () => {
  const snapshot = publicRoom(
    "room123",
    initialState(),
    true,
    new Date().toISOString(),
    "http://192.168.1.50:3000",
  );
  assert.equal(snapshot.joinUrl, "http://192.168.1.50:3000/room123/join");
  assert.ok(!snapshot.joinUrl.includes("localhost"));
});
test("only configured origins can mutate rooms: LAN and localhost aliases work", () => {
  const previous = {
    url: process.env.APP_URL,
    aliases: process.env.APP_ALLOWED_ORIGINS,
  };
  process.env.APP_URL = "http://192.168.1.50:3000";
  process.env.APP_ALLOWED_ORIGINS =
    "http://localhost:3000,http://127.0.0.1:3000";
  try {
    for (const origin of [
      process.env.APP_URL,
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ])
      assert.doesNotThrow(() =>
        originGuard(
          new Request("http://localhost:3000/api/rooms", {
            headers: { Origin: origin },
          }),
        ),
      );
    for (const origin of [
      "https://evil.example",
      "http://localhost:3001",
      "http://localhost:3000.evil.example",
      "null",
    ])
      assert.throws(() =>
        originGuard(
          new Request("http://localhost:3000/api/rooms", {
            headers: { Origin: origin },
          }),
        ),
      );
    assert.throws(() =>
      originGuard(new Request("http://localhost:3000/api/rooms")),
    );
    delete process.env.APP_ALLOWED_ORIGINS;
    assert.throws(() =>
      originGuard(
        new Request("http://localhost:3000/api/rooms", {
          headers: { Origin: "http://localhost:3000" },
        }),
      ),
    );
  } finally {
    if (previous.url === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previous.url;
    if (previous.aliases === undefined) delete process.env.APP_ALLOWED_ORIGINS;
    else process.env.APP_ALLOWED_ORIGINS = previous.aliases;
  }
});

test("isolated tunnel mode uses Cloudflare client IP and ignores spoofed x-real-ip", () => {
  const previous = process.env.TRUST_CLOUDFLARE_PROXY;
  const request = new Request("https://queue.example/api/rooms", {
    headers: { "cf-connecting-ip": "203.0.113.8", "x-real-ip": "198.51.100.2" },
  });
  try {
    delete process.env.TRUST_CLOUDFLARE_PROXY;
    assert.equal(clientIp(request), "198.51.100.2");
    process.env.TRUST_CLOUDFLARE_PROXY = "true";
    assert.equal(clientIp(request), "203.0.113.8");
    assert.equal(
      clientIp(
        new Request(request, { headers: { "x-real-ip": "198.51.100.3" } }),
      ),
      "local",
    );
    assert.equal(
      clientIp(
        new Request(request, { headers: { "cf-connecting-ip": "not-an-ip" } }),
      ),
      "local",
    );
    assert.equal(
      clientIp(
        new Request(request, {
          headers: { "cf-connecting-ip": "2001:db8::1" },
        }),
      ),
      "2001:db8::1",
    );
  } finally {
    if (previous === undefined) delete process.env.TRUST_CLOUDFLARE_PROXY;
    else process.env.TRUST_CLOUDFLARE_PROXY = previous;
  }
});
