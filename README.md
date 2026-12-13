# DEKLW Queue

Source: [siraxuth/deklw-queue](https://github.com/siraxuth/deklw-queue)

ระบบคิวเพลง YouTube สำหรับโรงเรียนและรถทัวร์ ใช้ Linux server ที่มีอยู่ เปิดเว็บแล้วสร้างห้องอัตโนมัติ ไม่ต้องใช้รหัสโรงเรียน โฮสต์เปิด MV นักเรียนสแกน QR ค้นหาเพลงหรือวางลิงก์ แล้วระบบเล่นตามคิว รองรับภาษาไทย มือถือ คอมพิวเตอร์ และ Light / Dark / System

## เริ่มใช้งาน

ต้องมี Node.js stable รุ่นล่าสุดที่ Next.js รองรับ, npm และ PostgreSQL stable ล่าสุด เซิร์ฟเวอร์ต้องออกอินเทอร์เน็ตไป YouTube ได้

```bash
npm ci
npm run setup
```

คำสั่ง setup สร้าง `.env` แบบอ่านได้เฉพาะเจ้าของและสร้าง SESSION_SECRET ให้อัตโนมัติ หากมี `.env` อยู่แล้วจะไม่เขียนทับ ไม่ต้องตั้งรหัสโรงเรียน หากต้องการค้นหาและเพลงยอดนิยมให้เพิ่ม YouTube API key ตามวิธีด้านล่าง

แก้ `.env`:

- `DATABASE_URL`: ฐานข้อมูล PostgreSQL สำหรับระบบนี้โดยเฉพาะ
- `APP_URL`: URL หลักที่ผู้อื่นเข้าถึงได้ เช่น `https://queue.dekgp.com` ใช้เป็นปลายทาง QR และอนุญาตคำขอจาก origin นี้
- `APP_ALLOWED_ORIGINS`: origin เพิ่มเติมที่อนุญาต คั่นด้วย comma เช่น `http://localhost:3000,http://127.0.0.1:3000` ใช้เฉพาะเมื่อมีหลายทางเข้า เว้นว่างได้
- `YOUTUBE_API_KEY`: เปิดค้นหาเพลง ชาร์ตยอดนิยม และตรวจ metadata ก่อนเข้าคิว เก็บฝั่งเซิร์ฟเวอร์เท่านั้น เว้นว่างได้สำหรับโหมดวางลิงก์ผ่าน oEmbed
- `SESSION_SECRET`: สร้างให้แล้วโดย setup ห้ามเปิดเผย
- `YOUTUBE_DAILY_BUDGET`: เพดานการเรียกตรวจ metadata ต่อวัน ใช้เฉพาะเมื่อใส่ key ค่าเริ่มต้น 9,000 ปรับให้ต่ำกว่าโควตาของ Google project จริง รีเซ็ตตามเวลา Pacific
- `YOUTUBE_SEARCH_DAILY_BUDGET`: เพดานคำขอค้นหาแยกจาก metadata ค่าเริ่มต้น 90 ครั้ง/วัน ตั้งให้ต่ำกว่าโควตาค้นหาจริงของโปรเจกต์
- `YOUTUBE_REGION`: ประเทศที่เครื่องเล่นใช้งาน ค่าเริ่มต้น TH
- `COOKIE_SECURE`: true เมื่อใช้ HTTPS; สำหรับทดสอบ HTTP ภายใน localhost/LAN ให้ใช้ false

สำหรับเครื่องพัฒนา เปลี่ยน `APP_URL=http://localhost:3000` และ `COOKIE_SECURE=false`

```bash
npm run db:migrate
npm run dev
```

เปิด `http://localhost:3000` ระบบจะสร้างหรือกลับเข้าห้องให้อัตโนมัติ กด “รหัสกู้ห้อง” ข้างเลขห้องเพื่อดูหรือคัดลอกเก็บไว้ หน้าโฮสต์จะรับหน้าที่เครื่องเล่นอัตโนมัติ ไม่มีปุ่มเลือกเครื่อง หากเบราว์เซอร์บล็อก autoplay ให้กดเริ่มเล่นในวิดีโอ

## สร้าง YouTube API key

เปิดคู่มือในแอปที่ `/youtube-setup` หรือทำตามนี้:

1. เข้า [Google Cloud Console](https://console.cloud.google.com/projectcreate) สร้างหรือเลือกโปรเจกต์
2. APIs & Services → Library → ค้นหา **YouTube Data API v3** → Enable
3. Credentials → Create credentials → API key ไม่ต้องสร้าง OAuth สำหรับอ่านข้อมูลสาธารณะ
4. Restrict key → API restrictions → เลือก **YouTube Data API v3** เซิร์ฟเวอร์จริงให้จำกัดด้วย public outbound IP ของเซิร์ฟเวอร์ ไม่ใช้ HTTP referrers เพราะคำขอออกจากเซิร์ฟเวอร์ สำหรับ localhost ให้ใช้ IP สาธารณะของอินเทอร์เน็ตที่เครื่องเชื่อมต่อ
5. ใส่ใน `.env` (อย่าใช้ชื่อ NEXT_PUBLIC_ และอย่าส่ง key เข้าแชต):

```dotenv
YOUTUBE_API_KEY=key_ที่สร้าง
YOUTUBE_REGION=TH
YOUTUBE_DAILY_BUDGET=9000
YOUTUBE_SEARCH_DAILY_BUDGET=90
```

6. รีสตาร์ตโปรเซสแอป: development กด Ctrl+C แล้ว `npm run dev`; production ที่ใช้ systemd ใช้ `sudo systemctl restart queue` (ตรวจชื่อ service ที่ติดตั้งจริง) สำหรับ local standalone หยุดโปรเซสเดิมก่อน `npm start` แล้วรีเฟรชห้อง

ดู [คู่มือ credentials ของ YouTube](https://developers.google.com/youtube/data/guides/authentication) และ [ข้อจำกัด API key](https://docs.cloud.google.com/docs/authentication/api-keys) หากพบ 403 ให้ตรวจ API enable, API/IP restrictions และโควตาใน Console หาก key รั่วให้หมุน key ใหม่

### ค้นหาและเพลงแนะนำ

- หน้าขอเพลงที่เข้าผ่าน QR มีค้นหาเพลง ไอคอน ภาพปก ช่อง ความยาว และปุ่มเลือกก่อนยืนยันเข้าคิว หน้าโฮสต์ไม่มีฟอร์มขอเพลง
- ยอดนิยมมาจาก `videos.list(chart=mostPopular,videoCategoryId=10,regionCode=TH)` ของ YouTube ไม่ใช่รายการที่แต่งขึ้นหรือคำแนะนำส่วนบุคคล บางคลิปอาจถูกกรองเพราะข้อจำกัดอายุ/ประเทศ/การฝัง
- แนวเพลงเป็นคำกรองค้นหา (ไทย ป๊อป ร็อก ฮิปฮอป แจ๊ส คลาสสิก Lofi บรรเลง) ไม่ใช่ป้ายแนวเพลงที่ YouTube รับรอง ใช้ `search.list` หมวด Music และ `safeSearch=strict` แล้วตรวจ metadata แบบ batch
- ค้นหาตามช่วงความยาวของ YouTube (short/medium/long) แล้วตรวจเวลาจริงตามเพดานของห้อง เพลงที่ผ่านกฎอยู่บนสุด เพลงไม่ผ่านกฎอยู่กลุ่มล่างพร้อมเหตุผล หมวดเพลงไทยที่ไม่กรอกคำค้นเน้นเพลงเดี่ยว/official MV แทนรวมเพลงยาว
- โฮสต์ปิดสวิตช์ “จำกัดความยาวเพลง” ในตั้งค่าห้องเพื่อรับวิดีโอยาวได้ (`maxMinutes=0` หมายถึงไม่จำกัด) กฎคำต้องห้าม blacklist และห้ามผู้ขอเพิ่มไลฟ์ยังทำงาน เปิดสวิตช์กลับแล้วกำหนด 1–60 นาทีได้
- เปลี่ยนกฎแล้วหน้าผู้ฟังจัดกลุ่มผลที่โหลดอยู่ใหม่ตามกฎล่าสุดทันที โดยไม่ต้องเรียก YouTube ซ้ำ แต่การค้นหาครั้งถัดไปจะดึงช่วงความยาวตามกฎใหม่
- ผลลัพธ์ที่ผิดกฎความยาว คำต้องห้าม หรือ blacklist ของห้องจะแสดงเหตุผลและเลือกไม่ได้ ตรวจซ้ำฝั่งเซิร์ฟเวอร์เมื่อเพิ่มคิว
- แคชข้อมูลสาธารณะ 15 นาทีร่วมทุกห้องและรวมคำขอพร้อมกันในโปรเซส ไม่เก็บรหัสห้อง/ตัวตนผู้ค้นใน discovery cache รีเซ็ตโควตาตามวัน Pacific แยก search กับ metadata
- กดค้นหาเท่านั้นจึงเรียก API ไม่ค้นหาทุกตัวอักษร หนึ่งคำค้นใช้ search 1–3 คำขอตามช่วงเวลาที่ต้องดึง และรวม metadata ในคำขอเดียว ค่าโควตาใน Google Console เป็นหลัก การใช้ทั้งโรงเรียนอาจชนเพดานค้นหาต่อวันแม้ระบบไม่มีค่าบริการเพิ่มเติม ไม่มีการซื้อโควตาหรือบริการเสียเงินอัตโนมัติ
- ไม่มี key จะแสดงคู่มือตั้งค่าและยังวางลิงก์ได้ ไม่แสดงเพลงตัวอย่างเป็นผลลัพธ์จริง เมื่อค้นหาเต็มยังใช้ลิงก์ได้ถ้าโควตาตรวจข้อมูลยังเหลือ

## หน้าจอโฮสต์สำหรับจอใหญ่

หน้าโฮสต์ใช้พื้นที่เต็ม viewport: ซ้าย 60% เป็น MV และตัวควบคุม ขวา 40% แบ่งบน/ล่างเท่ากันเป็น QR ขนาดใหญ่และคิวเพลง ไม่มีฟอร์มขอเพลงหรือ footer ยาว หน้าหลักไม่ต้องเลื่อน หากคิวมากให้เลื่อนเฉพาะรายการในกรอบคิว โฮสต์ยังอนุมัติ ลบ ข้าม และ blacklist ได้ตามเดิม

มือถือแนวตั้งจัดเครื่องเล่นไว้บน แล้ววาง QR/คิวคู่กันด้านล่างให้พอดีจอ การค้นหาและเพิ่มเพลงยังทำใน `/{room}/join` ผ่านการสแกน QR ตามปกติ

## พฤติกรรมที่ทำงานแล้ว

- ทุกคนสร้างห้องได้ เปิดหน้าแรกแล้วสร้าง/กลับห้องล่าสุดอัตโนมัติ ไม่ต้องใส่รหัส หากห้องหมดอายุสร้างใหม่ให้ เครื่องเดิมจำสิทธิ์โฮสต์
- QR ใช้เข้า `/{room}/join` ผู้ฟังไม่ต้องล็อกอิน ไม่เปิดเสียงซ้ำบนมือถือ
- โหมดไม่มี key ตรวจชื่อเพลงและช่องจาก YouTube oEmbed ฝั่งเซิร์ฟเวอร์ ไม่รับ HTML จาก oEmbed มา render ความยาวจะตรวจจากเครื่องเล่นโฮสต์เมื่อเริ่มเล่น หากเกินกฎข้ามทันที หากไม่ทราบความยาวภายใน 15 วินาทีหลังเริ่มเล่นจะข้ามโดยไม่หักสิทธิ์ blacklist อาจมีภาพ/เสียงสั้น ๆ ก่อนข้าม ไม่ดาวน์โหลดหรือแยกเสียง
- FIFO จาก transaction ที่สำเร็จ เพิ่มพร้อมกันไม่เขียนทับกัน มี request ID ป้องกันส่งซ้ำหลังเน็ตหลุด
- ค่าเริ่มต้น: เพลงไม่เกิน 10 นาที, เว้นเพลงเดิม 20 นาที, ขอเพลงทุก 30 วินาที, ค้างได้คนละ 5 เพลง โฮสต์แก้ได้ และเปิดอนุมัติทุกเพลงได้
- Blacklist ตั้งให้เล่นได้อีก N ครั้ง หักครั้งเดียวเมื่อรายการเริ่มเล่นจริง 0 หยุดและบล็อกทันที เพลงที่เริ่มเล่นก่อนตั้ง N>0 เล่นต่อได้และ N ใช้กับครั้งถัดไป
- โฮสต์ลบ ข้าม หยุด เล่น กรอเวลา ปรับเสียง และเปิดเต็มจอได้ ใช้ native controls ของ YouTube ได้ด้วย
- เมื่อมีคิวใหม่ที่ผ่านกฎ/อนุมัติ ระบบเปลี่ยนจาก Lofi มาเปิดเพลงและเริ่มเล่นอัตโนมัติใน IFrame เดิม เมื่อคิวจบกลับไปเพลงสำรอง ป้องกัน pause/ended ของเพลงเก่ารบกวนรายการใหม่ เบราว์เซอร์อาจต้องอนุญาตเสียงครั้งแรก
- เพลงสำรองรองรับคลิปหรือไลฟ์ และรายการหลายลิงก์เล่นวน มีคิวใหม่แทรกแล้วเล่นทันที คลิปสำรองที่เกิด playback error ถูกนำออกเพื่อไม่วนพังซ้ำ
- หน้าโฮสต์เชื่อมต่อเครื่องเล่นอัตโนมัติ เครื่องแรกถือ lease 45 วินาที heartbeat ทุก 10 วินาที หน้าอื่นไม่แย่งเครื่องที่ยังเล่นอยู่ รีเฟรช/ปิดหน้าเดิมปล่อย lease พร้อมตำแหน่งด้วย keepalive และเชื่อมต่อใหม่อัตโนมัติ หากคำขอปล่อยส่งไม่ถึงจะรอ lease หมดอายุ เมื่อเสียการเชื่อมต่อ heartbeat จะพักเครื่องเพื่อกันเสียงซ้ำ การย้ายเครื่องที่ยังถือ lease ทำในตั้งค่าห้องและต้องยืนยันและมีผลเมื่อเครื่องเก่าได้รับสถานะใหม่ เครือข่ายขาดอาจทำให้หยุดไม่พร้อมกันทันที
- บันทึกตำแหน่งประมาณทุก 10 วินาที การกู้คืนอาจย้อนกลับเล็กน้อย เมื่อกลับมาเล่นต้องกดเริ่มหากเบราว์เซอร์บล็อก autoplay
- กด “รหัสกู้ห้อง” ข้างเลขห้องเพื่อดู/คัดลอกรหัส 6 หลัก (เช่น 123 456) แล้วเข้า `/recover` กรอกรหัสเดียว ไม่ต้องจำเลขห้อง ใช้ย้ายสิทธิ์โฮสต์และยกเลิกสิทธิ์เครื่องเก่า รหัสคงเดิมจนห้องหมดอายุ เปิดดูซ้ำได้เฉพาะโฮสต์ เก็บเป็นความลับ
- ห้องเก่าจะได้รหัส 6 หลักเมื่อโฮสต์กดดูครั้งแรก รหัส 12 หลักที่เก็บไว้ยังใช้กู้ได้ รหัสลับแบบเก่ายังกรอกเพียงอย่างเดียวเพื่อกู้ได้ รหัสใหม่เข้ารหัสในฐานข้อมูลด้วย `SESSION_SECRET` ต้องเก็บค่าเดิมข้ามการ deploy เพื่อเปิดดูและกู้รหัสได้
- ห้องอยู่ได้ตราบใดที่โฮสต์กลับมาใช้งานภายใน 7 วัน ผู้ฟังไม่ต่ออายุให้ห้อง ครบเวลาแล้วเข้าถึงไม่ได้ทันที และ cleanup ล้างข้อมูลภายใน 15 นาทีเมื่อเปิด timer

## Deploy บน Komodo แบบไม่ใช้ CI

ใช้ [compose.yaml](compose.yaml) กับ [Dockerfile](Dockerfile) เพื่อ build บน server และเปิด **db + web + Cloudflare Tunnel** ใน Stack เดียว มี migration/cleanup อัตโนมัติและ DB volume ถาวร ไม่ต้องใช้ GitHub Actions หรือ image registry

1. Komodo เลือก Git repo `siraxuth/deklw-queue`, branch `main`, run directory `.`
2. วาง Environment จากไฟล์ส่วนตัว `.env.komodo` ที่สร้างให้ (หรือ `npm run deploy:env` ก่อน deploy ครั้งแรก)
3. เติม `CLOUDFLARE_TUNNEL_TOKEN` และตั้ง hostname `queue.dekgp.com` → HTTP `web:3000` ใน Cloudflare
4. Komodo Stack: run directory ที่มี compose.yaml, file paths `compose.yaml`, extra args `--build`, ปิด Auto pull/Auto update/Destroy before deploy แล้วกด Deploy

ดู [คู่มือ Komodo แบบครบขั้นตอน](deploy/KOMODO.md) และ [.env.komodo.example](.env.komodo.example) เว็บใช้ DB role แยกจาก admin และไม่มี port เว็บ/DB เปิดออก host โดยตรง ตัวสร้าง env ไม่เขียนทับรหัสเดิม

## ติดตั้ง Linux production

1. เตรียม DNS `queue.dekgp.com` ชี้ไปเซิร์ฟเวอร์ และ HTTPS certificate ใช้ Certbot/Let's Encrypt ได้
2. สร้าง Linux user `queue` และฐานข้อมูล PostgreSQL เฉพาะแอป ให้สิทธิ์เฉพาะฐานข้อมูลนี้ โค้ดอยู่ `/srv/deklw-queue` ตั้ง `.env` ให้ user นี้อ่านได้เท่านั้น
3. ติดตั้งและตรวจโค้ด:

```bash
npm ci
npm run db:migrate
npm run check
```

คำสั่ง build จัดไฟล์ static และฟอนต์ไว้ใน standalone ให้อัตโนมัติ ทดลอง production ในเครื่องด้วย `npm start` ได้ ตัวเริ่มอ่าน `.env` และ bind ที่ 127.0.0.1 ถ้าต้องการ interface อื่นให้ตั้ง `QUEUE_BIND_HOST`

4. แก้ path Node/npm ใน `deploy/*.service` ให้ตรงเครื่อง คัดลอก service และ timer ไป `/etc/systemd/system/` แล้วเปิด `queue.service` และ `queue-cleanup.timer`
5. ใส่ `deploy/nginx.conf` ใน nginx ปรับ certificate paths ตรวจด้วย `nginx -t` ก่อน reload ห้ามเปิดพอร์ต Node 3000 หรือ PostgreSQL สู่สาธารณะ reverse proxy ต้องเขียนทับ X-Real-IP ตามตัวอย่าง
6. ตรวจ `/api/health`: 200 ready เมื่อฐานข้อมูล APP_URL และ SESSION_SECRET พร้อม พร้อมระบุ youtubeMode=keyless หรือ data-api; ไม่ต้องมี key ถึงจะพร้อม endpoint นี้ไม่ตรวจสถานะ YouTube ภายนอก ต้องทดลองเพลงจริงเพิ่ม
7. ตรวจหน้าโฮสต์จากคอม และสแกนจากโทรศัพท์จริง ทดลองฟังเสียงและกรอ MV

สำหรับ 1,000 ผู้เชื่อมต่อ nginx ต้องมี `worker_connections` อย่างน้อย 8192 และ file descriptor limit เพียงพอ เพราะแต่ละผู้ใช้มีทั้ง client socket และ upstream socket ตัวอย่าง systemd ตั้ง `LimitNOFILE=16384` ให้แอปแล้ว ปรับ limit ของ nginx ตาม distribution ด้วย

ใช้ SSE โดยปิด proxy buffering และ timeout อย่างน้อย 75 วินาที มี heartbeat 20 วินาที PostgreSQL LISTEN/NOTIFY แจ้งแต่ละ Node process และอ่าน snapshot ใหม่ หาก event หลุดจะรีเฟรชอย่างน้อยทุก 15 วินาที

### Deploy และ rollback

เก็บ source + lockfile ของรุ่นที่ผ่านตรวจ Build release ใหม่แยก directory ก่อนสลับ service ไป release นั้นและ restart ตรวจ health กับการเข้าห้อง หากผิดปกติสลับกลับ release เดิม Schema ปัจจุบันเป็น additive และ migration รันซ้ำได้ อย่าอัปเดต PostgreSQL major แบบอัตโนมัติ

### ข้อมูลและการลบ

ตาราง `queue_rooms` เก็บคิว กฎ ประวัติ blacklist และ hash ของรหัสลับ `queue_video_cache` ผูกด้วย foreign key cascade ตาราง `queue_limits` เก็บ hash ของตัวนับชั่วคราวและ `queue_api_budget` เก็บยอดเรียกรายวัน ไม่มีชื่อจริงของนักเรียน

ห้ามนำข้อมูลห้องไป backup ระยะยาว ไม่เปิด log request body/cookie/SQL parameters การรับประกันลบทั้งหมดภายในนโยบายนี้ต้อง **ยกเว้นฐานข้อมูลคิวจาก snapshot, WAL archive, VM backup และ database backup ของผู้ให้บริการ** มิฉะนั้นสำเนาที่อยู่นอกแอปจะยังคงอยู่ตาม retention ของผู้ให้บริการ คง backup เฉพาะ source, migration และ system configuration ที่ไม่มีข้อมูลห้อง

ผู้ดูแลตรวจ timer ด้วย `systemctl list-timers` และสั่ง `npm run db:cleanup` เองได้ stdout แสดงเฉพาะจำนวนห้องที่ลบ

## ฟรีและขอบเขต YouTube

ไม่มีบริการเสียเงิน ไม่มี AI เสียเงิน ไม่มีการสมัครสมาชิก และไม่มี automatic paid fallback โหมดเริ่มต้นไม่ใช้ API key จึงไม่ใช้โควตา YouTube Data API แต่ oEmbed และ IFrame ยังพึ่งอินเทอร์เน็ตและ YouTube อาจจำกัดคำขอหรือปฏิเสธวิดีโอได้ แคชข้อมูลเฉพาะห้อง 6 ชั่วโมง หากดึงชื่อจาก YouTube ไม่ได้จะยังไม่รับเพลงนั้น ไม่สร้างชื่อหรือข้อมูลความยาวปลอม

**ข้อจำกัดโหมดไม่มี key:** oEmbed ไม่มี duration, age rating หรือข้อมูลภูมิภาคครบถ้วน จึงตรวจเรตเพลงล่วงหน้าไม่ได้ YouTube จะบังคับข้อจำกัดการเล่นของตนเอง โฮสต์ยังลบ/blacklist และเปิดโหมดอนุมัติได้ เพลงยาวจะถูกข้ามเมื่อเครื่องโฮสต์ตรวจพบหลังเริ่มเล่น เพลงสำรองที่โฮสต์เลือกอาจไม่ทราบความยาว ให้ใช้ native controls ของ YouTube เมื่อตัวเลื่อนของแอปยังไม่พร้อม

หากใส่ key ภายหลัง จะใช้ Data API ตรวจความยาว เรตอายุ และการฝังก่อนเข้าคิว ภายใน budget ที่ตั้งไว้ เมื่อโควตาหมดจะไม่สลับลงโหมดตรวจที่อ่อนกว่าโดยเงียบ ๆ ให้เว้น key เพื่อเลือกโหมดไม่มี key อย่างชัดเจน

โดเมน เซิร์ฟเวอร์ ไฟ อินเทอร์เน็ต และข้อจำกัด/โฆษณาของ YouTube ยังเป็นต้นทุนหรือเงื่อนไขภายนอก ระบบไม่รับรองว่าทุกวิดีโอจะเปิดได้ทุกเครื่องทุกเวลา ไม่รองรับการดาวน์โหลด ออฟไลน์ การซ่อน player เล่นเสียง หรือปิดโฆษณา ตัวกรองจาก metadata ไม่รู้เนื้อหาทั้งเพลง หากต้องคุมเข้มให้เปิดอนุมัติทุกเพลง

## API โดยย่อ

ทุก POST ต้องมี Origin ตรง APP_URL หรือรายการ APP_ALLOWED_ORIGINS ที่ตั้งไว้อย่างชัดเจน และ JSON body ไม่เกิน 16 KiB Cookie เป็น HttpOnly + SameSite=Lax และ Secure เมื่อ production

| Endpoint                     | หน้าที่                                                   |
| ---------------------------- | ------------------------------------------------------ |
| `GET /api/rooms`             | ห้องล่าสุดที่ยังมีสิทธิ์โฮสต์                                     |
| `POST /api/rooms`            | `{action:"create"}` หรือ `{action:"recover",room,code}` |
| `GET /api/rooms/{id}`        | public snapshot พร้อม host flag จาก session             |
| `POST /api/rooms/{id}`       | preview/enqueue หรือคำสั่งโฮสต์                            |
| `GET /api/rooms/{id}/events` | SSE snapshot พร้อม version                              |
| `GET /api/health`            | สถานะฐานข้อมูลและ configuration                          |

คำสั่งผู้ฟัง: `preview` + url, `enqueue` + url + requestId UUID
คำสั่งโฮสต์: `rules`, `approve`, `remove`, `blacklist`, `unban`, `fallback`, `claim`, `heartbeat`, `touch`, `started`, `duration`, `ended`, `failed`, `pause`, `seek`, `skip` รูปแบบ typed/validated อยู่ `src/lib/server/actions.ts`

## ตรวจสอบและวัดสมรรถนะ

```bash
npm run check
TEST_DATABASE_URL=postgresql://.../queue_test npm test
```

ทดสอบ PostgreSQL integration เฉพาะฐานทดสอบ คำสั่งสร้างตารางและลบเฉพาะแถว test UUID ไม่ใช้กับ production โปรเจกต์ไม่มี workflow CI อัตโนมัติ ให้รัน checks ในเครื่องก่อน push หรือ deploy

`npm run test:load` เปิด 50 SSE connections ต่อ room ID ต้องตั้ง LOAD_TEST_URL และ LOAD_TEST_ROOMS เป็นห้องทดสอบ 20 ห้อง ถ้าต้องการวัด latency ส่ง LOAD_TEST_HOST_COOKIE ของโฮสต์ห้องแรก ทดสอบจะเปลี่ยนชื่อห้องแรกเป็น Load probe timestamp จึงห้ามใช้ห้องใช้งานจริง ผลรายงานจำนวนเปิดสำเร็จและ latency p95 ของห้องแรก CPU/RAM ต้องวัดด้วยเครื่องมือระบบประกอบ

เป้าหมาย 1,000 connections และ delivery p95 <=2 วินาทีต้องตรวจบน Linux server จริง ตัวเลขบนเครื่องพัฒนาไม่ใช่การรับรองกำลัง production Safari/iOS และ YouTube จริงต้องทดสอบบนอุปกรณ์จริง

ดู `VERIFICATION.md` สำหรับผลตรวจของชุด source ที่ส่งมอบ และ `AGENTS.md` สำหรับกฎ CI, latest dependencies, Base UI และข้อห้าม letter spacing

## ทดลองจากมือถือผ่าน Wi-Fi เดียวกัน

ตั้ง APP_URL เป็น IP LAN ของคอม เช่น `http://192.168.1.50:3000`, QUEUE_BIND_HOST=0.0.0.0, COOKIE_SECURE=false และ APP_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000 จากนั้น restart แอป

โฮสต์เปิด localhost ต่อได้ QR และลิงก์แชร์ใช้ APP_URL จากเซิร์ฟเวอร์เสมอ จึงพามือถือไปที่ `http://<IPคอม>:3000/<room>/join` โดยไม่มีสิทธิ์โฮสต์ ไม่ต้องเปิดพอร์ตที่ router เพื่อทดสอบภายใน LAN หาก IP คอมเปลี่ยนให้แก้ APP_URL แล้ว restart ส่วน production ใช้ HTTPS และตั้งค่าโดเมนจริง

การสร้าง UUID ของผู้ขอเพลงใช้ getRandomValues เมื่อ randomUUID ไม่พร้อม เพื่อรองรับ HTTP ที่เป็น IP LAN ซึ่งไม่ได้เป็น secure context
