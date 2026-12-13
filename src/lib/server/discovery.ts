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
  notice?: string;
};
const searchSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/) }),
    }),
  ),
});
const pending = new Map<string, Promise<Result>>();
export async function discover(
  input: z.infer<typeof discoveryInput>,
  maxMinutes = 0,
): Promise<Result> {
  const region = process.env.YOUTUBE_REGION || "TH";
  const source = input.mode;
  const genre = musicGenres.find((g) => g.value === input.genre)!;
  const query =
    source === "popular"
      ? ""
      : input.q
        ? [input.q.normalize("NFKC").toLocaleLowerCase(), genre.query]
            .filter(Boolean)
            .join(" ")
        : input.genre === "thai"
          ? "เพลงไทย official MV -รวมเพลง -longplay -playlist"
          : genre.query;
  // YouTube has coarse duration bands. Search all relevant bands, then apply the exact room limit.
  const bands =
    source === "popular"
      ? []
      : maxMinutes === 0
        ? ["any"]
        : maxMinutes < 4
          ? ["short"]
          : maxMinutes <= 20
            ? ["short", "medium"]
            : ["short", "medium", "long"];
  const cacheKey = createHash("sha256")
    .update(
      JSON.stringify([
        "duration-bands-v1",
        process.env.YOUTUBE_API_KEY,
        region,
        source,
        query,
        bands,
      ]),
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
    let ids: string[] | null = null;
    let notice: string | undefined;
    if (source === "search") {
      const pages = await Promise.allSettled(
        bands.map(async (videoDuration) => {
          const response = await youtubeRequest("search", {
            part: "snippet",
            type: "video",
            q: query,
            maxResults: String(
              bands.length === 1 ? 24 : bands.length === 2 ? 20 : 12,
            ),
            regionCode: region,
            relevanceLanguage: "th",
            videoCategoryId: "10",
            videoEmbeddable: "true",
            videoSyndicated: "true",
            safeSearch: "strict",
            videoDuration,
          });
          const parsed = searchSchema.safeParse(await response.json());
          if (!parsed.success)
            throw new AppError("ข้อมูลค้นหาจาก YouTube ไม่สมบูรณ์", 503);
          return parsed.data.items.map((item) => item.id.videoId);
        }),
      );
      const successes = pages.filter((page) => page.status === "fulfilled");
      if (!successes.length) throw (pages[0] as PromiseRejectedResult).reason;
      if (successes.length < pages.length)
        notice = "โหลดผลค้นหาได้บางส่วน บางช่วงเวลาอาจติดโควตาหรือ YouTube ยังไม่พร้อม";
      ids = [...new Set(successes.flatMap((page) => page.value))];
    }
    const videos: Video[] = [];
    if (ids === null || ids.length) {
      const params: Record<string, string> = {
        part: "snippet,contentDetails,status",
      };
      if (ids) params.id = ids.join(",");
      else
        Object.assign(params, {
          chart: "mostPopular",
          regionCode: region,
          videoCategoryId: "10",
          maxResults: "24",
        });
      const response = await youtubeRequest("videos", params);
      const parsed = z
        .object({ items: z.array(itemSchema) })
        .safeParse(await response.json());
      if (!parsed.success)
        throw new AppError("ข้อมูลเพลงจาก YouTube ไม่สมบูรณ์", 503);
      for (const item of parsed.data.items) {
        if (ids && !ids.includes(item.id)) continue;
        try {
          videos.push(videoFromItem(item));
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
        }
      }
      if (ids) videos.sort((a, b) => ids!.indexOf(a.id) - ids!.indexOf(b.id));
    }
    const result: Result = {
      videos,
      updatedAt: new Date().toISOString(),
      region,
      source,
      ...(notice ? { notice } : {}),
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
