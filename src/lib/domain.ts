import { z } from "zod";

export const rulesSchema = z.object({
  name: z.string().trim().min(1).max(80),
  maxMinutes: z.number().int().min(0).max(60),
  repeatMinutes: z.number().int().min(1).max(1440),
  submitSeconds: z.number().int().min(10).max(3600),
  maxPending: z.number().int().min(1).max(20),
  approval: z.boolean(),
  words: z.array(z.string().trim().min(1).max(80)).max(100),
});
export type Rules = z.infer<typeof rulesSchema>;
export const defaultRules: Rules = {
  name: "ห้องเพลงของเรา",
  maxMinutes: 10,
  repeatMinutes: 20,
  submitSeconds: 30,
  maxPending: 5,
  approval: false,
  words: ["18+", "porn", "sex tape", "คลิปโป๊", "หนังโป๊"],
};
export type Video = {
  id: string;
  title: string;
  channel: string;
  seconds: number;
  live: boolean;
  thumbnail: string;
  durationPending?: boolean;
};
export type Entry = {
  id: string;
  video: Video;
  requester: string;
  status: "pending" | "queued" | "playing" | "played" | "removed" | "failed";
  addedAt: number;
  startedAt?: number;
  reason?: string;
};
export type RoomState = {
  rules: Rules;
  entries: Entry[];
  bans: Record<string, { title: string; remaining: number }>;
  fallback: Video[];
  fallbackIndex: number;
  current: { key: string; video: Video; entryId?: string } | null;
  position: number;
  paused: boolean;
  controlVersion: number;
  seekVersion: number;
  version: number;
  lease: { device: string; until: number } | null;
  receipts: Record<string, { requester: string; entryId: string }>;
  lastRequests: Record<string, number>;
};
export type PublicRoom = Omit<
  RoomState,
  "receipts" | "lastRequests" | "lease" | "entries"
> & {
  id: string;
  expiresAt: string;
  host: boolean;
  playerDevice: string | null;
  joinUrl: string;
  entries: Omit<Entry, "requester">[];
};
export const initialState = (): RoomState => ({
  rules: { ...defaultRules, words: [...defaultRules.words] },
  entries: [],
  bans: {},
  fallback: [],
  fallbackIndex: 0,
  current: null,
  position: 0,
  paused: false,
  controlVersion: 0,
  seekVersion: 0,
  version: 0,
  lease: null,
  receipts: {},
  lastRequests: {},
});
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function videoId(input: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new AppError("กรุณาวางลิงก์ YouTube ที่ถูกต้อง");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw new AppError("รองรับลิงก์ HTTPS ของ YouTube เท่านั้น");
  const host = url.hostname.toLowerCase();
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1];
  if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
    ].includes(host)
  ) {
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(shorts|live|embed)\//.test(url.pathname)
          ? url.pathname.split("/")[2]
          : null;
  }
  if (!id || !/^[\w-]{11}$/.test(id))
    throw new AppError("รองรับลิงก์วิดีโอ YouTube ทีละเพลงเท่านั้น");
  return id;
}
export function durationSeconds(iso: string): number {
  const m =
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso);
  if (!m) throw new AppError("ตรวจสอบความยาวเพลงไม่ได้");
  return (
    Number(m[1] || 0) * 86400 +
    Number(m[2] || 0) * 3600 +
    Number(m[3] || 0) * 60 +
    Number(m[4] || 0)
  );
}
export function assertVideo(video: Video, rules: Rules, fallback = false) {
  if (
    !fallback &&
    (video.live || (video.seconds <= 0 && !video.durationPending))
  )
    throw new AppError("ผู้ขอเพลงเพิ่มไลฟ์หรือคลิปที่ไม่ทราบความยาวไม่ได้");
  if (
    !fallback &&
    rules.maxMinutes > 0 &&
    video.seconds > rules.maxMinutes * 60
  )
    throw new AppError(`ห้องนี้รับเพลงยาวไม่เกิน ${rules.maxMinutes} นาที`);
  const text = `${video.title} ${video.channel}`
    .normalize("NFKC")
    .toLocaleLowerCase();
  if (
    rules.words.some((word) =>
      text.includes(word.normalize("NFKC").toLocaleLowerCase()),
    )
  )
    throw new AppError("เพลงนี้ตรงกับคำต้องห้ามของห้อง");
}
export function enqueue(
  s: RoomState,
  video: Video,
  requester: string,
  id: string,
  now: number,
) {
  const receipt = s.receipts[id];
  if (receipt) {
    if (receipt.requester !== requester)
      throw new AppError("รหัสคำขอซ้ำไม่ถูกต้อง", 409);
    return receipt.entryId;
  }
  assertVideo(video, s.rules);
  if (
    s.entries.some(
      (e) =>
        e.video.id === video.id &&
        ["pending", "queued", "playing"].includes(e.status),
    )
  )
    throw new AppError("เพลงนี้กำลังเล่นหรืออยู่ในคิวแล้ว", 409);
  if (
    s.entries.some(
      (e) =>
        e.video.id === video.id &&
        e.startedAt !== undefined &&
        now - e.startedAt < s.rules.repeatMinutes * 60000,
    )
  )
    throw new AppError(`เพลงนี้เพิ่งเล่น รออย่างน้อย ${s.rules.repeatMinutes} นาที`);
  if (
    s.lastRequests[requester] !== undefined &&
    now - s.lastRequests[requester] < s.rules.submitSeconds * 1000
  )
    throw new AppError(`กรุณาเว้นการขอเพลง ${s.rules.submitSeconds} วินาที`, 429);
  if (
    s.entries.filter(
      (e) =>
        e.requester === requester && ["pending", "queued"].includes(e.status),
    ).length >= s.rules.maxPending
  )
    throw new AppError("คุณมีเพลงรอครบจำนวนที่ห้องกำหนดแล้ว");
  const ban = s.bans[video.id];
  const reserved = s.entries.filter(
    (e) => e.video.id === video.id && ["pending", "queued"].includes(e.status),
  ).length;
  if (ban && ban.remaining <= reserved)
    throw new AppError("เพลงนี้อยู่ใน blacklist และสิทธิ์เล่นหมดแล้ว");
  s.entries.push({
    id,
    video,
    requester,
    status: s.rules.approval ? "pending" : "queued",
    addedAt: now,
  });
  s.receipts[id] = { requester, entryId: id };
  s.lastRequests[requester] = now;
  if (!s.current?.entryId) selectNext(s);
  return id;
}
export function selectNext(s: RoomState) {
  let entry: Entry | undefined;
  for (const e of s.entries.filter((e) => e.status === "queued")) {
    try {
      assertVideo(e.video, s.rules);
      if (s.bans[e.video.id]?.remaining === 0)
        throw new AppError("สิทธิ์เล่นเพลง blacklist หมดแล้ว");
      entry = e;
      break;
    } catch (error) {
      e.status = "removed";
      e.reason = error instanceof Error ? error.message : "ไม่ผ่านกฎ";
    }
  }
  if (entry) {
    entry.status = "playing";
    s.current = { key: entry.id, video: entry.video, entryId: entry.id };
  } else if (s.fallback.length) {
    const video = s.fallback[s.fallbackIndex % s.fallback.length];
    s.fallbackIndex++;
    s.current = {
      key: `fallback-${s.controlVersion + 1}-${s.fallbackIndex}`,
      video,
    };
  } else s.current = null;
  s.position = 0;
  s.paused = false;
  s.controlVersion++;
}
export function finish(s: RoomState, key: string, failed = false) {
  if (s.current?.key !== key) return;
  const e = s.entries.find((e) => e.id === s.current?.entryId);
  if (e) {
    e.status = failed ? "failed" : "played";
    if (failed) e.reason = "YouTube เปิดคลิปนี้ไม่ได้";
  }
  if (failed && !e)
    s.fallback = s.fallback.filter((v) => v.id !== s.current?.video.id);
  selectNext(s);
}
export function markStarted(s: RoomState, key: string, now: number) {
  if (s.current?.key !== key) return;
  const e = s.entries.find((e) => e.id === s.current?.entryId);
  if (!e || e.startedAt !== undefined) return;
  const ban = s.bans[e.video.id];
  if (ban) {
    if (ban.remaining <= 0) {
      e.status = "removed";
      e.reason = "สิทธิ์เล่นหมดแล้ว";
      selectNext(s);
      return;
    }
    ban.remaining--;
  }
  e.startedAt = now;
}
// Only the authenticated playback device may report this observation. Guests never supply metadata.
export function observeDuration(
  s: RoomState,
  key: string,
  seconds: number,
  now: number,
) {
  if (s.current?.key !== key || !Number.isFinite(seconds) || seconds <= 0)
    return;
  const video = s.current.video;
  const entry = s.entries.find((e) => e.id === s.current?.entryId);
  // Fallback streams keep their unknown/live timeline; elapsed broadcast time is not a VOD duration.
  if (!entry) return;
  const verified: Video = { ...video, seconds, durationPending: false };
  try {
    assertVideo(verified, s.rules);
  } catch (error) {
    if (entry) {
      entry.status = "removed";
      entry.reason = error instanceof Error ? error.message : "ไม่ผ่านกฎความยาว";
    }
    selectNext(s);
    return;
  }
  if (!video.durationPending) return;
  s.current.video = verified;
  if (entry) {
    entry.video = verified;
    markStarted(s, key, now);
  }
}
export function blacklist(s: RoomState, video: Video, remaining: number) {
  s.bans[video.id] = { title: video.title, remaining };
  let available = remaining;
  for (const e of s.entries.filter(
    (e) =>
      e.video.id === video.id &&
      ["pending", "queued", "playing"].includes(e.status),
  )) {
    // A song already started is not charged retroactively; zero stops it immediately.
    if (e.status === "playing" && e.startedAt !== undefined && remaining > 0)
      continue;
    if (available > 0) available--;
    else {
      e.status = "removed";
      e.reason = "ถูก blacklist โดยโฮสต์";
    }
  }
  if (
    s.current?.video.id === video.id &&
    (!s.current.entryId ||
      s.entries.find((e) => e.id === s.current?.entryId)?.status === "removed")
  )
    selectNext(s);
  s.fallback = s.fallback.filter((v) => v.id !== video.id);
}
export function publicRoom(
  id: string,
  s: RoomState,
  host: boolean,
  expiresAt: string,
  publicBase?: string,
): PublicRoom {
  const { receipts: _r, lastRequests: _l, lease, entries, ...rest } = s;
  void _r;
  void _l;
  return {
    ...rest,
    id,
    host,
    expiresAt,
    joinUrl: publicBase
      ? new URL(`/${id}/join`, publicBase).toString()
      : `/${id}/join`,
    playerDevice: lease && lease.until > Date.now() ? lease.device : null,
    entries: entries
      .filter(
        (e) =>
          ["pending", "queued", "playing"].includes(e.status) ||
          entries.slice(-100).includes(e),
      )
      .map(({ requester: _q, ...entry }) => {
        void _q;
        return entry;
      }),
  };
}
export const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
