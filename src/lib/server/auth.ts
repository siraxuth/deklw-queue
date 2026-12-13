import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { AppError } from "../domain";
import { rateLimit } from "./db";
export const secret = () => {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32)
    throw new AppError("เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า SESSION_SECRET", 503);
  return value;
};
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(24).toString("base64url");
export const matches = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}
export function signed(value: string) {
  return `${value}.${sign(value)}`;
}
export function unsigned(value?: string) {
  if (!value) return null;
  const index = value.lastIndexOf(".");
  const raw = value.slice(0, index);
  return index > 0 && matches(value.slice(index + 1), sign(raw)) ? raw : null;
}
export async function setCookie(name: string, value: string, days = 7) {
  (await cookies()).set(name, value, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.COOKIE_SECURE !== "false",
    sameSite: "lax",
    path: "/",
    maxAge: days * 86400,
  });
}
export async function guest() {
  const jar = await cookies();
  let id = unsigned(jar.get("queue_guest")?.value);
  if (!id) {
    id = token();
    await setCookie("queue_guest", signed(id));
  }
  return id;
}
export async function host(id: string, expected: string) {
  const raw = (await cookies()).get(`queue_host_${id}`)?.value;
  return Boolean(raw && matches(hash(raw), expected));
}
export function originGuard(request: Request) {
  const expected = process.env.APP_URL;
  if (!expected) throw new AppError("เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า APP_URL", 503);
  const origins = [
    expected,
    ...(process.env.APP_ALLOWED_ORIGINS || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  ];
  const allowed = new Set(origins.map((value) => new URL(value).origin));
  if (!allowed.has(request.headers.get("origin") || ""))
    throw new AppError("ที่มาของคำขอไม่ถูกต้อง", 403);
}
export function clientIp(request: Request) {
  // This opt-in is only for the isolated, unpublished web service behind cloudflared.
  const value =
    request.headers.get(
      process.env.TRUST_CLOUDFLARE_PROXY === "true"
        ? "cf-connecting-ip"
        : "x-real-ip",
    ) || "";
  return isIP(value) ? value : "local";
}
export async function ipLimit(
  request: Request,
  category: string,
  limit: number,
  seconds = 60,
) {
  const ip = clientIp(request);
  await rateLimit(hash(`${category}:${ip}`), limit, seconds);
}
export function requireHost(ok: boolean) {
  if (!ok) throw new AppError("ต้องใช้สิทธิ์โฮสต์", 403);
}
export async function jsonBody(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 16384)
    throw new AppError("ข้อมูลยาวเกินไป", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new AppError("ไม่มีข้อมูลคำขอ");
  let text = "";
  let bytes = 0;
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 16384) {
      await reader.cancel();
      throw new AppError("ข้อมูลยาวเกินไป", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    throw new AppError("รูปแบบ JSON ไม่ถูกต้อง");
  }
}
export function apiError(error: unknown) {
  if (error instanceof AppError)
    return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof Error && error.name === "ZodError")
    return Response.json({ error: "ข้อมูลคำขอไม่ถูกต้อง" }, { status: 400 });
  const code =
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]+$/.test(error.code)
      ? error.code
      : undefined;
  const reason =
    error instanceof Error &&
    error.message.startsWith("timeout exceeded when trying to connect")
      ? "database-pool-timeout"
      : "request-failed";
  console.error("Queue request failed", {
    type: error instanceof Error ? error.name : "unknown",
    code,
    reason,
  });
  return Response.json(
    { error: "ระบบเชื่อมต่อไม่สำเร็จ กรุณาลองใหม่" },
    { status: 503 },
  );
}
