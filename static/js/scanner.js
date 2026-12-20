/* Golden Spatula Tactical Companion — Hybrid Screen Scanner (Live Capture, Ctrl+V, Offline OCR & Gemini Vision) */

const GSScanner = {
  mediaStream: null,
  currentImageDataUrl: null,
  tesseractLoaded: false,

  init() {
    this.loadSettings();
    this.bindCaptureControls();
    this.bindPasteAndDrop();
    this.bindAnalyzeButtons();
    this.bindSettingsAndJsonEditor();
  },

  loadSettings() {
    const savedKey = localStorage.getItem("gs_gemini_api_key") || "";
    const savedModel = localStorage.getItem("gs_gemini_model") || "gemini-2.5-flash";
    const keyInput = document.getElementById("geminiApiKey");
    const modelSel = document.getElementById("geminiModelSelect");
    if (keyInput) keyInput.value = savedKey;
    if (modelSel) modelSel.value = savedModel;
  },

  bindCaptureControls() {
    const startBtn = document.getElementById("startLiveCaptureBtn");
    const snapBtn = document.getElementById("snapLiveBtn");
    const stopBtn = document.getElementById("stopLiveCaptureBtn");
    const video = document.getElementById("liveVideoPreview");
    const fileInput = document.getElementById("screenshotFileInput");

    // Hide PC-only screen share button on iOS / mobile devices without getDisplayMedia
    if (startBtn && (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || /iPhone|iPad|iPod/i.test(navigator.userAgent))) {
      startBtn.classList.add("hidden");
    }

    startBtn?.addEventListener("click", async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        GSApp.toast("เบราว์เซอร์นี้ไม่รองรับการแชร์หน้าจอสด (ใช้อัปโหลดภาพหรือ Ctrl+V แทนได้ครับ)");
        return;
      }
      try {
        this.mediaStream = await navigator.mediaDevices.getDisplayMedia({
          video: { cursor: "never" },
          audio: false,
        });
        video.srcObject = this.mediaStream;
        video.classList.remove("hidden");
        snapBtn.classList.remove("hidden");
        stopBtn.classList.remove("hidden");
        startBtn.classList.add("hidden");
        GSApp.toast("เชื่อมต่อหน้าต่างเกมแล้ว! กด '📸 จับภาพตอนนี้' ได้ตลอดเวลา");

        this.mediaStream.getVideoTracks()[0].addEventListener("ended", () => {
          this.stopLiveCapture();
        });
      } catch (err) {
        GSApp.toast("ยกเลิกการแชร์หน้าจอ");
      }
    });

    snapBtn?.addEventListener("click", () => {
      if (!video || !video.videoWidth) return;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
      this.setCapturedImage(dataUrl);
      GSApp.toast("จับภาพหน้าจอเกมแล้ว! กดปุ่มวิเคราะห์ด้านล่างได้เลย");
    });

    stopBtn?.addEventListener("click", () => this.stopLiveCapture());

    fileInput?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.readFileAsImage(file);
    });
  },

  stopLiveCapture() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    document.getElementById("liveVideoPreview")?.classList.add("hidden");
    document.getElementById("snapLiveBtn")?.classList.add("hidden");
    document.getElementById("stopLiveCaptureBtn")?.classList.add("hidden");
    document.getElementById("startLiveCaptureBtn")?.classList.remove("hidden");
  },

  bindPasteAndDrop() {
    // Global Ctrl+V paste anywhere in the app!
    window.addEventListener("paste", (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            this.readFileAsImage(blob);
            GSApp.switchTab("scanner");
            GSApp.toast("วางภาพหน้าจอเกมแล้ว! พร้อมสแกนทันที");
          }
          break;
        }
      }
    });

    const dropZone = document.getElementById("dropZone");
    if (!dropZone) return;
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });
    dropZone.addEventListener("dragleave", () => {
      dropZone.classList.remove("dragover");
    });
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("dragover");
      const file = e.dataTransfer?.files?.[0];
      if (file && file.type.startsWith("image/")) {
        this.readFileAsImage(file);
      }
    });
  },

  readFileAsImage(file) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      this.setCapturedImage(ev.target.result);
    };
    reader.readAsDataURL(file);
  },

  setCapturedImage(dataUrl) {
    this.currentImageDataUrl = dataUrl;
    const img = document.getElementById("capturedImagePreview");
    const placeholder = document.getElementById("dropZonePlaceholder");
    if (img) {
      img.src = dataUrl;
      img.classList.remove("hidden");
    }
    placeholder?.classList.add("hidden");
  },

  setStatus(msg, show = true) {
    const box = document.getElementById("scanStatusBox");
    if (!box) return;
    box.textContent = msg;
    box.classList.toggle("hidden", !show);
  },

  bindAnalyzeButtons() {
    document.getElementById("runOfflineOcrBtn")?.addEventListener("click", () => {
      this.runOfflineOCR();
    });
    document.getElementById("runAiVisionBtn")?.addEventListener("click", () => {
      this.runGeminiVision();
    });
  },

  async ensureTesseract() {
    if (window.Tesseract) return window.Tesseract;
    this.setStatus("⏳ กำลังโหลดเครื่องมือ Offline OCR (Tesseract.js) ครั้งแรก...");
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.onload = resolve;
      script.onerror = () => reject(new Error("ไม่สามารถโหลด Tesseract.js จาก CDN ได้"));
      document.head.appendChild(script);
    });
    return window.Tesseract;
  },

  async runOfflineOCR() {
    if (!this.currentImageDataUrl) {
      GSApp.toast("กรุณาวางภาพสกรีนช็อต (Ctrl+V) หรือจับภาพหน้าจอก่อนครับ");
      return;
    }

    try {
      const Tesseract = await this.ensureTesseract();
      this.setStatus("🔍 กำลังอ่านข้อความภาษาไทย + อังกฤษจากภาพ (Offline OCR)...");

      const { data } = await Tesseract.recognize(this.currentImageDataUrl, "eng+tha", {
        logger: (m) => {
          if (m.status === "recognizing text") {
            const pct = Math.round((m.progress || 0) * 100);
            this.setStatus(`🔍 กำลังสแกนข้อความในภาพ... ${pct}%`);
          }
        },
      });

      const rawText = (data.text || "").trim();
      this.setStatus("🧠 กำลังจับคู่ชื่อ Augment / แชมเปี้ยน / ไอเทมกับฐานข้อมูล Set 19...");

      let matched;
      if (window.GSLocalEngine && GSApp.data) {
        matched = window.GSLocalEngine.fuzzyMatchOcrText(GSApp.data, rawText);
      } else {
        const res = await fetch("/api/ocr/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ raw_text: rawText }),
        });
        matched = await res.json();
      }
      this.setStatus("✅ สแกน Offline OCR เสร็จสิ้น!", true);
      this.renderOcrResult(rawText, matched);
    } catch (err) {
      this.setStatus(`❌ Offline OCR ผิดพลาด: ${err.message}`);
    }
  },

  renderOcrResult(rawText, matched) {
    const out = document.getElementById("scanResultBox");
    if (!out) return;

    const augChips = (matched.augments || [])
      .map((a) => `<span class="chip">✨ ${a.name_en} (${a.name_th}) [${a.confidence}%]</span>`)
      .join("");
    const champChips = (matched.champions || [])
      .map((c) => `<span class="chip">⚔️ ${c.name_en} [${c.confidence}%]</span>`)
      .join("");
    const itemChips = (matched.completed_items || [])
      .map((i) => `<span class="chip">🛡️ ${i.name_en} [${i.confidence}%]</span>`)
      .join("");

    out.innerHTML = `
      <div><strong>ผลการจับคู่จาก Offline OCR:</strong></div>
      <div style="margin-top:8px;">
        <div class="muted">Augments ที่ตรวจพบ:</div>
        <div class="chip-list">${augChips || `<span class="muted">ไม่พบชื่อ Augment ที่ชัดเจน</span>`}</div>
      </div>
      <div style="margin-top:8px;">
        <div class="muted">แชมเปี้ยนที่ตรวจพบ:</div>
        <div class="chip-list">${champChips || `<span class="muted">ไม่พบชื่อแชมเปี้ยน</span>`}</div>
      </div>
      <div style="margin-top:8px;">
        <div class="muted">ไอเทมที่ตรวจพบ:</div>
        <div class="chip-list">${itemChips || `<span class="muted">ไม่พบชื่อไอเทม</span>`}</div>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-gold btn-sm" id="applyOcrBtn">✅ นำข้อมูลเข้าเกมทั้งหมด</button>
        ${
          matched.augments?.length
            ? `<button class="btn btn-primary btn-sm" id="sendOcrAugBtn">✨ ส่ง Augment ไปเทียบ 3 ช่องทันที</button>`
            : ""
        }
      </div>
      <details style="margin-top:12px;">
        <summary class="muted" style="cursor:pointer;">ดูข้อความดิบที่ OCR อ่านได้</summary>
        <pre style="white-space:pre-wrap;font-size:11px;margin-top:6px;background:#090d16;padding:8px;border-radius:6px;">${rawText || "(ว่าง)"}</pre>
      </details>
    `;

    document.getElementById("applyOcrBtn")?.addEventListener("click", () => {
      GSApp.applyDetectedState({
        detected_augment_ids: (matched.augments || []).map((a) => a.id),
        detected_champions: (matched.champions || []).map((c) => c.id),
        detected_completed_items: (matched.completed_items || []).map((i) => i.id),
        detected_components: (matched.components || []).map((c) => c.id),
      });
    });

    document.getElementById("sendOcrAugBtn")?.addEventListener("click", () => {
      (matched.augments || []).slice(0, 3).forEach((a, idx) => {
        GSApp.setAugmentSlot(idx, a.id);
      });
      GSApp.switchTab("augments");
    });
  },

  async runGeminiVision() {
    if (!this.currentImageDataUrl) {
      GSApp.toast("กรุณาวางภาพสกรีนช็อต (Ctrl+V) หรือจับภาพหน้าจอก่อนครับ");
      return;
    }
    const apiKey = document.getElementById("geminiApiKey")?.value.trim();
    if (!apiKey) {
      GSApp.toast("กรุณากรอก Gemini API Key ในกล่องตั้งค่าด้านขวาก่อนใช้งาน AI Vision ครับ");
      document.getElementById("geminiApiKey")?.focus();
      return;
    }

    const model = document.getElementById("geminiModelSelect")?.value || "gemini-2.5-flash";
    const question = document.getElementById("visionQuestionInput")?.value.trim() || "";
    const lockedComp = GSApp.state.lockedCompId
      ? GSApp.compsById[GSApp.state.lockedCompId]?.name_th
      : "";

    this.setStatus("🤖 กำลังส่งภาพให้ AI Vision Coach วิเคราะห์บอร์ด, ไอเทม และ Augment...");

    try {
      const reqPayload = {
        image_base64: this.currentImageDataUrl,
        api_key: apiKey,
        model,
        stage: GSApp.state.stage,
        current_comp_name: lockedComp,
        question,
      };
      let data;
      if (GSApp.isNativeApp() || window.GSLocalEngine) {
        // Call Gemini API directly from iOS/browser (no PC server needed!)
        data = await window.GSLocalEngine.analyzeVisionDirect(GSApp.data, reqPayload);
      } else {
        const res = await fetch("/api/vision/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(reqPayload),
        });
        data = await res.json();
        if (!res.ok) throw new Error(data.detail || "API Error");
      }

      this.setStatus(`✅ วิเคราะห์เสร็จแล้ว (โมเดล: ${data.model_used})`, true);
      this.renderVisionResult(data);
    } catch (err) {
      this.setStatus(`❌ AI Vision ล้มเหลว: ${err.message}`);
    }
  },

  renderVisionResult(data) {
    const out = document.getElementById("scanResultBox");
    if (!out) return;

    const compObj = GSApp.compsById[data.recommended_comp_id];
    const statsLine = [
      data.stage ? `สเตจ: ${data.stage}` : "",
      data.level ? `Lv.${data.level}` : "",
      data.gold ? `ทอง: ${data.gold}G` : "",
      data.hp ? `เลือด: ${data.hp} HP` : "",
    ]
      .filter(Boolean)
      .join(" • ");

    out.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
        <span class="pill pill-gold">ประเภทภาพ: ${data.screen_type || "gameplay"}</span>
        <span class="muted">${statsLine}</span>
      </div>

      ${
        data.recommended_augment_pick
          ? `<div class="action-strip" style="margin-top:10px;"><strong>✨ Augment ที่โค้ชแนะนำให้หยิบ:</strong> ${data.recommended_augment_pick}</div>`
          : ""
      }

      ${
        compObj
          ? `<div style="margin-top:8px;"><strong>🏆 คอมพ์ที่เหมาะที่สุด:</strong> <span class="gold-text">${compObj.name_th}</span> (${compObj.playstyle_th})</div>`
          : ""
      }

      <div class="coach-summary">${data.coaching_summary_th || "ไม่มีข้อความสรุป"}</div>

      <div class="muted" style="font-size:12px;">
        ตรวจพบ: ${(data.detected_components || []).length} ไอเทมดิบ •
        ${(data.detected_completed_items || []).length} ไอเทมเต็ม •
        ${(data.detected_champions || []).length} แชมเปี้ยน •
        ${(data.detected_augment_ids || []).length} Augment
      </div>

      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-gold btn-sm" id="applyVisionBtn">✅ นำข้อมูลที่ตรวจพบเข้าเกม & คำนวณต่อ</button>
        ${
          compObj
            ? `<button class="btn btn-secondary btn-sm" id="visionOpenBoardBtn">♟️ เปิดแผนจัดบอร์ด ${compObj.name_th}</button>`
            : ""
        }
      </div>
    `;

    document.getElementById("applyVisionBtn")?.addEventListener("click", () => {
      GSApp.applyDetectedState(data);
      if (data.screen_type === "augment_select" && data.detected_augment_ids?.length) {
        GSApp.switchTab("augments");
      } else {
        GSApp.switchTab("comps");
      }
    });

    document.getElementById("visionOpenBoardBtn")?.addEventListener("click", () => {
      GSApp.state.selectedBoardCompId = compObj.id;
      document.getElementById("boardCompSelect").value = compObj.id;
      GSApp.switchTab("board");
    });
  },

  bindSettingsAndJsonEditor() {
    document.getElementById("saveSettingsBtn")?.addEventListener("click", () => {
      const key = document.getElementById("geminiApiKey").value.trim();
      const model = document.getElementById("geminiModelSelect").value;
      localStorage.setItem("gs_gemini_api_key", key);
      localStorage.setItem("gs_gemini_model", model);
      GSApp.toast("บันทึกการตั้งค่า AI Vision แล้ว!");
    });

    document.getElementById("clearApiKeyBtn")?.addEventListener("click", () => {
      localStorage.removeItem("gs_gemini_api_key");
      document.getElementById("geminiApiKey").value = "";
      GSApp.toast("ลบ API Key จากเบราว์เซอร์แล้ว");
    });

    document.getElementById("loadJsonEditorBtn")?.addEventListener("click", async () => {
      const raw = JSON.parse(JSON.stringify(GSApp.data || {}));
      delete raw.roll_odds;
      delete raw.lan_ip;
      delete raw.is_custom_data;
      document.getElementById("jsonEditor").value = JSON.stringify(raw, null, 2);
      GSApp.toast("โหลดข้อมูล JSON ปัจจุบันแล้ว");
    });

    document.getElementById("saveJsonEditorBtn")?.addEventListener("click", async () => {
      const txt = document.getElementById("jsonEditor").value.trim();
      if (!txt) return;
      try {
        const parsed = JSON.parse(txt);
        const reqKeys = ["meta", "components", "completed_items", "champions", "augments", "comps"];
        const missing = reqKeys.filter((k) => !parsed[k]);
        if (missing.length) throw new Error(`ขาดคีย์: ${missing.join(", ")}`);

        localStorage.setItem("gs_custom_data_v1", JSON.stringify(parsed));
        if (!GSApp.isNativeApp()) {
          try {
            await fetch("/api/data", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ data: parsed }),
            });
          } catch (_) {}
        }
        await GSApp.loadData();
        GSApp.renderAllStatic();
        await GSApp.refreshRecommendations();
        GSApp.renderBoardView();
        GSApp.toast("บันทึกฐานข้อมูลแพตช์ใหม่เรียบร้อยแล้ว!");
      } catch (err) {
        GSApp.toast(`JSON ไม่ถูกต้อง: ${err.message}`);
      }
    });

    document.getElementById("exportJsonBtn")?.addEventListener("click", async () => {
      const raw = JSON.parse(JSON.stringify(GSApp.data || {}));
      delete raw.roll_odds;
      delete raw.lan_ip;
      delete raw.is_custom_data;
      const blob = new Blob([JSON.stringify(raw, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `golden_spatula_${raw.meta?.set_id || "set19"}_patch_${raw.meta?.patch || "19.2"}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById("resetJsonBtn")?.addEventListener("click", async () => {
      localStorage.removeItem("gs_custom_data_v1");
      if (!GSApp.isNativeApp()) {
        try {
          await fetch("/api/data", { method: "DELETE" });
        } catch (_) {}
      }
      await GSApp.loadData();
      GSApp.renderAllStatic();
      await GSApp.refreshRecommendations();
      GSApp.renderBoardView();
      GSApp.toast("รีเซ็ตกลับเป็นฐานข้อมูล Set 19 เริ่มต้นแล้ว");
    });
  },
};

window.GSScanner = GSScanner;
document.addEventListener("DOMContentLoaded", () => GSScanner.init());
