import { z } from "zod";
import {
  apiError,
  hash,
  ipLimit,
  jsonBody,
  matches,
  originGuard,
  school,
  setCookie,
  signed,
} from "@/lib/server/auth";
import { AppError } from "@/lib/domain";
export const runtime = "nodejs";
export async function GET() {
  return Response.json(
    { school: await school() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: Request) {
  try {
    originGuard(request);
    await ipLimit(request, "school", 10, 900);
    const { code } = z
      .object({ code: z.string().min(1).max(200) })
      .parse(await jsonBody(request));
    if (!process.env.SCHOOL_CODE_HASH)
      throw new AppError("ผู้ดูแลยังไม่ได้ตั้งค่ารหัสโรงเรียน", 503);
    if (!matches(hash(code), process.env.SCHOOL_CODE_HASH))
      throw new AppError("รหัสโรงเรียนไม่ถูกต้อง", 403);
    await setCookie(
      "queue_school",
      signed(
        `${Date.now() + 7 * 86400000}:${process.env.SCHOOL_CODE_HASH.slice(0, 16)}`,
      ),
    );
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
