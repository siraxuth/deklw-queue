"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import {
  AudioLines,
  Settings2,
  QrCode,
  Copy,
  ListMusic,
  ShieldBan,
  Trash2,
  Check,
  Download,
  KeyRound,
  MonitorPlay,
  Loader2,
  WifiOff,
  Music2,
  Headphones,
  Clock3,
} from "lucide-react";
import { Header } from "./header";
import { SongRequest } from "./song-request";
import { YouTubePlayer } from "./youtube-player";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Switch } from "./ui/switch";
import { Field, FieldLabel, FieldGroup, FieldDescription } from "./ui/field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "./ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { Alert, AlertTitle, AlertDescription } from "./ui/alert";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "./ui/empty";
import { Skeleton } from "./ui/skeleton";
import { Separator } from "./ui/separator";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "./ui/card";
import { api, download, requestId } from "@/lib/client";
import { formatTime, type PublicRoom, type Video } from "@/lib/domain";

export function Room({ id, join = false }: { id: string; join?: boolean }) {
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState("");
  const [leaseLost, setLeaseLost] = useState(false);
  const leaseLostRef = useRef(false);
  const [recovery, setRecovery] = useState("");
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [banVideo, setBanVideo] = useState<Video | null>(null);
  const [allowance, setAllowance] = useState(0);
  const [takeover, setTakeover] = useState(false);
  const [limitDuration, setLimitDuration] = useState(true);
  const position = useRef(0);
  const latestRoom = useRef(room);
  const mutation = useRef(false);
  useEffect(() => {
    if (
      !latestRoom.current ||
      latestRoom.current.current?.key !== room?.current?.key
    )
      position.current = room?.position || 0;
    latestRoom.current = room;
  }, [room]);
  const refresh = useCallback(async () => {
    const snapshot = await api<PublicRoom>(`/api/rooms/${id}`);
    setRoom(snapshot);
    setError("");
    return snapshot;
  }, [id]);
  const send = useCallback(
    async (body: Record<string, unknown>, quiet = false) => {
      if (!quiet && mutation.current) return false;
      if (!quiet) {
        mutation.current = true;
        setBusy(true);
      }
      try {
        await api(`/api/rooms/${id}`, body);
        if (!quiet) await refresh();
        return true;
      } catch (error) {
        if (!quiet) toast.error((error as Error).message);
        return false;
      } finally {
        if (!quiet) {
          mutation.current = false;
          setBusy(false);
        }
      }
    },
    [id, refresh],
  );
  useEffect(() => {
    let alive = true;
    let stream: EventSource | undefined;
    const deviceId = requestId();
    setDevice(deviceId);
    void refresh()
      .then(() => {
        if (!alive) return;
        stream = new EventSource(`/api/rooms/${id}/events`);
        stream.onmessage = (event) => {
          if (!alive) return;
          const value = JSON.parse(event.data) as PublicRoom;
          setRoom((previous) =>
            !previous || value.version >= previous.version ? value : previous,
          );
          setOnline(true);
        };
        stream.onerror = () => {
          if (alive) setOnline(false);
        };
        stream.addEventListener("unavailable", () => {
          setError("ห้องหมดอายุหรือเชื่อมต่อฐานข้อมูลไม่ได้ กรุณาลองโหลดใหม่");
          stream?.close();
          setOnline(false);
        });
      })
      .catch((error) => {
        if (alive) setError(error.message);
      });
    return () => {
      alive = false;
      stream?.close();
    };
  }, [id, refresh]);
  async function viewRecovery() {
    setRecoveryBusy(true);
    try {
      const value = await api<{ code: string }>(
        `/api/rooms/${id}/recovery`,
        {},
      );
      setRecovery(value.code);
      setRecoveryOpen(true);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setRecoveryBusy(false);
    }
  }
  const isHost = Boolean(room?.host);
  useEffect(() => {
    leaseLostRef.current = leaseLost;
  }, [leaseLost]);
  useEffect(() => {
    if (!isHost || join || !device) return;
    let alive = true;
    let acquiring = false;
    let suspended = false;
    function release() {
      leaseLostRef.current = true;
      if (alive) setLeaseLost(true);
      const snapshot = latestRoom.current;
      void fetch(`/api/rooms/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          action: "release",
          device,
          currentKey: snapshot?.current?.key,
          position: snapshot?.current?.video.live
            ? undefined
            : position.current,
        }),
      }).catch(() => {});
    }
    async function acquire() {
      if (
        !alive ||
        suspended ||
        acquiring ||
        document.visibilityState !== "visible"
      )
        return;
      if (latestRoom.current?.playerDevice === device && !leaseLostRef.current)
        return;
      acquiring = true;
      try {
        await api(`/api/rooms/${id}`, {
          action: "claim",
          device,
          takeover: false,
        });
        if (!alive || suspended) {
          release();
          return;
        }
        leaseLostRef.current = false;
        setLeaseLost(false);
        await refresh();
      } catch {
        // An active device keeps its lease. Network failures retry without stealing playback.
      } finally {
        acquiring = false;
      }
    }
    function leave() {
      suspended = true;
      release();
    }
    function resume() {
      suspended = false;
      void acquire();
    }
    void acquire();
    const retry = setInterval(() => {
      void acquire();
    }, 5000);
    document.addEventListener("visibilitychange", acquire);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", resume);
    return () => {
      alive = false;
      clearInterval(retry);
      document.removeEventListener("visibilitychange", acquire);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", resume);
      release();
    };
  }, [isHost, join, device, id, refresh]);
  const enabled = Boolean(
    isHost && device && room?.playerDevice === device && !leaseLost,
  );
  useEffect(() => {
    if (!isHost) return;
    const heartbeat = setInterval(() => {
      const snapshot = latestRoom.current;
      if (snapshot?.playerDevice !== device || leaseLost) return;
      void send(
        {
          action: "heartbeat",
          device,
          currentKey: snapshot.current?.key,
          position: snapshot.current?.video.live ? undefined : position.current,
        },
        true,
      ).then((ok) => {
        if (!ok) setLeaseLost(true);
      });
    }, 10000);
    return () => clearInterval(heartbeat);
  }, [isHost, device, leaseLost, send]);
  // A visible host page renews the room even if it isn't the playback device.
  useEffect(() => {
    if (!isHost) return;
    void send({ action: "touch" }, true);
    const interval = setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        latestRoom.current?.playerDevice !== device
      )
        void send({ action: "touch" }, true);
    }, 60000);
    return () => clearInterval(interval);
  }, [isHost, device, send]);
  if (!room)
    return (
      <>
        <Header />
        <main className="mx-auto max-w-5xl px-5 py-14">
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>เข้าห้องไม่ได้</AlertTitle>
              <AlertDescription>
                {error}
                <div className="mt-4 flex gap-3">
                  <Button
                    onClick={() => {
                      void refresh().catch((error) => setError(error.message));
                    }}
                  >
                    ลองใหม่
                  </Button>
                  <Button
                    variant="outline"
                    render={<Link href="/" />}
                    nativeButton={false}
                  >
                    หน้าหลัก
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          ) : (
            <div className="flex flex-col gap-5">
              <Skeleton className="h-12 w-64" />
              <Skeleton className="aspect-video w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          )}
        </main>
      </>
    );
  const joinUrl = room.joinUrl;
  const queue = room.entries.filter((e) =>
    ["queued", "pending"].includes(e.status),
  );
  const history = room.entries
    .filter((e) => ["played", "failed", "removed"].includes(e.status))
    .slice(-30)
    .reverse();
  const pendingMinutes = Math.ceil(
    queue.reduce((sum, e) => sum + e.video.seconds, 0) / 60,
  );
  async function claim(force: boolean) {
    if (await send({ action: "claim", device, takeover: force })) {
      setLeaseLost(false);
      setTakeover(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("คัดลอกแล้ว");
    } catch {
      toast.error("คัดลอกไม่ได้ กรุณาคัดลอกข้อความด้วยตัวเอง");
    }
  }
  return (
    <div className={join ? undefined : "host-screen"}>
      <Header>
        {isHost && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="กู้ห้องเดิม"
            render={<Link href="/recover" />}
            nativeButton={false}
          >
            <KeyRound />
          </Button>
        )}
        <Badge variant="secondary">{isHost ? "โฮสต์" : "ผู้ฟัง"}</Badge>
        {isHost && (
          <Dialog
            onOpenChange={(open) => {
              if (open) setLimitDuration(room.rules.maxMinutes > 0);
            }}
          >
            <DialogTrigger
              render={
                <Button variant="outline" size="icon" aria-label="ตั้งค่าห้อง" />
              }
            >
              <Settings2 />
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
              <DialogHeader>
                <DialogTitle>ตั้งค่าห้องเพลง</DialogTitle>
                <DialogDescription>
                  กฎทั้งหมดใช้เฉพาะห้องนี้ บันทึกแล้วมีผลกับคิวที่ยังไม่จบ
                </DialogDescription>
              </DialogHeader>
              {!join && room.playerDevice && room.playerDevice !== device && (
                <Alert>
                  <MonitorPlay />
                  <AlertTitle>มีเครื่องอื่นกำลังเปิดเพลงในห้องนี้</AlertTitle>
                  <AlertDescription>
                    เครื่องแรกยังเป็นเครื่องเล่นหลัก เพื่อให้มีเสียงจากเครื่องเดียว
                    <div className="mt-3">
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => setTakeover(true)}
                      >
                        ย้ายเครื่องเล่นมาที่นี่
                      </Button>
                    </div>
                  </AlertDescription>
                </Alert>
              )}
              <Tabs defaultValue="rules">
                <TabsList className="w-full">
                  <TabsTrigger value="rules">กฎ</TabsTrigger>
                  <TabsTrigger value="fallback">เพลงสำรอง</TabsTrigger>
                  <TabsTrigger value="bans">Blacklist</TabsTrigger>
                </TabsList>
                <TabsContent value="rules">
                  <form
                    key={JSON.stringify(room.rules)}
                    className="py-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const f = new FormData(event.currentTarget);
                      void send({
                        action: "rules",
                        rules: {
                          name: f.get("name"),
                          maxMinutes: limitDuration
                            ? Number(f.get("maxMinutes"))
                            : 0,
                          repeatMinutes: Number(f.get("repeatMinutes")),
                          submitSeconds: Number(f.get("submitSeconds")),
                          maxPending: Number(f.get("maxPending")),
                          words: String(f.get("words"))
                            .split("\n")
                            .map((v) => v.trim())
                            .filter(Boolean),
                          approval: f.get("approval") === "on",
                        },
                      }).then((ok) => {
                        if (ok) toast.success("บันทึกกฎแล้ว");
                      });
                    }}
                  >
                    <FieldGroup>
                      <Field>
                        <FieldLabel htmlFor="room-name">ชื่อห้อง</FieldLabel>
                        <Input
                          id="room-name"
                          name="name"
                          defaultValue={room.rules.name}
                          required
                          maxLength={80}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="limit-duration">
                          จำกัดความยาวเพลง
                        </FieldLabel>
                        <Switch
                          id="limit-duration"
                          checked={limitDuration}
                          onCheckedChange={setLimitDuration}
                        />
                        <FieldDescription>
                          {limitDuration
                            ? "เพลงต้องยาวไม่เกินจำนวนนาทีที่กำหนด"
                            : "ไม่จำกัดความยาว รับวิดีโอยาวได้ตามปกติ (ผู้ขอเพลงยังเพิ่มไลฟ์ไม่ได้)"}
                        </FieldDescription>
                      </Field>
                      <div className="grid grid-cols-2 gap-4">
                        {[
                          {
                            name: "maxMinutes",
                            title: "ความยาวสูงสุด (นาที)",
                            min: 1,
                            max: 60,
                          },
                          {
                            name: "repeatMinutes",
                            title: "เว้นเพลงซ้ำ (นาที)",
                            min: 1,
                            max: 1440,
                          },
                          {
                            name: "submitSeconds",
                            title: "เว้นการขอ (วินาที)",
                            min: 10,
                            max: 3600,
                          },
                          {
                            name: "maxPending",
                            title: "คิวค้างต่อคน",
                            min: 1,
                            max: 20,
                          },
                        ].map((field) => (
                          <Field key={field.name}>
                            <FieldLabel htmlFor={field.name}>
                              {field.title}
                            </FieldLabel>
                            <Input
                              id={field.name}
                              name={field.name}
                              type="number"
                              min={field.min}
                              max={field.max}
                              required
                              disabled={
                                field.name === "maxMinutes" && !limitDuration
                              }
                              defaultValue={
                                field.name === "maxMinutes"
                                  ? room.rules.maxMinutes || 10
                                  : room.rules[field.name as "maxMinutes"]
                              }
                            />
                          </Field>
                        ))}
                      </div>
                      <Field>
                        <FieldLabel htmlFor="words">
                          คำต้องห้าม หนึ่งคำต่อบรรทัด
                        </FieldLabel>
                        <Textarea
                          id="words"
                          name="words"
                          defaultValue={room.rules.words.join("\n")}
                          maxLength={8000}
                        />
                        <FieldDescription>
                          ตรวจจากชื่อเพลงและชื่อช่อง ไม่สามารถรับประกันเนื้อหาทั้งคลิปได้
                        </FieldDescription>
                      </Field>
                      <Field orientation="horizontal">
                        <FieldLabel htmlFor="approval">
                          ให้โฮสต์อนุมัติทุกเพลงก่อน
                        </FieldLabel>
                        <Switch
                          id="approval"
                          name="approval"
                          defaultChecked={room.rules.approval}
                        />
                      </Field>
                      <Button type="submit" disabled={busy}>
                        บันทึกกฎห้อง
                      </Button>
                    </FieldGroup>
                  </form>
                </TabsContent>
                <TabsContent value="fallback">
                  <form
                    className="py-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const f = new FormData(event.currentTarget);
                      void send({
                        action: "fallback",
                        urls: String(f.get("urls"))
                          .split("\n")
                          .map((v) => v.trim())
                          .filter(Boolean),
                      }).then((ok) => {
                        if (ok) toast.success("บันทึกเพลงสำรองแล้ว");
                      });
                    }}
                  >
                    <FieldGroup>
                      <div className="flex flex-wrap gap-2">
                        {[
                          {
                            label: "Lofi · ไลฟ์",
                            url: "https://www.youtube.com/watch?v=rFZHOHl-L8A",
                          },
                          {
                            label: "Lofi · มิกซ์",
                            url: "https://www.youtube.com/watch?v=8b3fqIBrNW0",
                          },
                        ].map((preset) => (
                          <Button
                            key={preset.url}
                            type="button"
                            variant="outline"
                            onClick={(event) => {
                              const field =
                                event.currentTarget.form?.elements.namedItem(
                                  "urls",
                                ) as HTMLTextAreaElement | null;
                              if (field) field.value = preset.url;
                            }}
                          >
                            {preset.label}
                          </Button>
                        ))}
                      </div>
                      <Field>
                        <FieldLabel htmlFor="fallback">
                          ลิงก์วิดีโอหรือไลฟ์ ทีละบรรทัด
                        </FieldLabel>
                        <Textarea
                          id="fallback"
                          name="urls"
                          rows={6}
                          defaultValue={room.fallback
                            .map((v) => `https://youtu.be/${v.id}`)
                            .join("\n")}
                          placeholder="วางลิงก์ lofi หรือเพลงที่อยากเปิดตอนคิวว่าง"
                        />
                        <FieldDescription>
                          สูงสุด 20 คลิป เล่นวนตามลำดับ เมื่อมีคิวใหม่จะเปลี่ยนทันที
                          ล้างข้อความทั้งหมดเพื่อปิดเพลงสำรอง
                        </FieldDescription>
                      </Field>
                      <p className="text-sm text-muted-foreground">
                        อยากได้สไตล์ lofi, acoustic หรือ instrumental?
                        เลือกคลิปที่ชอบจาก YouTube แล้ววางลิงก์ไว้ที่นี่ ไม่เสียค่าใช้บริการเพิ่ม
                      </p>
                      <Button type="submit" disabled={busy}>
                        บันทึกเพลงสำรอง
                      </Button>
                    </FieldGroup>
                  </form>
                </TabsContent>
                <TabsContent value="bans">
                  <div className="flex flex-col gap-4 py-4">
                    {Object.entries(room.bans).length ? (
                      Object.entries(room.bans).map(([videoId, ban]) => (
                        <div
                          key={videoId}
                          className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">{ban.title}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {ban.remaining
                                ? `เปิดได้อีก ${ban.remaining} ครั้ง`
                                : "บล็อกแล้ว"}
                            </p>
                            <form
                              className="mt-2 flex items-center gap-2"
                              onSubmit={(event) => {
                                event.preventDefault();
                                const data = new FormData(event.currentTarget);
                                void send({
                                  action: "blacklist",
                                  videoId,
                                  remaining: Number(data.get("remaining")),
                                });
                              }}
                            >
                              <Input
                                aria-label={`จำนวนครั้งที่เหลือสำหรับ ${ban.title}`}
                                name="remaining"
                                type="number"
                                min={0}
                                max={100}
                                defaultValue={ban.remaining}
                                className="w-20"
                              />
                              <Button
                                variant="outline"
                                type="submit"
                                disabled={busy}
                              >
                                ตั้งใหม่
                              </Button>
                            </form>
                          </div>
                          <Button
                            variant="ghost"
                            disabled={busy}
                            onClick={() =>
                              void send({ action: "unban", videoId })
                            }
                          >
                            ปลดบล็อก
                          </Button>
                        </div>
                      ))
                    ) : (
                      <p className="py-4 text-muted-foreground">
                        ยังไม่มีเพลงใน blacklist
                      </p>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </DialogContent>
          </Dialog>
        )}
      </Header>
      <main
        className={
          join
            ? "mx-auto max-w-[1600px] px-5 py-7 md:px-10 md:py-10"
            : "host-main"
        }
      >
        <div
          className={
            join
              ? "mb-8 flex flex-wrap items-end justify-between gap-4"
              : "host-heading flex items-center justify-between gap-3"
          }
        >
          <div>
            <div
              className={
                join
                  ? "mb-3 flex flex-wrap items-center gap-2"
                  : "host-room-meta flex items-center gap-2"
              }
            >
              <Badge variant="outline">
                <AudioLines data-icon="inline-start" />
                ห้อง {id}
              </Badge>
              {isHost && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={recoveryBusy}
                  onClick={() => void viewRecovery()}
                >
                  {recoveryBusy ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <KeyRound />
                  )}
                  รหัสกู้ห้อง
                </Button>
              )}
              <span className="text-sm text-muted-foreground">
                {online ? "อัปเดตแบบสด" : "กำลังเชื่อมต่อใหม่…"}
              </span>
            </div>
            <h1
              className={
                join
                  ? "text-3xl leading-snug font-bold md:text-4xl"
                  : "truncate text-xl font-bold"
              }
            >
              {room.rules.name}
            </h1>
            <p className={join ? "mt-2 text-muted-foreground" : "sr-only"}>
              {join
                ? "เลือกเพลงที่อยากแบ่งปัน แล้วมาต่อคิวด้วยกัน"
                : "เปิดพื้นที่ให้ทุกคนได้เลือกเพลงของตัวเอง"}
            </p>
          </div>
          {isHost && join && (
            <Button
              variant="outline"
              render={<Link href={`/${id}`} />}
              nativeButton={false}
            >
              กลับหน้าควบคุมห้อง
            </Button>
          )}
          {isHost && !join && (
            <Badge variant="secondary">
              <MonitorPlay data-icon="inline-start" />
              {enabled
                ? "เครื่องเล่นของห้อง"
                : room.playerDevice && room.playerDevice !== device
                  ? "มีเครื่องอื่นกำลังเล่น"
                  : "เชื่อมต่อเครื่องเล่นอัตโนมัติ"}
            </Badge>
          )}
        </div>
        {(!online || error || leaseLost) && (
          <Alert className={join ? "mb-6" : "host-status"}>
            <WifiOff />
            <AlertTitle>
              {error ||
                (leaseLost
                  ? "พักเครื่องเล่นเพื่อป้องกันเปิดซ้ำหลายเครื่อง"
                  : "กำลังเชื่อมต่อสถานะห้อง")}
            </AlertTitle>
            <AlertDescription>
              คิวที่บันทึกแล้วยังอยู่ กรุณาตรวจอินเทอร์เน็ต{" "}
              {leaseLost && "ระบบจะเชื่อมต่อเครื่องเล่นให้อัตโนมัติ"}
            </AlertDescription>
          </Alert>
        )}
        <div
          className={
            join ? "grid gap-7 lg:grid-cols-[0.85fr_1.15fr]" : "host-content"
          }
        >
          <section
            className={join ? "min-w-0" : "host-player-panel"}
            aria-label={join ? undefined : "เครื่องเล่นเพลง"}
          >
            {join ? (
              <div className="flex flex-col gap-5">
                <SongRequest room={id} rules={room.rules} bans={room.bans} />
                <Card>
                  <CardHeader>
                    <CardTitle>กำลังเล่นในห้อง</CardTitle>
                    <CardDescription>
                      {room.current?.entryId ? "เพลงจากคิวของทุกคน" : "เพลงสำรอง"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex gap-4">
                      {room.current && (
                        <Image
                          unoptimized
                          src={room.current.video.thumbnail}
                          alt=""
                          width={120}
                          height={68}
                          className="self-start rounded-lg"
                        />
                      )}
                      <div>
                        <h2 className="font-semibold">
                          {room.current?.video.title || "ยังไม่มีเพลงกำลังเล่น"}
                        </h2>
                        <p className="mt-2 text-sm text-muted-foreground">
                          {room.current?.video.channel || "ขอเพลงแรกได้เลย"}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                  <CardFooter>
                    <p className="text-sm text-muted-foreground">
                      เสียงและ MV เล่นที่เครื่องโฮสต์ คุณไม่ต้องเปิดเสียงมือถือ
                    </p>
                  </CardFooter>
                </Card>
              </div>
            ) : (
              <YouTubePlayer
                room={room}
                device={device}
                enabled={enabled}
                send={send}
                reportPosition={(value) => {
                  position.current = value;
                }}
              />
            )}
            {isHost && room.current && (
              <div className="host-moderation flex shrink-0 flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setBanVideo(room.current!.video);
                    setAllowance(0);
                  }}
                >
                  <ShieldBan data-icon="inline-start" />
                  Blacklist เพลงปัจจุบัน
                </Button>
                {!enabled && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void send({
                        action: "skip",
                        currentKey: room.current!.key,
                      })
                    }
                  >
                    ข้ามเพลงปัจจุบัน
                  </Button>
                )}
              </div>
            )}
            {join && (
              <section className="mt-8">
                <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
                  <ShieldBan className="size-5" />
                  กติกาของห้องนี้
                </h2>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">
                    {room.rules.maxMinutes === 0
                      ? "ไม่จำกัดความยาว"
                      : `ไม่เกิน ${room.rules.maxMinutes} นาที`}
                  </Badge>
                  <Badge variant="outline">
                    เพลงซ้ำเว้น {room.rules.repeatMinutes} นาที
                  </Badge>
                  <Badge variant="outline">
                    คิวค้างคนละ {room.rules.maxPending} เพลง
                  </Badge>
                  <Badge variant="outline">
                    {room.rules.approval
                      ? "โฮสต์อนุมัติก่อนเล่น"
                      : "ผ่านกฎแล้วเข้าคิวได้เลย"}
                  </Badge>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  YouTube API ช่วยตรวจข้อจำกัดอายุ ความยาว และสิทธิ์ฝังเว็บ หากไม่ตั้งค่า key
                  จะตรวจความยาวตอนเริ่มเล่น YouTube อาจปฏิเสธคลิปที่ฝังเว็บไม่ได้ โฮสต์ลบหรือ
                  blacklist เพลงได้
                </p>
              </section>
            )}
          </section>
          <aside
            className={join ? "flex min-w-0 flex-col gap-6" : "host-sidebar"}
            aria-label={join ? undefined : "QR และคิวเพลง"}
          >
            {!join && (
              <Card className="host-qr-card">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle
                      id="host-qr-title"
                      className="flex items-center gap-2"
                    >
                      <QrCode />
                      สแกนเพื่อขอเพลง
                    </CardTitle>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="คัดลอกลิงก์ขอเพลง"
                      onClick={() => void copy(joinUrl)}
                    >
                      <Copy />
                    </Button>
                  </div>
                  <CardDescription>ห้อง {id} · ค้นหาเพลงผ่านมือถือ</CardDescription>
                </CardHeader>
                <CardContent className="host-qr-area">
                  {joinUrl && (
                    <QRCodeSVG
                      value={joinUrl}
                      size={1024}
                      className="host-qr-code"
                      fgColor="#102b22"
                      bgColor="#ffffff"
                      level="M"
                      marginSize={4}
                      title="สแกนเพื่อขอเพลง"
                    />
                  )}
                </CardContent>
              </Card>
            )}
            <section
              className={
                join
                  ? "rounded-2xl border border-border bg-card"
                  : "host-queue rounded-2xl border border-border bg-card"
              }
              aria-label="คิวเพลง"
            >
              <div className="queue-heading flex items-center justify-between gap-3 p-5">
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <ListMusic className="size-5" />
                  คิวเพลง <Badge variant="secondary">{queue.length}</Badge>
                </h2>
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Clock3 className="size-4" />
                  {queue.some((e) => e.video.durationPending)
                    ? "รอตรวจความยาว"
                    : `~${pendingMinutes} นาที`}
                </span>
              </div>
              <Separator />
              <Tabs defaultValue="queue" className="queue-tabs p-4">
                <TabsList className="w-full">
                  <TabsTrigger value="queue">ถัดไป</TabsTrigger>
                  <TabsTrigger value="history">เล่นแล้ว / นำออก</TabsTrigger>
                </TabsList>
                <TabsContent value="queue" className="queue-panel">
                  <div
                    className="queue-list flex max-h-[660px] flex-col overflow-y-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="รายการเพลงถัดไป"
                  >
                    {queue.length ? (
                      queue.map((entry, index) => (
                        <article
                          key={entry.id}
                          className="flex gap-3 border-b border-border py-4 last:border-b-0"
                        >
                          <span className="mt-1 w-5 shrink-0 text-sm text-muted-foreground tabular-nums">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <Image
                            unoptimized
                            src={entry.video.thumbnail}
                            alt=""
                            width={80}
                            height={45}
                            className="h-auto w-20 self-start rounded-md"
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="line-clamp-2 text-sm leading-relaxed font-medium">
                              {entry.video.title}
                            </h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {entry.video.durationPending
                                ? "รอตรวจความยาว"
                                : formatTime(entry.video.seconds)}
                              {entry.status === "pending" && " · รออนุมัติ"}
                            </p>
                            {isHost && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {entry.status === "pending" && (
                                  <Button
                                    size="icon-sm"
                                    variant="outline"
                                    disabled={busy}
                                    aria-label={`อนุมัติ ${entry.video.title}`}
                                    onClick={() =>
                                      void send({
                                        action: "approve",
                                        entryId: entry.id,
                                      })
                                    }
                                  >
                                    <Check />
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  disabled={busy}
                                  aria-label={`นำ ${entry.video.title} ออกจากคิว`}
                                  onClick={() =>
                                    void send({
                                      action: "remove",
                                      entryId: entry.id,
                                    })
                                  }
                                >
                                  <Trash2 />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  disabled={busy}
                                  aria-label={`Blacklist ${entry.video.title}`}
                                  onClick={() => {
                                    setBanVideo(entry.video);
                                    setAllowance(0);
                                  }}
                                >
                                  <ShieldBan />
                                </Button>
                              </div>
                            )}
                          </div>
                        </article>
                      ))
                    ) : (
                      <Empty className="py-12">
                        <EmptyHeader>
                          <EmptyMedia variant="icon">
                            <Music2 />
                          </EmptyMedia>
                          <EmptyTitle>ยังไม่มีเพลงในคิว</EmptyTitle>
                          <EmptyDescription>
                            เพลงแรกของห้องอาจเป็นเพลงของคุณ
                          </EmptyDescription>
                        </EmptyHeader>
                      </Empty>
                    )}
                  </div>
                </TabsContent>
                <TabsContent value="history" className="queue-panel">
                  <div
                    className="queue-list flex max-h-[540px] flex-col overflow-y-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="ประวัติคิวเพลง"
                  >
                    {history.length ? (
                      history.map((entry) => (
                        <article
                          key={entry.id}
                          className="flex items-start gap-3 border-b border-border py-4 last:border-b-0"
                        >
                          <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-medium">
                              {entry.video.title}
                            </h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {entry.status === "played"
                                ? "เล่นแล้ว"
                                : entry.reason || "นำออกแล้ว"}
                            </p>
                          </div>
                          {isHost && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label={`Blacklist ${entry.video.title}`}
                              onClick={() => {
                                setBanVideo(entry.video);
                                setAllowance(0);
                              }}
                            >
                              <ShieldBan />
                            </Button>
                          )}
                        </article>
                      ))
                    ) : (
                      <p className="py-7 text-center text-sm text-muted-foreground">
                        ประวัติเพลงจะแสดงที่นี่
                      </p>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </section>
          </aside>
        </div>
        {join && (
          <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <Headphones className="size-4" />
              เพลงดี ๆ มีไว้แชร์ · DEKLW Queue
            </span>
            <span>
              ห้องหมดอายุ{" "}
              {new Date(room.expiresAt).toLocaleString("th-TH", {
                timeZone: "Asia/Bangkok",
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              หากโฮสต์ไม่กลับมาใช้
            </span>
          </footer>
        )}
      </main>
      <Dialog
        open={recoveryOpen}
        onOpenChange={(open) => {
          setRecoveryOpen(open);
          if (!open) setRecovery("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>รหัสเดียว กลับเข้าห้องเดิม</DialogTitle>
            <DialogDescription>
              เข้าเมนูกู้ห้องเดิมแล้วกรอกรหัสนี้ได้เลย ไม่ต้องจำเลขห้อง อย่าแชร์ให้ผู้ขอเพลง
              เพราะใช้ควบคุมห้องได้
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="recovery-secret">รหัสกู้ห้อง</FieldLabel>
              <Input
                id="recovery-secret"
                readOnly
                className="text-center text-2xl font-semibold tabular-nums"
                value={recovery.match(/.{1,3}/g)?.join(" ") || ""}
                autoComplete="off"
              />
            </Field>
            <Button
              onClick={() =>
                download(
                  `DEKLW-room-${id}.txt`,
                  `DEKLW Queue\nรหัสกู้ห้อง: ${recovery}\nกรอกรหัสนี้เพียงอย่างเดียวที่ ${window.location.origin}/recover\nเก็บรหัสเป็นความลับ ห้องหมดอายุหลังโฮสต์ไม่ใช้งาน 7 วัน`,
                )
              }
            >
              <Download data-icon="inline-start" />
              ดาวน์โหลดรหัสเก็บไว้
            </Button>
            <Button variant="outline" onClick={() => void copy(recovery)}>
              <KeyRound data-icon="inline-start" />
              คัดลอกรหัสกู้ห้อง
            </Button>
          </FieldGroup>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(banVideo)}
        onOpenChange={(open) => {
          if (!open) setBanVideo(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Blacklist เพลงนี้</DialogTitle>
            <DialogDescription>
              {banVideo?.title} — กำหนดสิทธิ์เริ่มเล่นเพิ่มเติม นับรวมทั้งห้อง
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="allowance">อนุญาตให้เปิดได้อีกกี่ครั้ง</FieldLabel>
              <Input
                id="allowance"
                type="number"
                min={0}
                max={100}
                value={allowance}
                onChange={(event) => setAllowance(Number(event.target.value))}
              />
              <FieldDescription>
                0 = หยุดและบล็อกทันที หากเพลงเริ่มเล่นแล้ว จำนวนที่ตั้งคือสิทธิ์สำหรับครั้งถัดไป
              </FieldDescription>
            </Field>
            <Button
              disabled={
                busy ||
                !Number.isInteger(allowance) ||
                allowance < 0 ||
                allowance > 100
              }
              variant="destructive"
              onClick={() => {
                void send({
                  action: "blacklist",
                  videoId: banVideo?.id,
                  remaining: allowance,
                }).then((ok) => {
                  if (ok) setBanVideo(null);
                });
              }}
            >
              <ShieldBan data-icon="inline-start" />
              ยืนยัน blacklist
            </Button>
          </FieldGroup>
        </DialogContent>
      </Dialog>
      <Dialog open={takeover} onOpenChange={setTakeover}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ย้ายเครื่องเล่นหลัก?</DialogTitle>
            <DialogDescription>
              เครื่องเดิมจะหยุดเล่นเมื่อได้รับสถานะใหม่ เครื่องนี้จะเปิด MV
              ต่อจากตำแหน่งที่บันทึกล่าสุด
            </DialogDescription>
          </DialogHeader>
          <Button disabled={busy} onClick={() => void claim(true)}>
            {busy && <Loader2 className="animate-spin" />}ย้ายมาเปิดที่เครื่องนี้
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
