# Deploy บน Komodo: db + web + tunnel

ใช้ Compose เดียว 3 services ไม่ต้องมี CI, registry หรือ Komodo Build resource: กด Deploy แล้ว Komodo build เว็บจาก source ในเครื่องเซิร์ฟเวอร์ สร้าง DB/ตาราง เริ่มเว็บ และเชื่อม Cloudflare Tunnel ให้ตามลำดับ

ไฟล์หลัก: `compose.yaml`, `Dockerfile`, `.env.komodo.example` และ `deploy/postgres-init.sh` ต้องอยู่ครบในโฟลเดอร์ source ใช้ Docker Engine / Compose / Komodo Periphery รุ่น stable ปัจจุบัน

## เตรียมครั้งแรก

1. **ใช้ public Git repo** ใน Komodo เลือก source แบบ Git repo แล้วตั้ง repo `siraxuth/deklw-queue`, branch `main`, run directory `.` ระบบจะ clone source ทั้งหมดให้เอง ไม่ต้องอัปโหลด node_modules, .next หรือฐานข้อมูลจากเครื่องทดสอบ
2. **เปิดไฟล์ `.env.komodo` ส่วนตัวที่สร้างให้ไว้** รหัส DB admin, รหัส DB ของเว็บ และ SESSION_SECRET ถูกสุ่มแล้ว และคัดลอก YouTube key จากไฟล์ local ให้โดยไม่ฝังใน image ไฟล์นี้ถูก ignore และไม่อยู่ใน source zip ให้นำค่าไปวางในช่อง Environment ของ Stack เก็บไฟล์เดิมไว้ใช้ redeploy ไม่ต้องสุ่มใหม่
3. **สร้าง Cloudflare Tunnel** ใน Cloudflare Dashboard เลือก Cloudflare One / Networks / Tunnels หรือ Connectors → สร้าง tunnel ชนิด cloudflared แบบ remotely managed ตั้งชื่อ `deklw-queue` แล้วคัดลอกเฉพาะ token หลัง `--token` ในคำสั่งติดตั้งมาใส่ `CLOUDFLARE_TUNNEL_TOKEN` ใน env ไม่ต้องรันคำสั่งติดตั้ง tunnel ซ้ำบน host
4. **เพิ่ม Published application route / Public hostname** ของ tunnel:

   | ช่อง | ค่า |
   | --- | --- |
   | Hostname | `queue.dekgp.com` |
   | Service type | `HTTP` |
   | Service URL | `web:3000` |
   | URL ที่แอปใช้ (`APP_URL`) | `https://queue.dekgp.com` |

   ชื่อเมนูอาจต่างตามหน้าจอ Cloudflare แต่ปลายทางภายในต้องเป็น `http://web:3000` ไม่ใช่ localhost โดเมนต้องอยู่ใน Cloudflare และ route/DNS ต้องชี้เข้า tunnel นี้
5. **สร้าง Komodo Stack** ตามตารางด้านล่าง กด Save แล้ว Deploy

หากเปลี่ยนโดเมน ให้แก้ทั้ง `APP_URL` และ hostname ของ tunnel ให้ตรงกัน

## ตั้งค่า Stack ใน Komodo

ชื่อ Stack / Project name ใช้ `deklw-queue` และรักษาชื่อเดิมเมื่อ redeploy เพื่อใช้ volume ฐานข้อมูลเดิม

หากเคย deploy ก่อนเปลี่ยนแบรนด์ ให้คง Project name และ volume เดิมไว้เพื่อใช้ฐานข้อมูลเดิม ชื่อแบรนด์หน้าเว็บไม่ขึ้นกับ Project name ส่วนการติดตั้งใหม่ใช้ `deklw-queue` ได้เลย

| รายการ | ค่า |
| --- | --- |
| Server | Linux server ที่มี Periphery และ Docker |
| Compose source | **Git repo** |
| Repo | `siraxuth/deklw-queue` |
| Branch | `main` |
| Run directory | `.` |
| File paths | `compose.yaml` |
| Environment | วางเนื้อหาจาก `.env.komodo` และเติม Tunnel token |
| Extra args | `--build` |
| Auto pull | **ปิด** |
| Auto update | **ปิด** |
| Destroy before deploy | **ปิด** |

Komodo เขียน Environment เป็น env file แล้วส่งให้ Compose เอง ไม่ต้องสร้าง DATABASE_URL ด้วยมือ รหัสผ่านที่มีอักขระพิเศษจะถูก encode ก่อนเชื่อม DB

หากต้องการใช้ไฟล์บนเซิร์ฟเวอร์แทน Git ให้แตก `deklw-queue-source.zip` ไว้ที่ `/opt` แล้วเลือก **Files on the host**, run directory `/opt/deklw-queue` ส่วน File paths, Environment และ Extra args ใช้ค่าเดียวกัน

อย่าวางแค่ compose.yaml ลง UI โดยไม่มี source บนเซิร์ฟเวอร์ เพราะ build ต้องใช้ Dockerfile/package-lock/source และ DB ต้องใช้ไฟล์ init script

## Env ที่ต้องใช้

ตัวอย่างไม่มีรหัสลับอยู่ใน `.env.komodo.example` ถ้าไม่มีไฟล์ส่วนตัวที่สร้างให้ สามารถสร้างใหม่ **ก่อน deploy ครั้งแรก** ด้วย Node.js รุ่น stable ปัจจุบัน:

```bash
npm run deploy:env
# เปลี่ยนโดเมนได้ด้วย:
# npm run deploy:env -- --url=https://queue.example.com
```

คำสั่งนี้สร้าง `.env.komodo` แบบ 0600 และไม่เขียนทับไฟล์เดิม จากนั้นเติม Tunnel token:

```dotenv
APP_URL=https://queue.dekgp.com
APP_ALLOWED_ORIGINS=
POSTGRES_USER=queue_admin
POSTGRES_DB=queue
POSTGRES_PASSWORD=รหัส_admin_ที่สุ่มไว้
QUEUE_DB_USER=queue
QUEUE_DB_PASSWORD=รหัส_app_ที่สุ่มไว้
SESSION_SECRET=รหัส_session_ที่สุ่มไว้
YOUTUBE_API_KEY=key_ที่มีอยู่แล้ว
YOUTUBE_REGION=TH
YOUTUBE_DAILY_BUDGET=9000
YOUTUBE_SEARCH_DAILY_BUDGET=90
CLOUDFLARE_TUNNEL_TOKEN=token_จาก_Cloudflare
TUNNEL_TRANSPORT_PROTOCOL=http2
```

YouTube key เดิมใช้โควตาระดับ Google project ร่วมกับ localhost หากเปิดทดสอบพร้อม production ให้ตั้ง budget ให้เหมาะกับโควตาที่เหลือ ถ้า key จำกัด IP ให้ใส่ IP ขาออกของเซิร์ฟเวอร์ production ใน Google Cloud ด้วย

ไม่ต้องเอา env หรือรหัสลับไปใส่ใน Git / Docker build args เว็บใช้ DB role แยกที่ไม่เป็น superuser และไม่รับรหัส admin หรือ Tunnel token

## หลัง Deploy

- DB เริ่มและสร้าง app role → web สร้าง/ปรับ schema แบบ idempotent → healthcheck ผ่าน → tunnel เริ่ม
- เปิด `https://queue.dekgp.com/api/health` ควรได้ `status: ready`, `youtubeMode: data-api` เมื่อใส่ key แล้ว
- เปิดเว็บบนเครื่องเล่นหลัก ระบบสร้างห้องให้อัตโนมัติ และแสดง QR สำหรับมือถือ ทดลองขอเพลงจากมือถือผ่านโดเมนจริง
- Cloudflare Dashboard ต้องเห็น connector เป็น Healthy เว็บต้องมีอินเทอร์เน็ตออกไป YouTube และ Cloudflare (HTTPS 443 และ tunnel TCP 7844 สำหรับ http2)
- Web ล้างห้องหมดอายุทุก 15 นาทีเอง ไม่ต้องตั้ง cron/systemd timer บน host
- ไม่มี port DB หรือ web ถูก publish ออก host ทางเข้าเป็น tunnel เท่านั้น เว็บจึงอ่าน `CF-Connecting-IP` สำหรับ rate limit ได้ อย่า publish web ออกอินเทอร์เน็ตโดยตรงขณะเปิด TRUST_CLOUDFLARE_PROXY
- SSE คิวสดทำงานผ่าน tunnel ใช้ Cache-Control no-store/no-transform ตามแอป ถ้ามี Cache Everything หรือ Rocket Loader ตั้งเองบนโดเมน ให้ bypass สำหรับแอปนี้

## อัปเดตและข้อมูลถาวร

อัปโหลด source ใหม่ลงโฟลเดอร์เดิม (หรือดึง Git branch เดิม) แล้วกด Deploy เว็บ build ใหม่ได้ทันที รักษา Environment และ Project name เดิมไว้ ฐานข้อมูลอยู่ใน named volume `postgres_data` อย่าลบ volume เมื่อ redeploy

images ใช้ tag เคลื่อนที่ `node:current-slim`, `postgres:latest`, `cloudflare/cloudflared:latest` ไม่ล็อกเลขเวอร์ชัน การปิด Auto pull/Auto update และใช้ pull_policy missing ป้องกัน DB เปลี่ยน major เองตอน deploy source อัปเดต image ภายนอกโดยตั้งใจผ่าน Komodo/Compose หลังตรวจรุ่นใหม่ โดยเฉพาะ PostgreSQL major ใหม่ต้องทำ dump/restore หรือ pg_upgrade ก่อน ไม่ใช่แค่เปลี่ยน image แล้วเริ่ม data directory เก่า

mount DB ที่ `/var/lib/postgresql` รองรับรูปแบบ data directory แยก major ของ PostgreSQL รุ่นปัจจุบัน การเปลี่ยนค่า POSTGRES_PASSWORD/QUEUE_DB_PASSWORD ใน env หลังมี volume แล้วไม่ได้เปลี่ยนรหัสใน DB ให้อัตโนมัติ จึงต้องเก็บ env เดิม

## รันจาก terminal แทน Komodoได้

```bash
docker compose --env-file .env.komodo config --quiet
docker compose --env-file .env.komodo up -d --build
docker compose --env-file .env.komodo ps
docker compose --env-file .env.komodo logs --tail=100 web tunnel
```

ถ้า web ไม่ healthy ให้ดู log ของ web และ db; ถ้า tunnel ตอบ 502 ตรวจ route เป็น `http://web:3000` และ web healthy แล้ว ถ้า 403 ตรวจ APP_URL ให้ตรงโดเมนและ API key/โควตาเมื่อ error มาจาก YouTube

## เอกสารอ้างอิง

- [Komodo Stack / Compose / Environment](https://komo.do/docs/deploy/compose)
- [Cloudflare Tunnel setup](https://developers.cloudflare.com/tunnel/get-started/)
- [Tunnel token และ transport parameters](https://developers.cloudflare.com/tunnel/reference/run-parameters/)
- [Cloudflare client IP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/)
- [PostgreSQL official image: volume, init scripts และ major upgrades](https://hub.docker.com/_/postgres)
