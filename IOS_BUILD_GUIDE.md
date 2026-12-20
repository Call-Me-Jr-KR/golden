# วิธีอัพขึ้น GitHub และ Build ไฟล์ `.ipa` สำหรับ iPhone / iPad

โปรเจกต์นี้ถูกแปลงให้ทำงานแบบ **Standalone ออฟไลน์ 100%** (รวมฐานข้อมูล Set 19 ครบ 94 ตัว, รูปทางการทั้ง 362 รูป, ตัวคำนวณคอมพ์สด, จำลอง DPS/EHP/สกิล, ภารกิจปลดล็อก 27 ตัว, เทียบ Augment และ AI Vision) อยู่ในตัวแอป iOS เรียบร้อยแล้ว ไม่ต้องเปิดคอมพ์ทิ้งไว้ตอนเล่น!

---

## ขั้นตอนที่ 1: อัพโหลดโปรเจกต์ขึ้น GitHub
1. สร้าง Repository ใหม่บน [GitHub](https://github.com/new) (ตั้งเป็น Public หรือ Private ก็ได้)
2. อัพโหลดไฟล์ทั้งหมดในโฟลเดอร์ `e:\golden spatula` ขึ้นไปที่ Branch `main` (ใช้ GitHub Desktop หรือ `git push` ตามสะดวก — ไฟล์ `.gitignore` จะกัน `.venv/` และไฟล์ขยะออกให้อัตโนมัติ)

> หมายเหตุ: โฟลเดอร์ `static/assets/` (รูปทางการ 362 รูป), `data/set19_prismatic_tour.json`, `package.json`, `capacitor.config.json`, `resources/icon.png`, `scripts/sync_www.py` และ `.github/workflows/build-ios-ipa.yml` ต้องถูกอัพขึ้นไปด้วย

---

## ขั้นตอนที่ 2: ดาวน์โหลดไฟล์ `.ipa` จาก GitHub Actions
1. เปิด Repository ของคุณบน GitHub แล้วกดแท็บ **Actions**
2. คลิกที่ Workflow ชื่อ **`Build iOS IPA (Golden Spatula Coach)`** (จะเริ่มรันอัตโนมัติหลัง Push หรือกดปุ่ม **Run workflow** เองก็ได้)
3. รอเครื่อง macOS ของ GitHub Build ประมาณ **3–5 นาที** จนขึ้นเครื่องหมายถูกสีเขียว ✅
4. เลื่อนลงมาที่หัวข้อ **Artifacts** แล้วคลิกดาวน์โหลด **`GoldenSpatulaCoach-Set19-iOS-IPA`** → แตกไฟล์ `.zip` จะได้ไฟล์ **`GoldenSpatulaCoach-Set19.ipa`**

---

## ขั้นตอนที่ 3: ติดตั้ง `.ipa` ลงบน iPhone / iPad
เลือกวิธีที่สะดวก (ฟรี ไม่ต้องมี Apple Developer Account แบบเสียเงิน):
- **Sideloadly (แนะนำ ง่ายสุดบน Windows):**
  1. ดาวน์โหลด [Sideloadly](https://sideloadly.io/) บน Windows แล้วเสียบสาย iPhone/iPad
  2. ลากไฟล์ `GoldenSpatulaCoach-Set19.ipa` ใส่ Sideloadly → ใส่ Apple ID → กด **Start**
  3. บน iPhone เข้า `การตั้งค่า (Settings) → ทั่วไป (General) → VPN และการจัดการอุปกรณ์ (VPN & Device Management)` แล้วกด **เชื่อถือ (Trust)** แอป
- **AltStore / SideStore / TrollStore / ESign:** สามารถนำไฟล์ `GoldenSpatulaCoach-Set19.ipa` ไปเซ็นและติดตั้งได้ทันทีเช่นกัน!

---

## ทิปการใช้งานบน iPhone / iPad
- **โหมดออฟไลน์ 100%:** ทุกฟีเจอร์คำนวณคอมพ์สด, DPS/EHP, ภารกิจปลดล็อก 27 ตัว, ตารางผสมของ 9×9 และของหลัก 94 ตัว ทำงานในเครื่องทันที 0ms
- **สแกนสกรีนช็อตบน iPhone:** แคปภาพหน้าจอเกม Golden Spatula แล้วสลับมาแอปนี้ → แท็บ **📷 สแกนภาพ** → แตะ **📁 เลือกรูปสกรีนช็อต** จาก Photos เพื่อวิเคราะห์ด้วย Offline OCR หรือ Gemini AI Coach ได้เลย
- **ยังใช้งานบน PC ได้เหมือนเดิม:** ดับเบิลคลิก `start.bat` ได้ตามปกติ
