import { z } from "zod";
import { publicRoom, AppError, assertVideo } from "@/lib/domain";
import { actionSchema, act } from "@/lib/server/actions";
import {
  apiError,
  guest,
  host,
  ipLimit,
  jsonBody,
  originGuard,
  requireHost,
} from "@/lib/server/auth";
import { readRoom, rateLimit } from "@/lib/server/db";
type Context = { params: Promise<{ room: string }> };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: Context) {
  try {
    const { room } = await context.params;
    z.string()
      .regex(/^[a-f0-9]{12}$/)
      .parse(room);
    const row = await readRoom(room);
    await guest();
    return Response.json(
      publicRoom(
        room,
        row.state,
        await host(room, row.host_hash),
        row.expires_at.toISOString(),
        process.env.APP_URL,
      ),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    originGuard(request);
    const { room } = await context.params;
    z.string()
      .regex(/^[a-f0-9]{12}$/)
      .parse(room);
    const input = actionSchema.parse(await jsonBody(request));
    const row = await readRoom(room);
    if (!["preview", "enqueue"].includes(input.action))
      requireHost(await host(room, row.host_hash));
    const requester = await guest();
    if (["preview", "enqueue"].includes(input.action)) {
      await ipLimit(request, "songs", 2400);
      await rateLimit(`song:${requester}`, 20, 60);
    }
    if (
      input.action === "enqueue" &&
      row.state.receipts[input.requestId]?.requester === requester
    )
      return Response.json({
        entryId: row.state.receipts[input.requestId].entryId,
      });
    const value = await act(room, input, requester);
    if (input.action === "preview" && "video" in value) {
      assertVideo(value.video!, row.state.rules);
      if (row.state.bans[value.video!.id]?.remaining === 0)
        throw new AppError("เพลงนี้ถูก blacklist");
    }
    return Response.json(value);
  } catch (error) {
    return apiError(error);
  }
}
