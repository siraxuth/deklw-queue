import { cookies } from "next/headers";
import { AppError, publicRoom } from "@/lib/domain";
import { apiError, hash, matches, unsigned } from "@/lib/server/auth";
import { readRoom, type RoomRow } from "@/lib/server/db";
import { connections, watchRoom } from "@/lib/server/stream";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  context: { params: Promise<{ room: string }> },
) {
  try {
    const { room } = await context.params;
    const initial = await readRoom(room);
    const jar = await cookies();
    const hostToken = jar.get(`queue_host_${room}`)?.value;
    const identity = hostToken
      ? hash(hostToken)
      : unsigned(jar.get("queue_guest")?.value) ||
        request.headers.get("x-real-ip") ||
        "anonymous";
    if (
      (connections.get(identity) || 0) >= 5 ||
      [...connections.values()].reduce((a, b) => a + b, 0) >= 1500
    )
      throw new AppError("เปิดหน้าห้องพร้อมกันมากเกินไป", 429);
    connections.set(identity, (connections.get(identity) || 0) + 1);
    let close: () => void = () => {};
    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        let unsubscribe: (() => void) | undefined;
        const timer = setInterval(() => {
          if (!closed)
            controller.enqueue(new TextEncoder().encode(": keep-alive\n\n"));
        }, 20000);
        close = () => {
          if (closed) return;
          closed = true;
          clearInterval(timer);
          unsubscribe?.();
          connections.set(
            identity,
            Math.max(0, (connections.get(identity) || 1) - 1),
          );
          if (!connections.get(identity)) connections.delete(identity);
          request.signal.removeEventListener("abort", close);
          try {
            controller.close();
          } catch {
            /* Stream was already cancelled by the browser. */
          }
        };
        const send = (row: RoomRow | null) => {
          if (closed) return;
          if (!row) {
            controller.enqueue(
              new TextEncoder().encode("event: unavailable\ndata: {}\n\n"),
            );
            close();
            return;
          }
          const snapshot = publicRoom(
            room,
            row.state,
            Boolean(hostToken && matches(hash(hostToken), row.host_hash)),
            row.expires_at.toISOString(),
            process.env.APP_URL,
          );
          controller.enqueue(
            new TextEncoder().encode(
              `id: ${row.state.version}\ndata: ${JSON.stringify(snapshot)}\n\n`,
            ),
          );
        };
        request.signal.addEventListener("abort", close, { once: true });
        try {
          unsubscribe = await watchRoom(room, send);
          if (closed) unsubscribe();
          else send(initial);
          if (request.signal.aborted) close();
        } catch {
          close();
        }
      },
      cancel() {
        close();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
