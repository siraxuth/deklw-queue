import { pool } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await pool.query("SELECT 1 FROM queue_rooms LIMIT 1");
    const configured = Boolean(
      process.env.SESSION_SECRET && process.env.APP_URL,
    );
    return Response.json(
      {
        status: configured ? "ready" : "configuration-required",
        youtubeMode: process.env.YOUTUBE_API_KEY ? "data-api" : "keyless",
      },
      { status: configured ? 200 : 503 },
    );
  } catch {
    return Response.json({ status: "database-unavailable" }, { status: 503 });
  }
}
