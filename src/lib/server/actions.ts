import { z } from "zod";
import {
  AppError,
  assertVideo,
  blacklist,
  enqueue,
  finish,
  markStarted,
  observeDuration,
  rulesSchema,
  selectNext,
  videoId,
  type RoomState,
} from "../domain";
import { host, requireHost } from "./auth";
import { mutateRoom } from "./db";
import { youtube } from "./youtube";

const key = z.string().min(1).max(100);
export const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), url: z.string().max(2048) }),
  z.object({
    action: z.literal("enqueue"),
    url: z.string().max(2048),
    requestId: z.uuid(),
  }),
  z.object({ action: z.literal("rules"), rules: rulesSchema }),
  z.object({
    action: z.literal("blacklist"),
    videoId: z.string().regex(/^[\w-]{11}$/),
    remaining: z.number().int().min(0).max(100),
  }),
  z.object({
    action: z.literal("unban"),
    videoId: z.string().regex(/^[\w-]{11}$/),
  }),
  z.object({ action: z.literal("remove"), entryId: z.uuid() }),
  z.object({ action: z.literal("approve"), entryId: z.uuid() }),
  z.object({
    action: z.literal("fallback"),
    urls: z.array(z.string().max(2048)).max(20),
  }),
  z.object({ action: z.literal("touch") }),
  z.object({
    action: z.literal("claim"),
    device: key,
    takeover: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("release"),
    device: key,
    currentKey: key.optional(),
    position: z.number().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  }),
  z.object({
    action: z.literal("heartbeat"),
    device: key,
    currentKey: key.optional(),
    position: z.number().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  }),
  z.object({
    action: z.literal("started"),
    device: key,
    currentKey: key,
    duration: z.number().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  }),
  z.object({
    action: z.literal("duration"),
    device: key,
    currentKey: key,
    duration: z.number().positive().max(Number.MAX_SAFE_INTEGER),
  }),
  z.object({ action: z.literal("ended"), device: key, currentKey: key }),
  z.object({
    action: z.literal("failed"),
    device: key,
    currentKey: key,
    reason: z.enum(["duration-unknown"]).optional(),
  }),
  z.object({
    action: z.literal("pause"),
    currentKey: key.optional(),
    paused: z.boolean(),
    position: z.number().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  }),
  z.object({
    action: z.literal("seek"),
    position: z.number().min(0).max(Number.MAX_SAFE_INTEGER),
  }),
  z.object({ action: z.literal("skip"), currentKey: key }),
]);
function player(s: RoomState, device: string) {
  if (!s.lease || s.lease.device !== device || s.lease.until <= Date.now())
    throw new AppError("เครื่องนี้ไม่ได้เป็นเครื่องเล่นหลัก", 409);
}
export async function act(
  room: string,
  input: z.infer<typeof actionSchema>,
  requester: string,
) {
  if (input.action === "preview")
    return { video: await youtube(videoId(input.url), room) };
  // Metadata requests happen outside the room transaction. Rules and permissions are checked again inside.
  const video =
    input.action === "enqueue" ? await youtube(videoId(input.url), room) : null;
  const fallback =
    input.action === "fallback"
      ? await Promise.all(input.urls.map((url) => youtube(videoId(url), room)))
      : null;
  return mutateRoom(
    room,
    async (row) => {
      const s = row.state;
      const isHost = await host(room, row.host_hash);
      if (input.action !== "enqueue") requireHost(isHost);
      const now = Date.now();
      switch (input.action) {
        case "enqueue":
          return {
            entryId: enqueue(s, video!, requester, input.requestId, now),
          };
        case "rules": {
          s.rules = input.rules;
          for (const e of s.entries.filter((e) =>
            ["queued", "pending", "playing"].includes(e.status),
          )) {
            try {
              assertVideo(e.video, s.rules);
            } catch (error) {
              e.status = "removed";
              e.reason = (error as Error).message;
            }
          }
          if (
            s.current?.entryId &&
            s.entries.find((e) => e.id === s.current?.entryId)?.status ===
              "removed"
          )
            selectNext(s);
          break;
        }
        case "blacklist": {
          const v =
            s.entries.find((e) => e.video.id === input.videoId)?.video ||
            s.fallback.find((v) => v.id === input.videoId);
          if (!v) throw new AppError("ไม่พบเพลงนี้ในห้อง");
          blacklist(s, v, input.remaining);
          break;
        }
        case "unban":
          delete s.bans[input.videoId];
          break;
        case "remove": {
          const e = s.entries.find((e) => e.id === input.entryId);
          if (!e || !["pending", "queued", "playing"].includes(e.status))
            throw new AppError("รายการนี้ไม่ได้อยู่ในคิวแล้ว", 409);
          e.status = "removed";
          e.reason = "นำออกโดยโฮสต์";
          if (s.current?.entryId === e.id) selectNext(s);
          break;
        }
        case "approve": {
          const e = s.entries.find((e) => e.id === input.entryId);
          if (!e || e.status !== "pending")
            throw new AppError("รายการนี้ไม่ได้รออนุมัติแล้ว", 409);
          assertVideo(e.video, s.rules);
          if (s.bans[e.video.id]?.remaining === 0)
            throw new AppError("เพลงนี้ถูก blacklist");
          e.status = "queued";
          if (!s.current?.entryId) selectNext(s);
          break;
        }
        case "fallback": {
          for (const v of fallback!) {
            assertVideo(v, s.rules, true);
            if (s.bans[v.id])
              throw new AppError("เพลงสำรองต้องไม่อยู่ใน blacklist");
          }
          s.fallback = fallback!;
          s.fallbackIndex = 0;
          if (!s.current?.entryId) selectNext(s);
          break;
        }
        case "touch":
          break;
        case "claim":
          if (
            s.lease &&
            s.lease.until > now &&
            s.lease.device !== input.device &&
            !input.takeover
          )
            throw new AppError("มีเครื่องเล่นหลักอยู่แล้ว กดยืนยันเพื่อย้ายมาเครื่องนี้", 409);
          s.lease = { device: input.device, until: now + 45000 };
          s.controlVersion++;
          break;
        case "release":
          if (s.lease?.device !== input.device)
            throw new AppError("เครื่องนี้ไม่ได้เป็นเครื่องเล่นหลัก", 409);
          if (
            input.currentKey === s.current?.key &&
            input.position !== undefined &&
            s.current &&
            !s.current.video.live
          )
            s.position = Math.min(input.position, s.current.video.seconds);
          s.lease = null;
          s.controlVersion++;
          break;
        case "heartbeat":
          player(s, input.device);
          s.lease!.until = now + 45000;
          if (
            input.currentKey === s.current?.key &&
            input.position !== undefined &&
            s.current &&
            !s.current.video.live
          )
            s.position = Math.min(input.position, s.current.video.seconds);
          break;
        case "started":
          player(s, input.device);
          if (input.duration !== undefined)
            observeDuration(s, input.currentKey, input.duration, now);
          if (!s.current?.video.durationPending)
            markStarted(s, input.currentKey, now);
          break;
        case "duration":
          player(s, input.device);
          observeDuration(s, input.currentKey, input.duration, now);
          break;
        case "ended":
        case "failed":
          player(s, input.device);
          finish(s, input.currentKey, input.action === "failed");
          if (
            input.action === "failed" &&
            input.reason === "duration-unknown"
          ) {
            const entry = s.entries.find((e) => e.id === input.currentKey);
            if (entry && entry.status === "failed")
              entry.reason = "ตรวจสอบความยาวไม่ได้ จึงข้ามตามกฎห้อง";
          }
          break;
        case "skip":
          finish(s, input.currentKey);
          break;
        case "pause":
          if (input.currentKey && input.currentKey !== s.current?.key) break;
          s.paused = input.paused;
          if (
            input.position !== undefined &&
            s.current &&
            !s.current.video.live
          )
            s.position = Math.min(input.position, s.current.video.seconds);
          s.controlVersion++;
          break;
        case "seek":
          if (!s.current || s.current.video.live)
            throw new AppError("คลิปนี้ไม่รองรับการกรอเวลา");
          s.position = Math.min(input.position, s.current.video.seconds);
          s.controlVersion++;
          s.seekVersion++;
          break;
      }
      return { ok: true };
    },
    input.action !== "enqueue",
  );
}
