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
import {
  makeRecovery,
  normalizeRecovery,
  recoveryDigest,
} from "@/lib/server/recovery";
import { mutateRoom, pool, readRoom, rateLimit } from "@/lib/server/db";
export const runtime = "nodejs";
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create") }),
  z.object({
    action: z.literal("recover"),
    room: z
      .string()
      .regex(/^[a-f0-9]{12}$/)
      .optional(),
    code: z.string().min(1).max(100),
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
      await rateLimit("room-recover-global", 200, 900);
      const input = normalizeRecovery(data.code);
      const digest =
        input.kind === "numeric"
          ? recoveryDigest(input.code)
          : hash(input.code);
      let room = data.room;
      if (!room) {
        const result = await pool.query<{ id: string }>(
          input.kind === "numeric"
            ? "SELECT id FROM queue_rooms WHERE (recovery_code_hash=$1 OR recovery_previous_code_hash=$1) AND expires_at>now() LIMIT 2"
            : "SELECT id FROM queue_rooms WHERE recovery_hash=$1 AND expires_at>now() LIMIT 2",
          [digest],
        );
        if (result.rows.length !== 1)
          throw new AppError("รหัสกู้ห้องไม่ถูกต้องหรือห้องหมดอายุแล้ว", 403);
        room = result.rows[0].id;
      }
      const newHost = token();
      await mutateRoom(
        room,
        async (row, client) => {
          const expected =
            input.kind === "numeric"
              ? [row.recovery_code_hash, row.recovery_previous_code_hash]
              : [row.recovery_hash];
          if (!expected.some((value) => value && matches(digest, value)))
            throw new AppError("รหัสกู้ห้องไม่ถูกต้องหรือห้องหมดอายุแล้ว", 403);
          row.state.lease = null;
          row.state.controlVersion++;
          await client.query(
            "UPDATE queue_rooms SET host_hash=$2 WHERE id=$1",
            [room, hash(newHost)],
          );
        },
        true,
      );
      await setCookie(`queue_host_${room}`, newHost, 365);
      await setCookie("queue_last_room", signed(room), 365);
      return Response.json(
        { room },
        { headers: { "Cache-Control": "no-store" } },
      );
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
    for (let attempt = 0; attempt < 6; attempt++) {
      const recovery = makeRecovery();
      const inserted = await pool.query(
        "INSERT INTO queue_rooms(id,state,host_hash,recovery_hash,recovery_code_hash,recovery_ciphertext) VALUES($1,$2::jsonb,$3,$4,$4,$5) ON CONFLICT(recovery_code_hash) DO NOTHING RETURNING id",
        [
          id,
          JSON.stringify(initialState()),
          hash(hostToken),
          recovery.digest,
          recovery.ciphertext,
        ],
      );
      if (!inserted.rowCount) continue;
      await setCookie(`queue_host_${id}`, hostToken, 365);
      await setCookie("queue_last_room", signed(id), 365);
      return Response.json(
        { room: id, recovery: recovery.code },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    throw new AppError("สร้างรหัสกู้ห้องไม่ได้ กรุณาลองใหม่", 503);
  } catch (error) {
    return apiError(error);
  }
}
