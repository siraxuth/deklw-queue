import { AppError, durationSeconds, type Video } from "../domain";
import { pool } from "./db";
import { z } from "zod";
export const itemSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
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
  const key = process.env.YOUTUBE_API_KEY;
  const cached = await pool.query<{ video: Video }>(
    "SELECT video FROM queue_video_cache WHERE room_id=$1 AND video_id=$2 AND expires_at>now()",
    [room, id],
  );
  if (cached.rows[0] && (!key || !cached.rows[0].video.durationPending))
    return cached.rows[0].video;
  if (!key) return youtubeOEmbed(id, room);
  const response = await youtubeRequest("videos", {
    part: "snippet,contentDetails,status",
    id,
  });
  const parsed = z
    .object({ items: z.array(itemSchema) })
    .safeParse(await response.json());
  if (!parsed.success) throw new AppError("ข้อมูลเพลงจาก YouTube ไม่สมบูรณ์", 503);
  const item = parsed.data.items[0];
  if (!item) throw new AppError("ไม่พบเพลง หรือคลิปเป็นส่วนตัว");
  const video = videoFromItem(item);
  await pool.query(
    "INSERT INTO queue_video_cache(room_id,video_id,video,expires_at) SELECT $1,$2,$3::jsonb,now()+interval '6 hours' WHERE EXISTS(SELECT 1 FROM queue_rooms WHERE id=$1 AND expires_at>now()) ON CONFLICT(room_id,video_id) DO UPDATE SET video=EXCLUDED.video, expires_at=EXCLUDED.expires_at",
    [room, id, JSON.stringify(video)],
  );
  return video;
}

export function videoFromItem(item: z.infer<typeof itemSchema>): Video {
  const live = item.snippet.liveBroadcastContent === "live";
  // Active broadcasts can be public/embeddable while upload processing is still in progress.
  const playableUpload =
    !item.status.uploadStatus ||
    item.status.uploadStatus === "processed" ||
    (live && item.status.uploadStatus === "uploaded");
  if (
    !item.status.embeddable ||
    item.status.privacyStatus !== "public" ||
    !playableUpload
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
    id: item.id,
    title: item.snippet.title,
    channel: item.snippet.channelTitle,
    seconds: durationSeconds(item.contentDetails.duration || "P0D"),
    live,
    thumbnail: `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`,
  };
  return video;
}

export async function youtubeRequest(
  endpoint: "videos" | "search",
  params: Record<string, string>,
): Promise<Response> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new AppError("ผู้ดูแลยังไม่ได้ตั้งค่า YouTube API key", 503);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
  }).format(new Date());
  const table =
    endpoint === "search" ? "queue_search_budget" : "queue_api_budget";
  const configured = Number(
    endpoint === "search"
      ? process.env.YOUTUBE_SEARCH_DAILY_BUDGET || 90
      : process.env.YOUTUBE_DAILY_BUDGET || 9000,
  );
  const budget =
    Number.isFinite(configured) && configured >= 0 ? Math.floor(configured) : 0;
  const spent = await pool.query<{ count: number }>(
    `INSERT INTO ${table}(day,count) VALUES($1,1) ON CONFLICT(day) DO UPDATE SET count=${table}.count+1 RETURNING count`,
    [date],
  );
  if (spent.rows[0].count > budget)
    throw new AppError(
      endpoint === "search"
        ? "โควตาค้นหาวันนี้เต็มแล้ว ยังวางลิงก์เพลงได้"
        : "โควตาตรวจสอบเพลงวันนี้เต็มแล้ว กรุณาลองใหม่วันถัดไป",
      503,
    );
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  url.search = new URLSearchParams({ ...params, key }).toString();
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
        : "ตรวจสอบเพลงกับ YouTube ไม่สำเร็จ ตรวจสอบ API key และการเปิด API",
      503,
    );
  return response;
}

const embedSchema = z.object({
  title: z.string().max(1000).nullish(),
  author_name: z.string().max(300).nullish(),
  html: z.string().max(20000).optional(),
  provider_name: z.literal("YouTube"),
  type: z.literal("video"),
});
async function youtubeOEmbed(id: string, room: string): Promise<Video> {
  const url = new URL("https://www.youtube.com/oembed");
  url.search = new URLSearchParams({
    url: `https://www.youtube.com/watch?v=${id}`,
    format: "json",
  }).toString();
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
  } catch {
    throw new AppError("ติดต่อ YouTube ไม่ได้ กรุณาลองใหม่", 503);
  }
  if (!response.ok)
    throw new AppError(
      response.status === 404 ||
        response.status === 401 ||
        response.status === 403
        ? "คลิปนี้ไม่เปิดเผยหรือ YouTube ไม่อนุญาตให้ฝังบนเว็บ"
        : "YouTube ยังไม่พร้อม กรุณาลองใหม่",
      response.status === 429 || response.status >= 500 ? 503 : 400,
    );
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new AppError("ข้อมูลเพลงจาก YouTube ไม่สมบูรณ์", 503);
  }
  const parsed = embedSchema.safeParse(body);
  if (!parsed.success) throw new AppError("ข้อมูลเพลงจาก YouTube ไม่สมบูรณ์", 503);
  const title =
    parsed.data.title?.trim() || titleFromEmbed(parsed.data.html, id);
  if (!title || title.length > 1000)
    throw new AppError("ข้อมูลเพลงจาก YouTube ไม่สมบูรณ์", 503);
  const video: Video = {
    id,
    title,
    channel: parsed.data.author_name?.trim() || "ไม่ระบุชื่อช่อง",
    seconds: 0,
    live: false,
    durationPending: true,
    thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  };
  await pool.query(
    "INSERT INTO queue_video_cache(room_id,video_id,video,expires_at) SELECT $1,$2,$3::jsonb,now()+interval '6 hours' WHERE EXISTS(SELECT 1 FROM queue_rooms WHERE id=$1 AND expires_at>now()) ON CONFLICT(room_id,video_id) DO UPDATE SET video=EXCLUDED.video, expires_at=EXCLUDED.expires_at",
    [room, id, JSON.stringify(video)],
  );
  return video;
}

function decodeEmbedAttribute(value: string): string {
  const named: Record<string, string> = {
    amp: "&",
    quot: '"',
    apos: "'",
    lt: "<",
    gt: ">",
    nbsp: " ",
  };
  return value.replace(
    /&(?:#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|quot|apos|lt|gt|nbsp);/gi,
    (entity) => {
      const name = entity.slice(1, -1).toLowerCase();
      if (!name.startsWith("#")) return named[name];
      const code = name.startsWith("#x")
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : "\ufffd";
    },
  );
}

// Read metadata from YouTube's iframe declaration; its HTML is never rendered or executed.
function titleFromEmbed(html: string | undefined, id: string): string | null {
  if (!html) return null;
  const decoded = html.replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  const tag = /^\s*<iframe\b((?:[^"'<>]|"[^"]*"|'[^']*')*)>/i.exec(decoded);
  if (!tag) return null;
  const src = /(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag[1]);
  const title = /(?:^|\s)title\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag[1]);
  if (!src || !title) return null;
  let url: URL;
  try {
    url = new URL(decodeEmbedAttribute(src[1] ?? src[2]));
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    ![
      "www.youtube.com",
      "youtube.com",
      "www.youtube-nocookie.com",
      "youtube-nocookie.com",
    ].includes(url.hostname) ||
    url.pathname !== `/embed/${id}` ||
    url.username ||
    url.password ||
    url.port
  )
    return null;
  return decodeEmbedAttribute(title[1] ?? title[2]).trim() || null;
}
