import { createHash } from "node:crypto";
import { z } from "zod";
import { musicGenres } from "../discovery";
import { AppError, type Video } from "../domain";
import { pool } from "./db";
import { itemSchema, videoFromItem, youtubeRequest } from "./youtube";
export const discoveryInput = z
  .object({
    mode: z.enum(["search", "popular"]),
    q: z.string().trim().min(2).max(120).optional(),
    genre: z.enum(musicGenres.map((g) => g.value)).default("all"),
  })
  .superRefine((input, context) => {
    if (input.mode === "search" && !input.q && input.genre === "all")
      context.addIssue({ code: "custom", message: "กรอกชื่อเพลงหรือเลือกแนวเพลง" });
  });
type Result = {
  videos: Video[];
  updatedAt: string;
  region: string;
  source: "popular" | "search";
};
const pending = new Map<string, Promise<Result>>();
export async function discover(
  input: z.infer<typeof discoveryInput>,
): Promise<Result> {
  const region = process.env.YOUTUBE_REGION || "TH";
  const source = input.mode;
  const query =
    source === "popular"
      ? ""
      : [
          input.q?.normalize("NFKC").toLocaleLowerCase(),
          musicGenres.find((g) => g.value === input.genre)?.query,
        ]
          .filter(Boolean)
          .join(" ");
  const cacheKey = createHash("sha256")
    .update(
      JSON.stringify([process.env.YOUTUBE_API_KEY, region, source, query]),
    )
    .digest("hex");
  const existing = pending.get(cacheKey);
  if (existing) return existing;
  const task = (async () => {
    const cached = await pool.query<{ result: Result }>(
      "SELECT result FROM queue_discovery_cache WHERE key=$1 AND expires_at>now()",
      [cacheKey],
    );
    if (cached.rows[0]) return cached.rows[0].result;
    const params: Record<string, string> = {
      part: "snippet,contentDetails,status",
      maxResults: "24",
      regionCode: region,
      videoCategoryId: "10",
      chart: "mostPopular",
    };
    if (source === "search") {
      const response = await youtubeRequest("search", {
        part: "snippet",
        type: "video",
        q: query,
        maxResults: "24",
        regionCode: region,
        relevanceLanguage: "th",
        videoCategoryId: "10",
        videoEmbeddable: "true",
        videoSyndicated: "true",
        safeSearch: "strict",
      });
      const search = z
        .object({
          items: z.array(
            z.object({
              id: z.object({
                videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
              }),
            }),
          ),
        })
        .safeParse(await response.json());
      if (!search.success)
        throw new AppError("ข้อมูลค้นหาจาก YouTube ไม่สมบูรณ์", 503);
      const ids = [...new Set(search.data.items.map((i) => i.id.videoId))];
      if (ids.length === 0) {
        const result: Result = {
          videos: [],
          updatedAt: new Date().toISOString(),
          region,
          source,
        };
        await pool.query(
          "INSERT INTO queue_discovery_cache(key,result,expires_at) VALUES($1,$2::jsonb,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET result=EXCLUDED.result,expires_at=EXCLUDED.expires_at",
          [cacheKey, JSON.stringify(result)],
        );
        return result;
      }
      delete params.chart;
      delete params.videoCategoryId;
      delete params.regionCode;
      params.id = ids.join(",");
    }
    const response = await youtubeRequest("videos", params);
    const parsed = z
      .object({ items: z.array(itemSchema) })
      .safeParse(await response.json());
    if (!parsed.success) throw new AppError("ข้อมูลเพลงจาก YouTube ไม่สมบูรณ์", 503);
    const videos: Video[] = [];
    for (const item of parsed.data.items) {
      try {
        videos.push(videoFromItem(item));
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
      }
    }
    const result: Result = {
      videos,
      updatedAt: new Date().toISOString(),
      region,
      source,
    };
    await pool.query(
      "INSERT INTO queue_discovery_cache(key,result,expires_at) VALUES($1,$2::jsonb,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET result=EXCLUDED.result,expires_at=EXCLUDED.expires_at",
      [cacheKey, JSON.stringify(result)],
    );
    return result;
  })();
  pending.set(cacheKey, task);
  try {
    return await task;
  } finally {
    pending.delete(cacheKey);
  }
}
