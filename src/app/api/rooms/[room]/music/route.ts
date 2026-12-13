import { z } from "zod";
import { AppError, assertVideo } from "@/lib/domain";
import {
  apiError,
  guest,
  ipLimit,
  jsonBody,
  originGuard,
} from "@/lib/server/auth";
import { rateLimit, readRoom } from "@/lib/server/db";
import { discover, discoveryInput } from "@/lib/server/discovery";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  context: { params: Promise<{ room: string }> },
) {
  try {
    originGuard(request);
    const { room } = await context.params;
    z.string()
      .regex(/^[a-f0-9]{12}$/)
      .parse(room);
    const input = discoveryInput.parse(await jsonBody(request));
    const row = await readRoom(room);
    const requester = await guest();
    await ipLimit(request, "discovery", 600);
    await rateLimit(`discovery:${requester}`, 12, 60);
    if (!process.env.YOUTUBE_API_KEY)
      return Response.json({ configured: false, items: [] });
    const { videos, ...details } = await discover(input);
    const items = videos.map((video) => {
      let blocked: string | undefined;
      try {
        assertVideo(video, row.state.rules);
        if (row.state.bans[video.id]?.remaining === 0)
          throw new AppError("เพลงนี้ถูก blacklist");
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        blocked = error.message;
      }
      return { video, blocked };
    });
    return Response.json(
      { configured: true, items, ...details },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
