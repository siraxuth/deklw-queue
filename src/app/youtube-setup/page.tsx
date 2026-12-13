import Link from "next/link";
import { KeyRound, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
export default function YouTubeSetup() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl items-center px-4 py-12">
      <Card className="w-full">
        <CardHeader>
          <KeyRound className="mb-2 text-primary" />
          <CardTitle>เปิดระบบค้นหาเพลง</CardTitle>
          <CardDescription>
            ตั้งค่า YouTube Data API v3 ครั้งเดียวสำหรับทุกห้อง ไม่ต้องให้ผู้ขอเพลงสมัครบัญชี
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <ol className="flex list-decimal flex-col gap-4 pl-5 text-base">
            <li>
              เข้า{" "}
              <a
                className="underline"
                href="https://console.cloud.google.com/projectcreate"
                target="_blank"
                rel="noreferrer"
              >
                Google Cloud Console
              </a>{" "}
              แล้วสร้างหรือเลือกโปรเจกต์ เช่น DEKLW Queue
            </li>
            <li>
              ไปที่ APIs &amp; Services → Library ค้นหา{" "}
              <strong>YouTube Data API v3</strong> แล้วกด Enable
            </li>
            <li>
              ไปที่ Credentials → Create credentials → API key สร้าง key
              สำหรับอ่านข้อมูลสาธารณะ ไม่ต้องสร้าง OAuth consent screen
            </li>
            <li>
              ตั้ง API restrictions เป็น Restrict key →{" "}
              <strong>YouTube Data API v3</strong> เมื่อใช้บนเซิร์ฟเวอร์จริงให้จำกัด
              Application restrictions ด้วย IP สาธารณะขาออกของเซิร์ฟเวอร์
              ระบบนี้เรียกจากเซิร์ฟเวอร์ จึงไม่ใช้ Website referrers
            </li>
            <li>
              ผู้ดูแลใส่ key ในไฟล์ <code>.env</code> ของโปรเจกต์ แล้วรีสตาร์ตแอป เก็บ key
              ไว้ฝั่งเซิร์ฟเวอร์ ไม่ใช้ชื่อที่ขึ้นต้นด้วย NEXT_PUBLIC_
            </li>
          </ol>
          <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-sm">
            <code>{`YOUTUBE_API_KEY=ใส่_key_ที่สร้าง\nYOUTUBE_REGION=TH\nYOUTUBE_DAILY_BUDGET=9000\nYOUTUBE_SEARCH_DAILY_BUDGET=90`}</code>
          </pre>
          <p className="text-sm text-muted-foreground">
            ไม่ต้องส่ง key ในแชตหรือใส่ในมือถือของนักเรียน หลังรีสตาร์ตให้รีเฟรชห้องแล้วลองค้นหา
            ชาร์ตยอดนิยมจะอัปเดตทุก 15 นาทีตามแคช
          </p>
          <p className="text-sm text-muted-foreground">
            ระบบมีเพดานคำขอรายวันและแคชร่วมกันทุกห้อง ค้นหาเมื่อกดปุ่มเท่านั้น
            หากโควตาค้นหาเต็มยังวางลิงก์ได้ ตราบที่โควตาตรวจข้อมูลยังเหลือ ดูโควตาจริงใน
            Google Cloud Console ของโปรเจกต์
          </p>
          <p className="text-sm text-muted-foreground">
            ถ้าพบ 403 ตรวจว่าเปิด API แล้ว ข้อจำกัด IP ตรงกับเครื่องที่เรียก และโควตายังเหลือ
            หาก key ผิดให้สร้างใหม่และอัปเดต .env
          </p>
          <a
            className="text-sm underline"
            href="https://developers.google.com/youtube/data/guides/authentication"
            target="_blank"
            rel="noreferrer"
          >
            คู่มืออย่างเป็นทางการของ YouTube
          </a>
        </CardContent>
        <CardFooter>
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/" />}
          >
            <ArrowLeft data-icon="inline-start" />
            กลับหน้าแรก
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
