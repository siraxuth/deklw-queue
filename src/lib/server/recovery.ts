import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
} from "node:crypto";
import type { PoolClient } from "pg";
import { AppError } from "../domain";
import { matches, secret } from "./auth";
import type { RoomRow } from "./db";

export function normalizeRecovery(value: string) {
  const raw = value.trim();
  const digits = raw.replace(/[\s-]/g, "");
  if (/^(?:\d{6}|\d{12})$/.test(digits))
    return { kind: "numeric" as const, code: digits };
  if (/^[A-Za-z0-9_-]{20,100}$/.test(raw))
    return { kind: "legacy" as const, code: raw };
  throw new AppError("กรอกรหัสกู้ห้อง 6 หลักให้ครบ");
}
export function recoveryDigest(code: string) {
  return createHmac("sha256", secret())
    .update(`queue:recovery:lookup:v1:${code}`)
    .digest("hex");
}
function encryptionKey() {
  return createHmac("sha256", secret())
    .update("queue:recovery:encryption:v1")
    .digest();
}
export function makeRecovery() {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(code, "utf8"),
    cipher.final(),
  ]);
  return {
    code,
    digest: recoveryDigest(code),
    ciphertext: [
      "v1",
      iv.toString("base64url"),
      cipher.getAuthTag().toString("base64url"),
      encrypted.toString("base64url"),
    ].join("."),
  };
}
export function decryptRecovery(ciphertext: string) {
  try {
    const [version, iv, tag, encrypted, extra] = ciphertext.split(".");
    if (version !== "v1" || !iv || !tag || !encrypted || extra)
      throw new Error("Invalid recovery envelope");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(iv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const code = Buffer.concat([
      decipher.update(Buffer.from(encrypted, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    if (!/^(?:\d{6}|\d{12})$/.test(code))
      throw new Error("Invalid recovery code");
    return code;
  } catch {
    throw new AppError("อ่านรหัสกู้ห้องไม่ได้ กรุณาให้ผู้ดูแลตรวจ SESSION_SECRET เดิม", 503);
  }
}
export async function ensureRecovery(row: RoomRow, client: PoolClient) {
  if (row.recovery_code_hash && row.recovery_ciphertext) {
    const code = decryptRecovery(row.recovery_ciphertext);
    if (!matches(recoveryDigest(code), row.recovery_code_hash))
      throw new AppError("ข้อมูลรหัสกู้ห้องไม่ตรงกัน", 503);
    if (code.length === 6) return code;
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const value = makeRecovery();
    await client.query("SAVEPOINT recovery_code");
    try {
      await client.query(
        "UPDATE queue_rooms SET recovery_previous_code_hash=COALESCE(recovery_code_hash,recovery_previous_code_hash),recovery_code_hash=$2,recovery_ciphertext=$3 WHERE id=$1",
        [row.id, value.digest, value.ciphertext],
      );
      await client.query("RELEASE SAVEPOINT recovery_code");
      return value.code;
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT recovery_code");
      await client.query("RELEASE SAVEPOINT recovery_code");
      if (!(
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "23505"
      ))
        throw error;
    }
  }
  throw new AppError("สร้างรหัสกู้ห้องไม่ได้ กรุณาลองใหม่", 503);
}
