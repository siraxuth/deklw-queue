import { test } from "node:test";
import assert from "node:assert/strict";
import { deploymentConfig } from "../deploy/web.mjs";
const env = {
  APP_URL: "https://queue.example/",
  SESSION_SECRET: "isolated-test-secret-at-least-32-characters",
  PGUSER: "queue",
  PGDATABASE: "queue",
  PGPASSWORD: "special:@/$#%' password",
};
test("deployment builds escaped database URLs and enforces secure public origins", () => {
  const config = deploymentConfig(env);
  const db = new URL(config.DATABASE_URL);
  assert.equal(decodeURIComponent(db.password), env.PGPASSWORD);
  assert.equal(db.hostname, "db");
  assert.equal(db.pathname, "/queue");
  assert.equal(config.APP_URL, "https://queue.example");
  assert.equal(config.COOKIE_SECURE, "true");
  assert.equal(config.HOSTNAME, "0.0.0.0");
  assert.throws(
    () => deploymentConfig({ ...env, SESSION_SECRET: "short" }),
    /SESSION_SECRET/,
  );
  assert.throws(() => deploymentConfig({ ...env, PGPASSWORD: "" }), /password/);
  for (const APP_URL of [
    "http://queue.example",
    "https://queue.example/room",
    "https://user:secret@queue.example",
    "https://queue.example/?secret=value",
    "invalid",
  ])
    assert.throws(() => deploymentConfig({ ...env, APP_URL }), /APP_URL/);
  assert.throws(
    () => deploymentConfig({ ...env, DATABASE_URL: "https://db.example" }),
    /DATABASE_URL/,
  );
  assert.equal(
    new URL(
      deploymentConfig({
        ...env,
        DATABASE_URL: "postgresql://app:test@db:5432/custom",
      }).DATABASE_URL,
    ).pathname,
    "/custom",
  );
});
