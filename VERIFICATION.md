# รหัสกู้ห้องสั้น 6 หลัก

- รหัสใหม่เป็นเลข 6 หลัก แสดงเป็นกลุ่ม 3+3 รวมเลขศูนย์นำหน้า ใช้ช่องกู้ห้องเดิมช่องเดียว
- ห้องที่มีรหัส 12 หลักเปลี่ยนเป็น 6 หลักเมื่อโฮสต์กดดู โดยเก็บ digest ของรหัสเดิมเป็น alias; ทั้งรหัสเก่าและใหม่ยังกู้ได้ รหัสลับแบบเก่ายังใช้งานได้
- ใช้ unique index และ retry เมื่อสุ่มชนกัน คงการจำกัดจำนวนลองกู้เดิมและการเข้ารหัส ไม่เปิดเผยรหัสใน public snapshots
- `npm run check` ผ่าน rules/typecheck/lint/tests/build (34 tests: ผ่าน 33 ข้าม HTTP 1) จากนั้น HTTP integration แยกผ่านบน build ใหม่ ครอบคลุมสร้างรหัส 6 หลัก, การกู้ด้วยรหัสสั้น, legacy และ migration จากรหัส 12 หลักที่มีศูนย์นำหน้า พร้อมยืนยันว่ารหัสเดิมยังใช้ได้
- localhost เปิดด้วย build ใหม่ หน้า /recover ตอบ 200; ไม่ได้ตรวจภาพ UI ในเบราว์เซอร์รอบนี้

# กู้ห้องด้วยรหัสเดียว

- หน้ากู้ห้องเหลือช่องรหัสเดียว รองรับตัวเลข 12 หลักแบบเว้นวรรค/ขีด และรหัสเก่าโดยไม่ต้องกรอก room ID
- ปุ่ม “รหัสกู้ห้อง” ข้างเลขห้องสำหรับโฮสต์ เปิดดู/คัดลอก/ดาวน์โหลดรหัสเดิมได้หลังโหลดหน้าใหม่ ปุ่มยังเข้าถึงได้บนมือถือ
- ห้องเก่าสร้างรหัสตัวเลขเมื่อโฮสต์กดดูครั้งแรก โดยเก็บรหัสลับเก่าให้ใช้ต่อได้ ข้อมูลกู้ใหม่เก็บด้วย AES-256-GCM และ keyed digest จาก SESSION_SECRET ไม่มีใน public room snapshots
- `npm run check` ผ่าน rules/typecheck/lint/production build และ 34 tests: ผ่าน 33 ข้าม HTTP 1; รัน HTTP integration แยกบนเซิร์ฟเวอร์ทดสอบสำเร็จ ครอบคลุม owner-only reveal, รหัสเดิมเมื่อเปิดซ้ำ, one-code recovery, ยกเลิกสิทธิ์เครื่องเก่า, migration ห้องเก่าและ legacy recovery, expiry และ public snapshot ไม่รั่วรหัส
- ไม่ได้ยืนยัน layout ผ่านเบราว์เซอร์ในรอบนี้; ตรวจ source และ HTTP integration แล้ว Localhost ยังคงเปิดไว้สำหรับทดสอบ

# เปลี่ยนแบรนด์เป็น DEKLW และเตรียม public repository (ล่าสุด)

- เปลี่ยน UI/header/footer/metadata, ชื่อ package+lockfile, ไฟล์กู้ห้อง, Compose project/image, systemd paths และเอกสารเป็น DEKLW / deklw-queue
- ย้ายโฟลเดอร์ source เป็น outputs/deklw-queue โดยคงฐานข้อมูลและ private env เดิมไว้ ผู้ใช้ยืนยันให้คง hostname queue.dekgp.com
- `npm run check` ผ่าน 33 กรณี ผ่าน 32 ข้าม HTTP integration 1 รวม typecheck/lint/production build และ PostgreSQL integration
- HTTP smoke หลัง build: หน้า /, /dd953e5e9ed9, /dd953e5e9ed9/join และ /youtube-setup ตอบ 200 และ title เป็น DEKLW Queue ห้องเดิมยังเข้าถึงได้
- ตรวจ source ทุกไฟล์: ไม่เหลือชื่อแบรนด์เก่า ยกเว้น hostname ที่ผู้ใช้ขอคงไว้ Compose config ผ่านหลังเปลี่ยนชื่อ image/project
- นำ workflow CI อัตโนมัติออกตามความต้องการ deploy โดยไม่ใช้ CI; checks ยังรันในเครื่อง และ Komodo clone public repo/build โดยตรง
- Repo ที่ผู้ใช้ระบุ: https://github.com/siraxuth/deklw-queue, branch main

# Komodo Compose: db / web / tunnel

- เพิ่ม Dockerfile แบบ multi-stage, compose.yaml 3 services, env template, ตัวสร้าง env ส่วนตัว และคู่มือ deploy โดยไม่ใช้ CI/registry
- สร้าง `.env.komodo` จริงแบบ 0600 พร้อมรหัส admin/app/session แบบสุ่ม และ YouTube key จากไฟล์ local; ไม่พิมพ์ค่าและไม่ใส่ใน Git/archive เหลือ Tunnel token ให้เจ้าของบัญชีเติม
- Docker Compose config ผ่านด้วย token placeholder สำหรับ validation เท่านั้น: ยืนยัน 3 services, ไม่มี published web/DB ports, DB app role แยกจาก admin, volume mount และปฏิเสธรหัสว่าง; bash -n ของ init script ผ่าน
- `npm run check` ผ่าน: rules/typecheck/lint/tests/build; 33 กรณี ผ่าน 32 ข้าม HTTP integration 1
- Runtime smoke ใช้ไฟล์ standalone ที่จัดรูปแบบเหมือน Docker image และ PostgreSQL จริงในฐานข้อมูลชั่วคราวของการทดสอบ ทดสอบ SQL role bootstrap จาก init script แล้วตรวจ rolsuper/rolcreatedb/rolcreaterole เป็น false
- ตรวจรหัส DB ที่มีอักขระพิเศษรวม `%`, quote, @ และช่องว่าง เชื่อมต่อจริงได้ สร้าง schema บน DB ว่างได้ และเริ่มครั้งที่สองยังสำเร็จ
- Runtime restart ยังได้ห้อง/สิทธิ์ host เดิมเมื่อใช้ SESSION_SECRET เดิม, canonical QR เป็น HTTPS, ล้างห้องหมดอายุและ FK cache cascade, icon/CSS static และ SSE ตอบสำเร็จ ล้าง DB/role ที่สร้างทดสอบแล้ว
- ทดสอบ trusted Cloudflare IP mode: ใช้ CF-Connecting-IP, ไม่ใช้ x-real-ip ที่ส่งแทรก, รองรับ IPv4/IPv6 และกรณี header หาย/ผิดรูปแบบ
- Docker CLI/Compose มีในเครื่อง แต่ Docker daemon socket ไม่มี จึงยังไม่ได้ build/run Docker image จริงหรือเปิด Cloudflare Tunnel/Komodo จริง ไม่มี Tunnel token และไม่ได้แก้ DNS หรือ deploy ออกสาธารณะ
- ไฟล์ runtime หลังปรับ HOSTNAME สำหรับ isolated smoke ผ่าน node --check และ smoke จริง ค่าใน Compose ยังคง bind 0.0.0.0 ภายใน container โดยไม่ publish port

# ความยาวไม่จำกัด ผลค้นหาตามกฎ และเริ่มคิวต่อจาก Lofi

- โฮสต์เปิด/ปิดสวิตช์จำกัดความยาวได้ ค่า `maxMinutes=0` หมายถึงไม่จำกัด VOD โดยยังคัดกรองไลฟ์ คำต้องห้าม และ blacklist ตามเดิม เปิดกลับมากำหนด 1–60 นาทีได้
- ค้นหาใน short/medium/long ตามช่วงที่กฎห้องรับ แล้วตรวจวินาทีจริงอีกครั้ง คัดผลผ่านกฎไว้ก่อน แสดงผลไม่ผ่านเป็นกลุ่มล่างพร้อมเหตุผล หมวดไทยเริ่มด้วยเพลงเดี่ยว/official MV และลดชุดรวมเพลงยาว
- แคชผู้สมัครเพลงร่วมกันตาม duration bands ทุกห้อง จากนั้นจัดกลุ่มตามกฎ/blacklist จริงของแต่ละห้อง เปลี่ยนกฎแล้วผลที่โหลดในหน้าผู้ฟังจัดกลุ่มใหม่ทันทีโดยไม่เผาโควตาซ้ำ
- การเปลี่ยนวิดีโอใช้ `loadVideoById` ใน IFrame เดิม ไม่สั่ง play ซ้ำทันทีหลัง load และไม่รับ pause/ended ก่อน entry ใหม่เริ่มเล่นจริง pause notification มี currentKey ป้องกันเหตุการณ์เก่าไปหยุดเพลงใหม่
- `npm run check` ผ่าน rules/typecheck/lint/tests/production build: 31 กรณี, ผ่าน 30, ข้าม HTTP integration 1; หลังเพิ่ม HTTP scenarios รันแยกผ่านและ lint ซ้ำผ่าน
- API จริง: ค้นหาหมวดไทยในห้อง 10 นาทีได้ 40 รายการ ผ่าน 39 ไม่ผ่าน 1; 8 รายการแรกยาว 152–238 วินาที ทุกผลที่เลือกได้อยู่ในเพดาน ไม่ได้ใช้ข้อมูลตัวอย่าง
- HTTP integration เพิ่มทดสอบสัญญาณ pause ของ Lofi เก่าไม่กระทบเพลงใหม่, เซฟ unlimited และโหลดกลับยังเป็น 0, รับวิดีโอ fixture 2 ชั่วโมงได้ และเปิดเพดาน 10 นาทีอีกครั้งเอาคลิปยาวออกตามกฎ
- HTTP smoke แยกห้องทดสอบ ใช้ metadata ของ YouTube จริง: ตั้ง Lofi Live → พัก Lofi → เพิ่ม VOD ใหม่แล้ว paused=false → ส่ง pause key เก่าถูกละเลย → ended เพลงแล้วกลับ Lofi ที่ paused=false ล้างห้องของการทดสอบหลังจบ
- Unit/integration boundaries ครอบคลุม 600 วินาทีผ่าน/601 ไม่ผ่าน, unlimited ยังบล็อก live/words/bans, ค้นหา short+medium แบบ batch, แชร์ cache ระหว่างเพดาน 5/10 นาที และยังส่งผลบางส่วนได้หากช่วงหนึ่งของ upstream ล้มเหลว
- เครื่องมือเบราว์เซอร์แจ้ง Local browser access is unavailable for this chat ระหว่างตรวจรอบนี้ จึงยังไม่ได้ยืนยันเสียงเล่นอัตโนมัติในเบราว์เซอร์จริงหลังการแก้ล่าสุด ผล browser ของ layout และ Lofi จริงก่อนหน้านี้อยู่ด้านล่าง นโยบาย autoplay อาจต้องกดเริ่มเสียงครั้งแรก

# หน้าโฮสต์เต็มจอ 60/40

- ซ้าย 60% เป็น MV และตัวควบคุม ขวา 40% เป็น QR ขนาดใหญ่ครึ่งบนกับคิวครึ่งล่าง ถอด SongRequest ออกจากโฮสต์ เหลือเฉพาะหน้าที่สแกน QR เข้าไป
- ตัดสรุปกฎ เพลงสำรอง และ footer ยาวจากจอแสดงผล การตั้งค่าและ moderation เดิมยังใช้งานได้
- `npm run check` ผ่าน: rules/typecheck/lint/tests/build; 28 กรณี ผ่าน 27 ข้าม HTTP integration 1 (รอบนี้เปลี่ยน layout ไม่มี backend change) หลังแก้ selector metadata รัน rules/build เพิ่มผ่าน
- Browser ตั้ง viewport 1920×1080 และ 1366×768 บนโฮสต์จริง ด้วย zoom ของแท็บ 110% ได้ CSS viewport 1745×982 และ 1242×698: scrollWidth/Height ของหน้าเท่ากับ viewport ไม่มี page overflow สัดส่วนคอลัมน์ 3:2 และความสูง QR/queue เท่ากัน
- QR มีขนาด 330×330 CSS px ในจอใหญ่ แยก quiet zone สีขาว เห็น MV และคิวครบ ไม่มีฟอร์มค้นหาในหน้าโฮสต์
- ห้อง fixture แยก 40 เพลง ที่ CSS viewport 1366×768: list clientHeight 197 / scrollHeight 3619, scroll ในคิวไป 590 px แล้ว page scroll ยัง 0 และ QR อยู่ตำแหน่งเดิม ล้างห้องทดสอบแล้ว ไม่แก้คิวห้องผู้ใช้
- มือถือแนวตั้ง 390×844 (แท็บ host zoom 110%): หน้าไม่ล้น, player สูง 253 px, QR/queue อยู่คู่กันใต้เครื่องเล่น ตัวควบคุมเล่น/ข้ามยังเข้าถึงได้
- หน้าผู้ฟังผ่าน LAN URL ยังมี search input, ไม่ได้รับ host-screen layout และไม่มี horizontal overflow ตรวจธีมสว่าง/มืดผ่าน DOM ของหน้าทดสอบด้วย
- ยังไม่ได้สแกนด้วยโทรศัพท์จริงหรือวัดระยะสแกนหน้าโทรทัศน์

# โฮสต์เชื่อมต่อเครื่องเล่นอัตโนมัติ

- นำปุ่มเลือกเครื่องเล่นออก หน้าโฮสต์ขอ lease อัตโนมัติแบบไม่บังคับย้ายเครื่อง หน้า join ไม่ขอ lease
- Browser ยืนยันว่าเปิดหน้าแล้วเห็นเครื่องเล่นของห้องโดยไม่กดปุ่มเลือกเครื่อง เปิดอีกแท็บแล้วแสดงว่ามีเครื่องอื่นเล่นและไม่มี IFrame ซ้ำ ปิดแท็บที่สองแล้วรีเฟรชแท็บหลักกลับมาเชื่อมต่อเองและรักษาตำแหน่งเดิมได้
- pagehide/cleanup ส่ง release ด้วย fetch keepalive บันทึกตำแหน่งเฉพาะ device/currentKey ที่ตรงกัน หาก network ส่งไม่ถึงยังมี lease expiry 45 วินาทีและ retry 5 วินาที
- ย้ายเครื่องที่ยังใช้งานต้องยืนยันในตั้งค่าห้อง ไม่มี automatic forced takeover
- `npm run check` ผ่านครบ รวม PostgreSQL; หลังปรับการรักษาตำแหน่งรัน typecheck/lint/build ซ้ำผ่าน HTTP integration รันแยกครอบคลุม guest ปล่อย lease ไม่ได้, device ผิดถูกปฏิเสธ, ปล่อยแล้วเครื่องใหม่ claim ได้ และคำขอปล่อยจากเครื่องเก่าไม่กระทบเครื่องใหม่
- บันทึก Lofi Live ใหม่ลงห้องทดสอบจริงแล้ว เปิดเล่นที่คิวว่างสำเร็จ: YouTube IFrame แสดงภาพ Lofi Girl, สถานะ Live และปุ่ม Pause video ไม่ใช่เพียง metadata หรือภาพตัวอย่าง
- Autoplay ที่มีเสียงยังขึ้นกับนโยบายเบราว์เซอร์ เมื่อถูกบล็อกใช้ปุ่มเริ่มเล่นของตัววิดีโอได้ ไม่ต้องเลือกเครื่องเล่นอีก

# เพิ่มค้นหาเพลง เพลงยอดนิยม และ YouTube API

ตรวจ 13 ธันวาคม 2026 ในเครื่องพัฒนา เพิ่ม API key จริงใน `.env` ที่ถูก ignore และ chmod 0600 ไม่ใส่ใน source หรือ archive

- `npm run check` ผ่าน: rules, typecheck, lint, tests และ production build; 28 กรณี, ผ่าน 27, ข้าม HTTP integration 1 ซึ่งรันแยกกับเซิร์ฟเวอร์ทดสอบ
- PostgreSQL integration ผ่าน รวม concurrent writes, row locking, idempotency และ expiry
- HTTP keyless integration ผ่านแยกบน loopback 3001 ทดสอบห้องของตัวเองและล้างหลังจบ รวม discovery เมื่อไม่มี key, invalid query และ Origin guard
- YouTube จริงตอบ HTTP 200 สำหรับการค้นหา ชาร์ตเพลงยอดนิยมประเทศไทย และ metadata; API key ไม่ถูกส่งให้ browser
- Browser ตรวจ search ชื่อเพลง/ศิลปิน, เลือกแนวป๊อปแล้วค้นหา, ภาพปก/ไอคอน/ความยาว, เลือกก่อนยืนยัน และส่งเพลงผ่าน LAN URL เข้าห้องโฮสต์สำเร็จ
- เปิด MV เพลงจากผลยอดนิยมใน YouTube IFrame จริงได้ เห็นเวลาขยับและปุ่ม Pause, กรอจาก slider และหยุดชั่วคราวได้
- หน้าขอเพลงผ่าน LAN ตรวจ viewport 390px: client width และ scroll width เท่ากัน 375px ไม่มี horizontal overflow ตรวจทั้ง light/dark ผ่านหน้าห้องโฮสต์และผู้ฟัง ไม่ได้ใช้โทรศัพท์จริง
- ทดสอบ API boundary แบบ mock เพิ่ม: batching, strict safe search, cache hit/coalescing, แยก search budget, exhausted quota ไม่เรียก upstream, input validation และกรองคลิปที่ฝังไม่ได้
- แก้ oEmbed แบบ HTML-only ของไลฟ์: อ่านเฉพาะชื่อจาก iframe ของ YouTube ที่ตรง video ID ไม่ render HTML ทดสอบ Unicode/entities และปฏิเสธ host/ID ปลอม
- รองรับไลฟ์จริงที่ `uploadStatus=uploaded` เมื่อ API รายงาน live/public/embeddable โดยยังปฏิเสธสถานะ failed/rejected และ VOD ที่ยัง uploaded มี regression test
- ตรวจพบ Lofi preset เก่าจบการถ่ายทอดแล้วจาก liveStreamingDetails จึงเปลี่ยนเป็นไลฟ์ใหม่ในช่อง Lofi Girl ที่ API รายงาน live; การถ่ายทอดอาจจบหรือเปลี่ยนลิงก์ในอนาคต

แนวเพลงใช้ keyword ของการค้นหา ไม่ใช่ป้ายแนวที่ YouTube รับรอง ชาร์ตเป็น mostPopular หมวด Music ตามประเทศ ไม่ใช่คำแนะนำส่วนตัว SafeSearch/age restriction ไม่รับรองเนื้อเพลงและภาพทุกคลิป ระบบแคช discovery 15 นาทีและจำกัดโควตาค้นหา/metadata แยกกัน ไม่มีการซื้อโควตาหรือบริการเสียเงินอัตโนมัติ

รายการตรวจรุ่นก่อนเก็บไว้ด้านล่างเพื่ออ้างอิง ผลล่าสุดให้ยึดส่วนนี้

# การปรับโหมดไม่มี API key และรหัสโรงเรียน

เวอร์ชันปัจจุบันเปิดหน้าแรกแล้วสร้าง/กลับห้องอัตโนมัติ ใช้ YouTube oEmbed แบบไม่ต้องมี key และยังใช้ IFrame ตัวจริง ความยาวตรวจจากเครื่องเล่นโฮสต์เมื่อเริ่มเล่น ตรวจเรตล่วงหน้าไม่ได้ และอาจเล่นช่วงสั้นก่อนข้ามคลิปยาว รหัสกู้ห้องและสิทธิ์โฮสต์ยังอยู่

ผลตรวจเพิ่มเติมของการปรับนี้บันทึกท้ายไฟล์ ส่วนด้านล่างเป็นผล baseline ก่อนการปรับ ไม่ใช่ผลทดสอบใหม่ของโหมด keyless

# ผลตรวจ DEKLW Queue

ตรวจเมื่อ 13 ธันวาคม 2026 (Asia/Bangkok) เป็นผลในสภาพแวดล้อมพัฒนา ไม่ใช่การ deploy หรือรับรองเครือข่ายโรงเรียน

## ตรวจโค้ดและ build

- `npm ci` ผ่าน: ติดตั้งซ้ำจาก lockfile ได้โดยไม่ใช้ force หรือ legacy-peer-deps
- `npm run check:rules` ผ่าน: manifest ใช้ latest, dependencies หลักเป็น stable, Tailwind v4, ไม่มี Radix UI และไม่มี tracking/letter-spacing ใน source
- `npm run typecheck` ผ่าน
- `npm run lint` ผ่าน
- `npm test` รอบส่งมอบ: 15 ผ่าน, 2 integration ข้ามเมื่อไม่ได้ระบุ test environment ไม่มีกรณีล้มเหลว
- `npm run build` ผ่าน พร้อม standalone server, static assets และฟอนต์ที่จัดเก็บเอง
- PostgreSQL integration รันแยกผ่าน: 30 concurrent queue writes, 50 concurrent shared reads, idempotency, LISTEN/NOTIFY, guest ไม่ต่ออายุ และห้องหมดอายุถูกปฏิเสธ
- HTTP integration รันแยกผ่านทั้ง dev และ production build: รหัสโรงเรียน สิทธิ์ host/guest, Origin guard, metadata ใช้งานไม่ได้, เพิ่มเพลงซ้ำ, SSE, player lease, blacklist allowance, seek, recovery และ expiry
- YouTube Data API boundary ทดสอบด้วย mocked upstream response ครอบคลุม duration, age restriction, embedding, region, malformed payload, 403 และ budget exhausted ไม่ได้ใช้ Google API key จริง

## Browser และ YouTube จริง

ตรวจผ่าน in-app browser บน desktop และ viewport มือถือ 390px:

- สร้างห้องจากรหัสโรงเรียน แสดงรหัสกู้และ QR
- บันทึกชื่อห้องและสวิตช์อนุมัติเพลง ค่ากลับมาจากเซิร์ฟเวอร์ถูกต้อง
- หน้าขอเพลง ตรวจ preview จากข้อมูล fixture ในฐานทดสอบ เพิ่มคิว และอนุมัติจากหน้าโฮสต์
- โหลด YouTube IFrame จริงและเล่นวิดีโอตัวอย่างของ Google for Developers `M7lc1UVf-VE` ได้ สังเกตภาพวิดีโอและเวลาที่เดินจริง ไม่ใช่ภาพ mock player
- ปุ่มหยุดของแอปเปลี่ยนสถานะ player เป็น pause
- แถบกรอของแอปสั่งให้ตัวเล่น YouTube กลับไปเวลา 0 ได้ ตรวจพบเวลาใน native YouTube player เปลี่ยนตรงกัน
- Light และ Dark แสดงผลได้ ไม่มี browser console error ในช่วงที่ตรวจ
- หน้า join บน viewport มือถือใช้งานได้ ไม่มีความกว้างเอกสารเกิน viewport ในจุดที่ตรวจ

ยังไม่ได้ตรวจการได้ยินเสียงผ่านลำโพงจริง Safari, iPhone, Android จริง หรือการตัดต่ออินเทอร์เน็ตบนรถทัวร์ การทดสอบ player ใช้ metadata fixture จึงไม่ได้ยืนยันเส้นทางเรียก YouTube Data API สำเร็จด้วย key จริง

## โหลด 20 ห้อง / 1,000 ผู้เชื่อมต่อ

ทดสอบ production build กับ PostgreSQL ท้องถิ่น จำลองเปิดพร้อมกัน 20 ห้อง ห้องละ 50 SSE connections เป็นเวลาประมาณ 32 วินาที

| ตัววัด                               |                 ผล |
| ---------------------------------- | -----------------: |
| จำนวนที่คาดหวัง                       |              1,000 |
| เปิดสำเร็จ                           |              1,000 |
| คำขอล้มเหลว                         |                  0 |
| ตัวอย่าง event latency               | 50 ผู้เชื่อมต่อในห้องแรก |
| Delivery p95                       |              80 ms |
| Node server memory high-water mark |     ประมาณ 373 MiB |

วัด latency จากการเปลี่ยนชื่อกฎของห้องทดสอบ ไม่นับ initial snapshots หรือ heartbeat ซ้ำ ใช้ห้องที่ไม่มีประวัติสะสม ไม่ได้วัดคิวหนาแน่นตลอดวัน ความเร็วสตรีม YouTube จำนวนผู้ชมวิดีโอพร้อมกันทุกห้อง หรือ CPU peak ตัวเลข memory ไม่รวม PostgreSQL, browser และตัวสร้างโหลด

การทดสอบครั้งแรกพบ connection failures ภายใต้ burst จึงแก้ให้ read snapshots ของห้องเดียวกันแชร์คำขอที่ยังทำงานอยู่ แยก listener ออกจาก request pool และคงเส้นทาง refresh สำรองไว้ ผลในตารางเป็นรอบหลังแก้ ไม่รับรองว่า Linux server และเครือข่ายจริงจะได้ตัวเลขเดียวกัน

## Dependency policy

ใช้ `latest` ทุก dependency ใน package.json และเก็บ lockfile ของชุดที่ตรวจผ่าน ไม่ใช้ numeric version pin ใน manifest ชุดตรวจนี้ใช้ Next.js 16.5.1, React 19.3.1, Tailwind 4.3.5, shadcn CLI 4.24.1 และ Base UI 1.9.0

TypeScript ที่ resolver เลือกคือ 6.0.3 ซึ่งเป็น stable ล่าสุดที่เข้ากับ peer constraint ของ typescript-eslint 8.75.0 (`<6.1.0`) แม้ upstream TypeScript มี 7.0.2 แล้ว ไม่ได้ใช้ force/legacy-peer-deps หรือ prerelease เพื่อข้ามความเข้ากันได้ ต้องตรวจ compatibility ใหม่เมื่ออัปเดตครั้งต่อไป

## ก่อนใช้ที่โรงเรียน

1. ตั้งค่าฐานข้อมูลจริง APP_URL, รหัสโรงเรียน, SESSION_SECRET และ YouTube API key ของโรงเรียน
2. ติดตั้ง HTTPS, nginx และ cleanup timer ตาม README
3. ทดลองเพลงจริงจากโทรศัพท์และเครื่องโฮสต์ รวมคลิปที่ embed ไม่ได้และกรณีโควตาหมด
4. ทดสอบกำลังเครื่อง/เครือข่ายจริงและการคืนสถานะเมื่ออินเทอร์เน็ตขาด
5. ตรวจนโยบาย backup ของผู้ให้บริการให้ตรงข้อกำหนดลบข้อมูลห้อง

ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์ Linux ของโรงเรียนหรือเผยแพร่ที่ queue.dekgp.com และยังไม่ได้รัน GitHub Actions บน remote repository


## ผลตรวจเพิ่มเติม: โหมดไม่มี key / ไม่มีรหัสโรงเรียน

- `npm run check` ผ่าน รวม rules, TypeScript, lint, tests และ production build
- ชุดอัตโนมัติปัจจุบัน 21 กรณี: 20 ผ่านในรอบที่เปิด PostgreSQL integration และ HTTP integration อีก 1 กรณีรันแยกผ่าน ไม่มีกรณีล้มเหลว
- เพิ่ม coverage: oEmbed ไม่มี key, malformed metadata, forbidden embed, ไม่ใช้ Data API budget, ไม่ render HTML จาก upstream, ระยะเวลารอตรวจ, ข้ามคลิปยาว, live ที่ duration เพิ่มภายหลัง, หัก blacklist ครั้งเดียว
- HTTP integration ตรวจว่าไม่ต้องมีรหัสก็สร้างห้องได้ การสร้างซ้ำบนเครื่องเดิมกลับห้องเดิม สิทธิ์ guest ยังควบคุมไม่ได้ และรายงาน duration ต้องมาจากเครื่องเล่นโฮสต์ที่ถือ lease เท่านั้น คลิปเกิน 10 นาทีถูกนำออก
- ทดลองเซิร์ฟเวอร์โดย **ไม่มี YOUTUBE_API_KEY และ SCHOOL_CODE_HASH**: เปิดหน้าแรกใน browser แล้วเข้าห้องใหม่อัตโนมัติ ไม่มีแบบฟอร์มรหัสโรงเรียน
- ดึงชื่อ/ช่องจาก YouTube oEmbed จริงสำหรับ `jNQXAC9IVRw` โดยไม่มีข้อมูล fixture แล้วเพิ่มคิวได้ ตัวเล่นแสดงวิดีโอจริง เวลาวิ่งถึง 0:09 และรายงาน duration 0:19 กลับสู่ UI จนแถบกรอพร้อมใช้
- หน้า `/recover` เปิดได้โดยไม่ถูกสร้างห้องแทรก ยังคงใช้รหัสกู้สิทธิ์แยกจากลิงก์สาธารณะ
- `/api/health` ไม่บังคับ API key หรือรหัสโรงเรียนอีกต่อไป พร้อมระบุโหมด keyless/data-api

ข้อจำกัด: oEmbed ไม่มี age rating, region restriction และ duration จึงตรวจเรตล่วงหน้าไม่ได้ คลิปยาวอาจมีภาพ/เสียงชั่วครู่ก่อนตัวเล่นตรวจพบและข้าม หากยังตรวจความยาวไม่ได้ภายใน 15 วินาทีหลังเริ่มเล่นจะข้าม เพลงสำรองที่โฮสต์เลือกใช้ข้อยกเว้นความยาวและยังใช้ native YouTube controls ได้ ไม่มีการทดสอบกำลังโรงเรียนหรือ Safari/iPhone ใหม่ในรอบนี้


## ผลตรวจเพิ่มเติม: LAN / Wi-Fi

- QR และลิงก์สำหรับมือถือมาจาก APP_URL ฝั่งเซิร์ฟเวอร์ ทั้ง GET snapshot และ SSE หน้าโฮสต์บน localhost จึงแชร์ปลายทาง LAN ได้ถูกต้อง
- APP_ALLOWED_ORIGINS รองรับ localhost/127.0.0.1 ที่ระบุไว้โดยไม่เปิด wildcard origin ส่วนค่าเริ่มต้น production ยังจำกัด APP_URL เดียว
- เพิ่ม UUID fallback ที่ใช้ getRandomValues สำหรับ HTTP บน IP LAN ซึ่ง crypto.randomUUID อาจไม่มี ทดสอบ UUID v4 และความไม่ซ้ำแล้ว
- `npm run check` ผ่าน: rules, types, lint, 23 tests ผ่าน และ HTTP integration 1 กรณีรันแยกผ่าน รวม 24 กรณี; production build ผ่าน
- HTTP integration ยืนยันว่าโฮสต์ที่ใช้ localhost ได้ QR URL ตาม canonical LAN origin, guest ไม่ได้สิทธิ์โฮสต์, queue/SSE/blacklist/recovery ยังทำงาน
- เปิดเซิร์ฟเวอร์รับ LAN และตรวจ health ทั้ง localhost กับ IP Wi-Fi สำเร็จ PostgreSQL ยังคง bind เฉพาะ loopback
- ตรวจ browser หน้าโฮสต์ localhost หลัง refresh และหน้า guest ผ่าน IP LAN แสดงสิทธิ์ผู้ฟังได้ ดึง preview คลิป YouTube จริงและสร้าง request ID จนถึงขั้นยืนยันเพิ่มเพลงได้ ไม่มี console error ในช่วงที่ตรวจ โดยไม่เพิ่มเพลงทดสอบเข้าไปในห้องใช้งานจริง

ยังไม่ได้ตรวจจากอุปกรณ์มือถือจริงหรือยืนยันกฎ firewall/AP isolation ของ router; ผลข้างต้นเป็นการเข้าผ่าน IP LAN จาก browser ของเครื่องนี้ หาก router แยก client ใน Wi-Fi ออกจากกันต้องอนุญาตการเชื่อมต่อระหว่างอุปกรณ์ก่อน
