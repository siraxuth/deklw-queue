"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { Plus, Search, Loader2, Music2, Link2 } from "lucide-react";
import { toast } from "sonner";
import { api, requestId as newRequestId } from "@/lib/client";
import {
  type Video,
  type Rules,
  type RoomState,
  formatTime,
} from "@/lib/domain";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Field,
  FieldLabel,
  FieldDescription,
  FieldGroup,
  FieldError,
} from "./ui/field";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "./ui/card";
import { MusicBrowser } from "./music-browser";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
export function SongRequest({
  room,
  rules,
  bans,
}: {
  room: string;
  rules: Rules;
  bans: RoomState["bans"];
}) {
  const [tab, setTab] = useState("browse");
  const [url, setUrl] = useState("");
  const [video, setVideo] = useState<Video | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef<string | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!video) {
        const result = await api<{ video: Video }>(`/api/rooms/${room}`, {
          action: "preview",
          url,
        });
        setVideo(result.video);
        requestId.current = newRequestId();
      } else {
        await api(`/api/rooms/${room}`, {
          action: "enqueue",
          url,
          requestId: requestId.current,
        });
        toast.success("เพิ่มเพลงแล้ว ดูลำดับของคุณในคิวได้เลย");
        setUrl("");
        setVideo(null);
        requestId.current = null;
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>เพลงต่อไป เป็นของคุณ</CardTitle>
        <CardDescription>
          ค้นหาเพลงโปรด หรือวางลิงก์ YouTube เพื่อเข้าคิว
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
          <TabsList className="w-full">
            <TabsTrigger value="browse">
              <Music2 />
              ค้นหาเพลง
            </TabsTrigger>
            <TabsTrigger value="link">
              <Link2 />
              วางลิงก์
            </TabsTrigger>
          </TabsList>
          <TabsContent value="browse">
            <MusicBrowser
              room={room}
              rules={rules}
              bans={bans}
              onSelect={(selected) => {
                setUrl(`https://www.youtube.com/watch?v=${selected.id}`);
                setVideo(selected);
                setError("");
                requestId.current = newRequestId();
                setTab("link");
              }}
            />
          </TabsContent>
          <TabsContent value="link">
            <form id={`song-${room}`} onSubmit={submit}>
              <FieldGroup>
                <Field data-invalid={Boolean(error)}>
                  <FieldLabel htmlFor={`url-${room}`}>ลิงก์เพลง</FieldLabel>
                  <Input
                    id={`url-${room}`}
                    type="url"
                    placeholder="https://youtu.be/..."
                    autoComplete="off"
                    required
                    value={url}
                    aria-invalid={Boolean(error)}
                    disabled={busy}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      setVideo(null);
                      setError("");
                      requestId.current = null;
                    }}
                  />
                  <FieldDescription>
                    ตรวจชื่อเพลงก่อนเพิ่มคิว หากไม่ใช้ key
                    จะตรวจความยาวเมื่อเริ่มเล่นที่เครื่องโฮสต์
                  </FieldDescription>
                  {error && <FieldError>{error}</FieldError>}
                </Field>
                {video && (
                  <div className="flex items-start gap-3 rounded-xl border border-border p-3">
                    <Image
                      unoptimized
                      src={video.thumbnail}
                      alt=""
                      width={96}
                      height={54}
                      className="rounded-md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{video.title}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {video.durationPending
                          ? "ตรวจความยาวตอนเล่น"
                          : formatTime(video.seconds)}{" "}
                        · {video.channel}
                      </p>
                    </div>
                  </div>
                )}
              </FieldGroup>
            </form>
          </TabsContent>
        </Tabs>
      </CardContent>
      {tab === "link" && (
        <CardFooter>
          <Button
            className="w-full"
            type="submit"
            form={`song-${room}`}
            disabled={busy || !url}
          >
            {busy ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : video ? (
              <Plus data-icon="inline-start" />
            ) : (
              <Search data-icon="inline-start" />
            )}
            {video ? "ยืนยัน เพิ่มเพลงเข้าคิว" : "ตรวจสอบเพลง"}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
