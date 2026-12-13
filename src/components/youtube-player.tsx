"use client";
import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  SkipForward,
  Volume2,
  Maximize,
  Radio,
  Loader2,
} from "lucide-react";
import { Button } from "./ui/button";
import { Slider } from "./ui/slider";
import { Alert, AlertTitle, AlertDescription } from "./ui/alert";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "./ui/empty";
import { formatTime, type PublicRoom } from "@/lib/domain";

declare global {
  interface Window {
    YT: typeof YT;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let loading: Promise<void> | null = null;
function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve();
  if (!loading)
    loading = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        loading = null;
        reject(new Error("โหลดตัวเล่น YouTube ไม่สำเร็จ"));
      }, 15000);
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve();
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () => {
        clearTimeout(timeout);
        loading = null;
        reject(new Error("เชื่อมต่อ YouTube ไม่ได้"));
      };
      document.head.appendChild(script);
    });
  return loading;
}
type Props = {
  room: PublicRoom;
  device: string;
  enabled: boolean;
  send: (body: Record<string, unknown>, quiet?: boolean) => Promise<boolean>;
  reportPosition: (position: number) => void;
};
export function YouTubePlayer(props: Props) {
  const { room, enabled, send } = props;
  const mount = useRef<HTMLDivElement>(null);
  const player = useRef<YT.Player | null>(null);
  const latest = useRef(props);
  const loadedKey = useRef<string | null>(null);
  const startedPlayback = useRef<{ key: string; at: number } | null>(null);
  const reportingDuration = useRef(false);
  const appliedSeek = useRef<number>(-1);
  const appliedPause = useRef<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState(0);
  const [volume, setVolume] = useState(70);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => {
    if (!enabled || !mount.current) return;
    let cancelled = false;
    void loadYouTube()
      .then(() => {
        if (cancelled || !mount.current) return;
        const node = document.createElement("div");
        mount.current.replaceChildren(node);
        player.current = new window.YT.Player(node, {
          width: "100%",
          height: "100%",
          playerVars: {
            playsinline: 1,
            origin: window.location.origin,
            controls: 1,
          },
          events: {
            onReady: (event) => {
              event.target.setVolume(70);
              setReady(true);
            },
            onStateChange: (event) => {
              const p = latest.current;
              const currentKey = loadedKey.current;
              if (!currentKey || currentKey !== p.room.current?.key) return;
              const actualVideo = event.target.getVideoData().video_id;
              if (actualVideo !== p.room.current.video.id) return;
              // Switching videos can emit pause/ended for the previous load. Only acknowledge
              // terminal states after this exact queue entry has actually started playing.
              const hasStarted = startedPlayback.current?.key === currentKey;
              if (event.data === 0 && hasStarted)
                void p.send(
                  { action: "ended", device: p.device, currentKey },
                  true,
                );
              if (event.data === 1) {
                setBlocked(false);
                if (startedPlayback.current?.key !== currentKey)
                  startedPlayback.current = { key: currentKey, at: Date.now() };
                void p.send(
                  {
                    action: "started",
                    device: p.device,
                    currentKey,
                    duration: event.target.getDuration() || undefined,
                  },
                  true,
                );
                if (p.room.paused)
                  void p.send(
                    {
                      action: "pause",
                      currentKey,
                      paused: false,
                      position: event.target.getCurrentTime(),
                    },
                    true,
                  );
              }
              if (event.data === 2 && hasStarted && !p.room.paused)
                void p.send(
                  {
                    action: "pause",
                    currentKey,
                    paused: true,
                    position: event.target.getCurrentTime(),
                  },
                  true,
                );
            },
            onError: (event) => {
              const p = latest.current;
              const currentKey = loadedKey.current;
              if (Number(event.data) === 153) {
                setError(
                  "YouTube ไม่ได้รับข้อมูลเว็บไซต์ กรุณาให้ผู้ดูแลตรวจ Referrer-Policy และโดเมน",
                );
                return;
              }
              if (currentKey === p.room.current?.key)
                void p.send(
                  { action: "failed", device: p.device, currentKey },
                  true,
                );
            },
            onAutoplayBlocked: () => setBlocked(true),
          },
        });
      })
      .catch((error) => setError(error.message));
    return () => {
      cancelled = true;
      player.current?.destroy();
      player.current = null;
      loadedKey.current = null;
      appliedSeek.current = -1;
      appliedPause.current = null;
      setReady(false);
    };
  }, [enabled]);
  useEffect(() => {
    if (!ready || !player.current) return;
    if (!room.current) {
      player.current.stopVideo();
      loadedKey.current = null;
      return;
    }
    if (loadedKey.current !== room.current.key) {
      loadedKey.current = room.current.key;
      appliedSeek.current = room.seekVersion;
      appliedPause.current = room.paused;
      startedPlayback.current = null;
      setPosition(room.position);
      setBlocked(false);
      const options =
        room.current.video.live || room.current.video.durationPending
          ? { videoId: room.current.video.id }
          : { videoId: room.current.video.id, startSeconds: room.position };
      if (room.paused) player.current.cueVideoById(options);
      else player.current.loadVideoById(options);
    }
  }, [ready, room]);
  useEffect(() => {
    if (!ready || !player.current || !room.current) return;
    if (appliedPause.current !== room.paused) {
      appliedPause.current = room.paused;
      if (room.paused) player.current.pauseVideo();
      else player.current.playVideo();
    }
  }, [ready, room]);
  useEffect(() => {
    if (
      ready &&
      player.current &&
      room.current &&
      appliedSeek.current !== room.seekVersion
    ) {
      player.current.seekTo(room.position, true);
      appliedSeek.current = room.seekVersion;
    }
  }, [ready, room]);
  useEffect(() => {
    if (!ready) return;
    const interval = setInterval(() => {
      const value = player.current?.getCurrentTime() || 0;
      setPosition(value);
      latest.current.reportPosition(value);
      const p = latest.current;
      if (
        p.room.current?.entryId &&
        startedPlayback.current?.key === p.room.current.key &&
        !reportingDuration.current
      ) {
        const duration = player.current?.getDuration() || 0;
        if (
          Number.isFinite(duration) &&
          duration > 0 &&
          (p.room.current.video.durationPending ||
            (p.room.rules.maxMinutes > 0 &&
              duration > p.room.rules.maxMinutes * 60))
        ) {
          reportingDuration.current = true;
          void p
            .send(
              {
                action: "duration",
                device: p.device,
                currentKey: p.room.current.key,
                duration,
              },
              true,
            )
            .finally(() => {
              reportingDuration.current = false;
            });
        } else if (
          p.room.current.video.durationPending &&
          Date.now() - startedPlayback.current.at > 15000
        ) {
          reportingDuration.current = true;
          void p
            .send(
              {
                action: "failed",
                device: p.device,
                currentKey: p.room.current.key,
                reason: "duration-unknown",
              },
              true,
            )
            .finally(() => {
              reportingDuration.current = false;
            });
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [ready]);
  const current = room.current;
  return (
    <div className="youtube-player flex flex-col gap-5">
      <div className="youtube-media overflow-hidden rounded-2xl border border-border bg-secondary">
        {enabled ? (
          <div
            ref={mount}
            className="youtube-mount aspect-video min-h-[210px] w-full [&_iframe]:min-h-[210px]"
          />
        ) : (
          <Empty className="aspect-video min-h-[240px]">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Radio />
              </EmptyMedia>
              <EmptyTitle>
                {current ? "เพลงของห้องกำลังรอคุณ" : "เริ่มต้นด้วยเพลงที่ชอบ"}
              </EmptyTitle>
              <EmptyDescription>
                {current
                  ? "เครื่องโฮสต์จะเชื่อมต่อเครื่องเล่นให้อัตโนมัติ เสียงและ MV เล่นที่เครื่องเดียว"
                  : "สแกน QR หรือวางลิงก์ YouTube เพื่อเติมเพลงแรกเข้าคิว"}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>เปิดตัวเล่นไม่ได้</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {blocked && (
        <Alert>
          <AlertTitle>แตะเพื่อเริ่มเสียง</AlertTitle>
          <AlertDescription>
            เบราว์เซอร์ต้องการให้คุณกดเริ่มเล่น
            <Button
              variant="outline"
              onClick={() => player.current?.playVideo()}
            >
              <Play data-icon="inline-start" />
              เริ่มเล่น
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="youtube-description flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-primary">
            {current?.entryId
              ? "กำลังเล่นจากคิว"
              : current
                ? "เพลงสำรอง · รอเพลงจากทุกคน"
                : "พร้อมรับเพลง"}
          </p>
          <h2 className="text-2xl leading-snug font-semibold">
            {current?.video.title || "วันนี้อยากฟังอะไร?"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {current?.video.channel || "ส่งเพลงโปรดของคุณมาได้เลย"}
          </p>
        </div>
        {enabled && !ready && (
          <Loader2 className="size-5 shrink-0 animate-spin" />
        )}
      </div>
      {enabled && current && (
        <div className="youtube-controls flex flex-col gap-5 border-y border-border py-5">
          <div className="flex items-center gap-4">
            <span className="w-11 text-sm text-muted-foreground tabular-nums">
              {current.video.live
                ? "LIVE"
                : current.video.durationPending
                  ? "—:—"
                  : formatTime(position)}
            </span>
            <Slider
              aria-label="กรอเวลาเพลง"
              value={[Math.min(position, current.video.seconds || 1)]}
              min={0}
              max={current.video.seconds || 1}
              step={1}
              disabled={
                current.video.live || current.video.durationPending || !ready
              }
              onValueChange={(value) =>
                setPosition(Array.isArray(value) ? value[0] : value)
              }
              onValueCommitted={(value) =>
                void send({
                  action: "seek",
                  position: Array.isArray(value) ? value[0] : value,
                })
              }
            />
            <span className="text-sm text-muted-foreground tabular-nums">
              {current.video.live
                ? "LIVE"
                : current.video.durationPending
                  ? "—:—"
                  : formatTime(current.video.seconds)}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button
                size="icon-lg"
                aria-label={room.paused ? "เล่นเพลง" : "หยุดชั่วคราว"}
                disabled={!ready}
                onClick={() => {
                  if (room.paused) player.current?.playVideo();
                  else player.current?.pauseVideo();
                  void send({
                    action: "pause",
                    currentKey: current.key,
                    paused: !room.paused,
                    position,
                  });
                }}
              >
                {room.paused ? <Play /> : <Pause />}
              </Button>
              <Button
                variant="outline"
                size="icon-lg"
                aria-label="ข้ามเพลง"
                onClick={() =>
                  void send({ action: "skip", currentKey: current.key })
                }
              >
                <SkipForward />
              </Button>
            </div>
            <div className="flex items-center gap-3">
              <Volume2 className="size-4 text-muted-foreground" />
              <Slider
                aria-label="ระดับเสียง"
                className="w-24"
                min={0}
                max={100}
                value={[volume]}
                onValueChange={(value) => {
                  const v = Array.isArray(value) ? value[0] : value;
                  setVolume(v);
                  player.current?.setVolume(v);
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="เต็มจอ"
                onClick={() => {
                  const node = mount.current;
                  const unavailable = () =>
                    setError(
                      "อุปกรณ์นี้ไม่รองรับเต็มจอจากปุ่มนี้ ใช้ปุ่มเต็มจอภายใน YouTube ได้",
                    );
                  if (!node?.requestFullscreen) unavailable();
                  else void node.requestFullscreen().catch(unavailable);
                }}
              >
                <Maximize />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
