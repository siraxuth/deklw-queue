import { pool } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await pool.query("SELECT 1 FROM queue_rooms LIMIT 1");
    const configured = Boolean(
      process.env.SESSION_SECRET &&
      process.env.SCHOOL_CODE_HASH &&
      process.env.APP_URL &&
      process.env.YOUTUBE_API_KEY,
    );
    return Response.json(
      { status: configured ? "ready" : "configuration-required" },
      { status: configured ? 200 : 503 },
    );
  } catch {
    return Response.json({ status: "database-unavailable" }, { status: 503 });
  }
}
