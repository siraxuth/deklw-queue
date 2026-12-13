import { cookies } from "next/headers";
import { z } from "zod";
import { AppError, initialState } from "@/lib/domain";
import {
  apiError,
  hash,
  host,
  ipLimit,
  jsonBody,
  matches,
  originGuard,
  setCookie,
  signed,
  token,
  unsigned,
} from "@/lib/server/auth";
import { mutateRoom, pool, readRoom, rateLimit } from "@/lib/server/db";
export const runtime = "nodejs";
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create") }),
  z.object({
    action: z.literal("recover"),
    room: z.string().regex(/^[a-f0-9]{12}$/),
    code: z.string().min(20).max(100),
  }),
]);
export async function GET() {
  try {
    const id = unsigned((await cookies()).get("queue_last_room")?.value);
    if (!id) return Response.json({ room: null });
    const row = await readRoom(id);
    return Response.json(
      { room: (await host(id, row.host_hash)) ? id : null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ room: null });
  }
}
export async function POST(request: Request) {
  try {
    originGuard(request);
    const data = schema.parse(await jsonBody(request));
    await ipLimit(
      request,
      data.action,
      data.action === "recover" ? 10 : 50,
      900,
    );
    if (data.action === "recover") {
      const newHost = token();
      await mutateRoom(
        data.room,
        async (row, client) => {
          if (!matches(hash(data.code), row.recovery_hash))
            throw new AppError("รหัสกู้ห้องไม่ถูกต้อง", 403);
          row.state.lease = null;
          row.state.controlVersion++;
          await client.query(
            "UPDATE queue_rooms SET host_hash=$2 WHERE id=$1",
            [data.room, hash(newHost)],
          );
        },
        true,
      );
      await setCookie(`queue_host_${data.room}`, newHost, 365);
      await setCookie("queue_last_room", signed(data.room), 365);
      return Response.json({ room: data.room });
    }
    const previous = unsigned((await cookies()).get("queue_last_room")?.value);
    if (previous) {
      try {
        const row = await readRoom(previous);
        if (await host(previous, row.host_hash))
          return Response.json({ room: previous });
      } catch (error) {
        if (!(error instanceof AppError) || error.status !== 404) throw error;
      }
    }
    await rateLimit("room-create", 100, 86400);
    const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const hostToken = token();
    const recovery = token();
    await pool.query(
      "INSERT INTO queue_rooms(id,state,host_hash,recovery_hash) VALUES($1,$2::jsonb,$3,$4)",
      [id, JSON.stringify(initialState()), hash(hostToken), hash(recovery)],
    );
    await setCookie(`queue_host_${id}`, hostToken, 365);
    await setCookie("queue_last_room", signed(id), 365);
    return Response.json({ room: id, recovery });
  } catch (error) {
    return apiError(error);
  }
}
