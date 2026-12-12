import { AppError, durationSeconds, type Video } from "../domain";
import { pool } from "./db";
import { z } from "zod";
const itemSchema = z.object({
  id: z.string(),
  snippet: z.object({
    title: z.string(),
    channelTitle: z.string(),
    liveBroadcastContent: z.string().optional(),
  }),
  contentDetails: z.object({
    duration: z.string().optional(),
    contentRating: z.record(z.string(), z.string()).optional(),
    regionRestriction: z
      .object({
        allowed: z.array(z.string()).optional(),
        blocked: z.array(z.string()).optional(),
      })
      .optional(),
  }),
  status: z.object({
    embeddable: z.boolean(),
    privacyStatus: z.string(),
    uploadStatus: z.string().optional(),
  }),
});
export async function youtube(id: string, room: string): Promise<Video> {
  const cached = await pool.query<{ video: Video }>(
    "SELECT video FROM queue_video_cache WHERE room_id=$1 AND video_id=$2 AND expires_at>now()",
    [room, id],
  );
  if (cached.rows[0]) return cached.rows[0].video;
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new AppError("ยังไม่ได้ตั้งค่า YouTube API key กรุณาแจ้งผู้ดูแล", 503);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
  }).format(new Date());
  const budget = Number(process.env.YOUTUBE_DAILY_BUDGET || 9000);
  const spent = await pool.query<{ count: number }>(
    "INSERT INTO queue_api_budget(day,count) VALUES($1,1) ON CONFLICT(day) DO UPDATE SET count=queue_api_budget.count+1 RETURNING count",
    [date],
  );
  if (spent.rows[0].count > budget)
    throw new AppError("โควตาตรวจสอบเพลงวันนี้เต็มแล้ว กรุณาลองใหม่วันถัดไป", 503);
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.search = new URLSearchParams({
    part: "snippet,contentDetails,status",
    id,
    key,
  }).toString();
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
  } catch {
    throw new AppError("ติดต่อ YouTube ไม่ได้ กรุณาลองใหม่", 503);
  }
  if (!response.ok)
    throw new AppError(
      response.status === 403
        ? "YouTube ปฏิเสธคำขอหรือโควตาเต็ม กรุณาแจ้งผู้ดูแล"
        : "ตรวจสอบเพลงกับ YouTube ไม่สำเร็จ",
      503,
    );
  const parsed = z
    .object({ items: z.array(itemSchema) })
    .safeParse(await response.json());
  if (!parsed.success) throw new AppError("ข้อมูลเพลงจาก YouTube ไม่สมบูรณ์", 503);
  const item = parsed.data.items[0];
  if (!item) throw new AppError("ไม่พบเพลง หรือคลิปเป็นส่วนตัว");
  if (
    !item.status.embeddable ||
    item.status.privacyStatus !== "public" ||
    (item.status.uploadStatus && item.status.uploadStatus !== "processed")
  )
    throw new AppError("คลิปนี้ไม่อนุญาตให้เล่นในเว็บไซต์");
  if (item.contentDetails.contentRating?.ytRating === "ytAgeRestricted")
    throw new AppError("ไม่รับคลิปจำกัดอายุ");
  const country = process.env.YOUTUBE_REGION || "TH";
  const region = item.contentDetails.regionRestriction;
  if (
    region?.blocked?.includes(country) ||
    (region?.allowed && !region.allowed.includes(country))
  )
    throw new AppError("คลิปนี้เปิดในประเทศที่ตั้งค่าไว้ไม่ได้");
  if (item.snippet.liveBroadcastContent === "upcoming")
    throw new AppError("คลิปนี้ยังไม่เริ่มเผยแพร่");
  const video: Video = {
    id,
    title: item.snippet.title,
    channel: item.snippet.channelTitle,
    seconds: durationSeconds(item.contentDetails.duration || "P0D"),
    live: item.snippet.liveBroadcastContent === "live",
    thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  };
  await pool.query(
    "INSERT INTO queue_video_cache(room_id,video_id,video,expires_at) SELECT $1,$2,$3::jsonb,now()+interval '6 hours' WHERE EXISTS(SELECT 1 FROM queue_rooms WHERE id=$1 AND expires_at>now()) ON CONFLICT(room_id,video_id) DO UPDATE SET video=EXCLUDED.video, expires_at=EXCLUDED.expires_at",
    [room, id, JSON.stringify(video)],
  );
  return video;
}
