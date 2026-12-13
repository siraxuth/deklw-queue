import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decryptRecovery,
  makeRecovery,
  normalizeRecovery,
  recoveryDigest,
} from "../src/lib/server/recovery";

test("recovery codes support grouped input and authenticated encrypted storage", () => {
  process.env.SESSION_SECRET = "recovery-test-secret-at-least-32-characters";
  const value = makeRecovery();
  assert.match(value.code, /^\d{6}$/);
  assert.equal(decryptRecovery(value.ciphertext), value.code);
  assert.equal(recoveryDigest(value.code), value.digest);
  assert.equal(value.ciphertext.includes(value.code), false);
  assert.deepEqual(normalizeRecovery(" 012-345 "), {
    kind: "numeric",
    code: "012345",
  });
  assert.deepEqual(normalizeRecovery(" 1234 5678-9012 "), {
    kind: "numeric",
    code: "123456789012",
  });
  assert.equal(
    normalizeRecovery("old-recovery-token-1234567890").kind,
    "legacy",
  );
  assert.throws(() => normalizeRecovery("e5e4777f7b5f"));
  const parts = value.ciphertext.split(".");
  parts[2] = Buffer.alloc(16).toString("base64url");
  assert.throws(() => decryptRecovery(parts.join(".")));
  process.env.SESSION_SECRET = "another-recovery-secret-at-least-32-characters";
  assert.throws(() => decryptRecovery(value.ciphertext));
  assert.notEqual(recoveryDigest(value.code), value.digest);
});
