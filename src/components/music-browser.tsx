"use client";
import Image from "next/image";
import { Fragment, useEffect, useRef, useState } from "react";
import { Flame, Music2, Search, Loader2, KeyRound, Plus } from "lucide-react";
import { api } from "@/lib/client";
import {
  formatTime,
  type Video,
  type Rules,
  type RoomState,
} from "@/lib/domain";
import { musicGenres, rankMusic, type Discovery } from "@/lib/discovery";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "./ui/select";
import { Field, FieldLabel, FieldGroup, FieldDescription } from "./ui/field";
import { Alert, AlertTitle, AlertDescription } from "./ui/alert";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "./ui/empty";
import { Skeleton } from "./ui/skeleton";
import { Badge } from "./ui/badge";

// Shared by host and guest request flows; selecting still requires enqueue confirmation.
export function MusicBrowser({
  room,
  rules,
  bans,
  onSelect,
}: {
  room: string;
  rules: Rules;
  bans: RoomState["bans"];
  onSelect: (video: Video) => void;
}) {
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("all");
  const [data, setData] = useState<Discovery | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const items = data
    ? rankMusic(
        data.items.map((item) => item.video),
        rules,
        bans,
      )
    : [];
  useEffect(() => {
    let active = true;
    const current = ++sequence.current;
    api<Discovery>(`/api/rooms/${room}/music`, {
      mode: "popular",
      genre: "all",
    })
      .then((result) => {
        if (active && current === sequence.current) {
          setData(result);
          setError("");
        }
      })
      .catch((error: Error) => {
        if (active && current === sequence.current) setError(error.message);
      })
      .finally(() => {
        if (active && current === sequence.current) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [room]);
  async function load(popular = false) {
    const current = ++sequence.current;
    setBusy(true);
    setError("");
    setData(null);
    try {
      const result = await api<Discovery>(`/api/rooms/${room}/music`, {
        mode: popular ? "popular" : "search",
        genre: popular ? "all" : genre,
        ...(!popular && q.trim() ? { q: q.trim() } : {}),
      });
      if (current === sequence.current) setData(result);
    } catch (error) {
      if (current === sequence.current) setError((error as Error).message);
    } finally {
      if (current === sequence.current) setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void load(!q.trim() && genre === "all");
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`search-${room}`}>ชื่อเพลงหรือศิลปิน</FieldLabel>
            <Input
              id={`search-${room}`}
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="วันนี้อยากฟังเพลงอะไร"
              maxLength={120}
              minLength={2}
              disabled={busy}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`genre-${room}`}>แนวเพลง</FieldLabel>
            <Select
              items={musicGenres}
              value={genre}
              onValueChange={(value) => setGenre(value || "all")}
              disabled={busy}
            >
              <SelectTrigger id={`genre-${room}`} className="w-full">
                <Music2 />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {musicGenres.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>
              เลือกแนวแล้วกดค้นหา ระบบใช้แนวเป็นคำค้น ผลลัพธ์อาจมีหลายแนวปะปนกัน
            </FieldDescription>
          </Field>
        </FieldGroup>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || data?.configured === false}>
            {busy ? (
              <Loader2 className="animate-spin" data-icon="inline-start" />
            ) : (
              <Search data-icon="inline-start" />
            )}
            ค้นหาเพลง
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || data?.configured === false}
            onClick={() => {
              setQ("");
              setGenre("all");
              void load(true);
            }}
          >
            <Flame data-icon="inline-start" />
            ยอดนิยม
          </Button>
        </div>
      </form>
      {busy && (
        <div
          role="status"
          aria-label="กำลังโหลดเพลง"
          className="flex flex-col gap-3"
        >
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertTitle>โหลดเพลงไม่สำเร็จ</AlertTitle>
          <AlertDescription>
            {error}
            <div className="mt-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void load(!q.trim() && genre === "all")}
              >
                ลองใหม่
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
      {data?.configured === false && (
        <Alert>
          <KeyRound />
          <AlertTitle>เปิดค้นหาด้วย YouTube API</AlertTitle>
          <AlertDescription>
            ผู้ดูแลต้องตั้งค่า API key ก่อน ระหว่างนี้ใช้แท็บวางลิงก์เพื่อขอเพลงได้{" "}
            <a href="/youtube-setup" target="_blank" rel="noreferrer">
              ดูวิธีสร้าง API key
            </a>
          </AlertDescription>
        </Alert>
      )}
      {data?.configured && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="secondary">
              {data.source === "popular" ? <Flame /> : <Search />}
              {data.source === "popular"
                ? `ยอดนิยม · ${data.region}`
                : "ผลการค้นหา"}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {data.updatedAt
                ? `อัปเดต ${new Date(data.updatedAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`
                : ""}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            ข้อมูลจาก YouTube · เลือกเพลงแล้วตรวจสอบก่อนยืนยันเข้าคิว
          </p>
          <p className="text-sm text-muted-foreground">
            {rules.maxMinutes === 0
              ? "ห้องนี้ไม่จำกัดความยาวเพลง"
              : rules.maxMinutes
                ? `แสดงเพลงที่ไม่เกิน ${rules.maxMinutes} นาทีและผ่านกฎห้องก่อน`
                : "แสดงเพลงที่ผ่านกฎห้องก่อน"}
          </p>
          {data.notice && (
            <Alert>
              <AlertTitle>แสดงผลค้นหาบางส่วน</AlertTitle>
              <AlertDescription>{data.notice}</AlertDescription>
            </Alert>
          )}
          {items.length > 0 && items.every((item) => item.blocked) && (
            <Alert>
              <AlertTitle>ยังไม่มีเพลงที่ผ่านกฎห้อง</AlertTitle>
              <AlertDescription>
                ลองค้นหาชื่อเพลงหรือศิลปินโดยตรง หรือเปลี่ยนแนวเพลง
                รายการด้านล่างมีเหตุผลที่เลือกไม่ได้
              </AlertDescription>
            </Alert>
          )}
          {!items.length && (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Music2 />
                </EmptyMedia>
                <EmptyTitle>ยังไม่พบเพลง</EmptyTitle>
                <EmptyDescription>
                  ลองชื่อศิลปิน คำค้นอื่น หรือเปลี่ยนแนวเพลง
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <ul
            aria-label="เพลงจาก YouTube"
            className="flex max-h-128 flex-col gap-4 overflow-y-auto"
          >
            {items.map(({ video, blocked }, index) => (
              <Fragment key={video.id}>
                {(index === 0 ||
                  Boolean(blocked) !== Boolean(items[index - 1].blocked)) && (
                  <li role="presentation">
                    <h3 className="text-sm font-semibold">
                      {blocked
                        ? "ไม่ผ่านกฎห้อง · ดูเหตุผลใต้ชื่อเพลง"
                        : "เพลงที่เพิ่มเข้าคิวได้"}
                    </h3>
                  </li>
                )}
                <li className="flex items-start gap-3">
                  <Image
                    src={video.thumbnail}
                    alt=""
                    unoptimized
                    width={96}
                    height={54}
                    className="mt-1 shrink-0 rounded-lg"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="line-clamp-2 text-sm font-medium">
                      {video.title}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {video.channel} ·{" "}
                      {video.live ? "ไลฟ์" : formatTime(video.seconds)}
                    </p>
                    {blocked ? (
                      <p className="text-sm text-muted-foreground">{blocked}</p>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-1 w-fit"
                        onClick={() => onSelect(video)}
                        aria-label={`เลือกเพลง ${video.title}`}
                      >
                        <Plus data-icon="inline-start" />
                        เลือกเพลง
                      </Button>
                    )}
                  </div>
                </li>
              </Fragment>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            ตัวกรองช่วยลดผลลัพธ์ไม่เหมาะสม แต่ไม่รับรองเนื้อเพลงหรือภาพทุกคลิป โฮสต์ยังลบหรือ
            blacklist ได้
          </p>
        </>
      )}
    </div>
  );
}
