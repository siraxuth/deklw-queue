"use client";
import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  QrCode,
  ListMusic,
  ShieldCheck,
  Headphones,
  Loader2,
  KeyRound,
} from "lucide-react";
import { toast } from "sonner";
import { Header } from "./header";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";
import { Field, FieldLabel, FieldGroup } from "./ui/field";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Alert, AlertTitle, AlertDescription } from "./ui/alert";
import { AnimatedShinyText } from "./ui/animated-shiny-text";
import { api } from "@/lib/client";

export function Home({ recoverOnly = false }: { recoverOnly?: boolean }) {
  const [busy, setBusy] = useState(!recoverOnly);
  const initialized = useRef(false);
  const autoAllowed = useRef(true);
  const creating = useRef(false);
  const [room, setRoom] = useState("");
  const [recovery, setRecovery] = useState("");
  const [setup, setSetup] = useState(false);
  async function openRoom() {
    if (creating.current) return;
    creating.current = true;
    setBusy(true);
    try {
      const v = await api<{ room: string; recovery?: string }>("/api/rooms", {
        action: "create",
      });
      if (v.recovery) sessionStorage.setItem(`recovery:${v.room}`, v.recovery);
      if (autoAllowed.current) window.location.replace(`/${v.room}`);
    } catch (error) {
      toast.error((error as Error).message);
      setSetup(true);
      setBusy(false);
    } finally {
      creating.current = false;
    }
  }
  useEffect(() => {
    autoAllowed.current = true;
    if (!recoverOnly && !initialized.current) {
      initialized.current = true;
      void api<{ room: string | null }>("/api/rooms")
        .then((v) => {
          if (!autoAllowed.current) return;
          if (v.room) window.location.replace(`/${v.room}`);
          else void openRoom();
        })
        .catch(() => {
          if (autoAllowed.current) void openRoom();
        });
    }
    return () => {
      autoAllowed.current = false;
    };
    // Initialization runs once per mounted home page, including React Strict Mode replay.
  }, [recoverOnly]);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    await openRoom();
  }
  async function recover(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const v = await api<{ room: string }>("/api/rooms", {
        action: "recover",
        room: room.trim().toLowerCase(),
        code: recovery.trim(),
      });
      window.location.assign(`/${v.room}`);
    } catch (error) {
      toast.error((error as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <Header>
        <Badge variant="secondary">School edition</Badge>
      </Header>
      <main className="mx-auto max-w-[1440px] px-5 py-12 md:px-10 md:py-20">
        {setup && (
          <Alert className="mb-8">
            <ShieldCheck />
            <AlertTitle>พร้อมเริ่มเมื่อผู้ดูแลตั้งค่าเซิร์ฟเวอร์</AlertTitle>
            <AlertDescription>
              เปิดห้องไม่สำเร็จ กรุณาตรวจการเชื่อมต่อฐานข้อมูลและการตั้งค่าเว็บไซต์
              ไม่ต้องใส่รหัสโรงเรียนหรือ YouTube API key
            </AlertDescription>
          </Alert>
        )}
        <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20">
          <section className="flex flex-col items-start gap-7">
            <Badge variant="outline">
              <AnimatedShinyText>พื้นที่เล็ก ๆ สำหรับเพลงของทุกคน</AnimatedShinyText>
            </Badge>
            <h1 className="max-w-3xl text-5xl leading-[1.2] font-bold md:text-7xl">
              ทุกคนมีเพลง
              <br />
              ที่อยาก<span className="text-primary">เปิด.</span>
            </h1>
            <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">
              เปลี่ยนห้องเรียนหรือการเดินทางให้มีซาวด์แทร็กของเรา สแกน ขอเพลง
              แล้วปล่อยให้คิวทำหน้าที่ของมัน
            </p>
            <form onSubmit={create} className="w-full max-w-md">
              <FieldGroup>
                <Button type="submit" size="lg" disabled={busy}>
                  {busy ? (
                    <Loader2
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  ) : (
                    <Headphones data-icon="inline-start" />
                  )}
                  {busy ? "กำลังเปิดห้องให้อัตโนมัติ…" : "เปิดห้องเพลงของเรา"}
                </Button>
              </FieldGroup>
            </form>
            <Dialog defaultOpen={recoverOnly}>
              <DialogTrigger render={<Button variant="ghost" />}>
                <KeyRound data-icon="inline-start" />
                กลับเข้าห้องเดิมด้วยรหัสกู้ห้อง
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>กลับมาเปิดเพลงต่อ</DialogTitle>
                  <DialogDescription>
                    ใช้รหัสห้องและรหัสลับที่บันทึกไว้ คิวและกฎเดิมอยู่ครบหากห้องยังไม่หมดอายุ
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={recover}>
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="recover-room">รหัสห้อง</FieldLabel>
                      <Input
                        id="recover-room"
                        required
                        value={room}
                        onChange={(e) => setRoom(e.target.value)}
                        autoComplete="off"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="recover-code">
                        รหัสกู้สิทธิ์โฮสต์
                      </FieldLabel>
                      <Input
                        id="recover-code"
                        type="password"
                        required
                        value={recovery}
                        onChange={(e) => setRecovery(e.target.value)}
                        autoComplete="off"
                      />
                    </Field>
                    <Button type="submit" disabled={busy}>
                      กู้ห้องและย้ายสิทธิ์มาเครื่องนี้
                    </Button>
                  </FieldGroup>
                </form>
              </DialogContent>
            </Dialog>
            <p className="text-sm text-muted-foreground">
              ฟรี · เปิดเว็บแล้วได้ห้องเลย · ไม่ต้องใส่รหัสหรือ API key
            </p>
          </section>
          <section
            aria-label="วิธีใช้ระบบคิวเพลง"
            className="relative overflow-hidden rounded-[2rem] border border-border bg-secondary p-7 md:p-10"
          >
            <div className="mb-10 flex items-center justify-between">
              <AudioLines className="size-10 text-primary" />
              <Badge variant="outline">Good music. Shared.</Badge>
            </div>
            <div
              className="flex h-32 items-end justify-center gap-2"
              aria-hidden="true"
            >
              {[24, 46, 66, 40, 86, 100, 62, 90, 48, 72, 38, 20].map((h, i) => (
                <div
                  key={i}
                  className="equalizer w-4 rounded-full bg-primary/80 md:w-5"
                  style={{ height: `${h}%`, animationDelay: `${i * -0.13}s` }}
                />
              ))}
            </div>
            <h2 className="mt-9 text-3xl font-semibold">หนึ่งห้อง หลายรสนิยม</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              ให้เพลงเชื่อมทุกคนเข้าด้วยกัน
              <br />
              ที่เหลือจัดการได้ในหน้าจอเดียว
            </p>
            <div className="mt-8 flex flex-col gap-5 border-t border-border pt-7">
              {[
                {
                  icon: QrCode,
                  title: "สแกนแล้วขอเพลง",
                  text: "วางลิงก์ YouTube จากมือถือได้เลย",
                },
                {
                  icon: ListMusic,
                  title: "ต่อคิวอย่างเป็นระเบียบ",
                  text: "อัปเดตพร้อมกัน ไม่ต้องเดินมาบอกคนเปิด",
                },
                {
                  icon: ShieldCheck,
                  title: "บรรยากาศดี โฮสต์ดูแลได้",
                  text: "ตั้งกฎและจัดการเพลงที่ไม่เหมาะกับห้อง",
                },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-4">
                  <item.icon className="mt-1 size-5 shrink-0 text-primary" />
                  <div>
                    <h3 className="font-medium">{item.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {item.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
        <footer className="mt-20 flex flex-wrap justify-between gap-3 border-t border-border pt-6 text-sm text-muted-foreground">
          <span>DEKLW Queue — เพลงดี ๆ มีไว้แชร์</span>
          <span>ปิดห้องแล้วกลับมาได้ ภายใน 7 วันที่ไม่ได้ใช้งาน</span>
        </footer>
      </main>
    </>
  );
}
