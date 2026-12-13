import { z } from "zod";
import {
  apiError,
  host,
  ipLimit,
  originGuard,
  requireHost,
} from "@/lib/server/auth";
import { mutateRoom, readRoom } from "@/lib/server/db";
import { ensureRecovery } from "@/lib/server/recovery";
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
    const initial = await readRoom(room);
    requireHost(await host(room, initial.host_hash));
    await ipLimit(request, "recovery-view", 60);
    const code = await mutateRoom(
      room,
      async (row, client) => {
        requireHost(await host(room, row.host_hash));
        return ensureRecovery(row, client);
      },
      true,
    );
    return Response.json(
      { code },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
