/* Golden Spatula Tactical Companion — Streamlined & Super Smart Live Coach */

const GSApp = {
  data: null,
  componentsById: {},
  itemsById: {},
  championsById: {},
  augmentsById: {},
  compsById: {},
  dynamicCompsById: {},

  state: {
    compMode: "dynamic", // "dynamic" | "meta"
    stage: "1-1",
    level: 1,
    gold: 0,
    playerHp: 100,
    components: {},
    completedItems: [],
    champions: new Set(),
    activeAugments: [],
    lockedCompId: null,
    selectedBoardCompId: null,
    expandedInlineBoardId: null,
    expandedStatsId: null,
    augSlots: [null, null, null],
    champCostFilter: "all",
    augRarityFilter: "all",
    bisRoleFilter: "all",
    bisCostFilter: "all",
    latestRecs: null,
  },

  imgTag(url, alt, cls = "", fallbackEmoji = "") {
    if (!url) return fallbackEmoji ? `<span>${fallbackEmoji}</span>` : "";
    const safeAlt = (alt || "").replace(/"/g, "&quot;");
    const initials = (alt || "?").slice(0, 2).toUpperCase();
    const fallbackSvg = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='%23172136'/><text x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='%23f5c542' font-family='sans-serif' font-weight='bold' font-size='22'>${encodeURIComponent(initials)}</text></svg>`;
    return `<img src="${url}" alt="${safeAlt}" title="${safeAlt}" class="${cls}" decoding="async" onerror="this.onerror=null;this.src='${fallbackSvg}'" />`;
  },

  getCompById(id) {
    return this.dynamicCompsById[id] || this.compsById[id] || null;
  },

  async init() {
    this.bindNavigation();
    this.bindMatchBar();
    await this.loadData();
    this.bindInputs();
    this.renderAllStatic();
    await this.refreshRecommendations();
    this.renderBoardView();
    this.renderAugmentTierList();
    this.renderBisLookup();
  },

  isNativeApp() {
    return Boolean(window.Capacitor?.isNativePlatform?.() || window.location.protocol === "capacitor:" || window.location.protocol === "file:");
  },

  async loadData() {
    let json = null;
    const customStr = localStorage.getItem("gs_custom_data_v1");
    if (customStr) {
      try {
        json = JSON.parse(customStr);
        json.is_custom_data = true;
      } catch (e) {
        localStorage.removeItem("gs_custom_data_v1");
      }
    }

    if (!json) {
      // Try FastAPI /api/data first on web; fallback cleanly to bundled local JSON (iOS Capacitor!)
      if (!this.isNativeApp()) {
        try {
          const res = await fetch("/api/data");
          if (res.ok) json = await res.json();
        } catch (_) {}
      }
      if (!json) {
        const res = await fetch("/data/set19_prismatic_tour.json");
        json = await res.json();
      }
    }

    if (!json.roll_odds && window.GSLocalEngine) {
      json.roll_odds = window.GSLocalEngine.ROLL_ODDS;
    }

    this.data = json;

    this.componentsById = Object.fromEntries(json.components.map((c) => [c.id, c]));
    this.itemsById = Object.fromEntries(json.completed_items.map((i) => [i.id, i]));
    this.championsById = Object.fromEntries(json.champions.map((c) => [c.id, c]));
    this.augmentsById = Object.fromEntries(json.augments.map((a) => [a.id, a]));
    this.compsById = Object.fromEntries(json.comps.map((c) => [c.id, c]));

    if (!this.state.selectedBoardCompId && json.comps.length > 0) {
      this.state.selectedBoardCompId = json.comps[0].id;
    }

    const setBadge = document.getElementById("setBadge");
    if (setBadge) {
      setBadge.textContent = `${json.meta.set_name} • ${json.meta.patch}${json.is_custom_data ? " (Custom)" : ""}`;
    }
    const lanBadge = document.getElementById("lanBadge");
    if (lanBadge) {
      if (this.isNativeApp() || !json.lan_ip) {
        lanBadge.textContent = "📱 แอปออฟไลน์ 100%";
        lanBadge.title = "คำนวณและโหลดรูปในเครื่องทันที ไม่ง้อเซิร์ฟเวอร์";
      } else {
        const lanUrl = `http://${json.lan_ip}:${window.location.port || 8000}`;
        lanBadge.textContent = `📱 มือถือ: ${lanUrl}`;
        lanBadge.onclick = () => {
          navigator.clipboard?.writeText(lanUrl);
          this.toast(`คัดลอกลิงก์เปิดบนมือถือแล้ว: ${lanUrl}`);
        };
      }
    }

    this.populateCompSelectors();
  },

  populateCompSelectors() {
    const augSel = document.getElementById("augCompSelect");
    const boardSel = document.getElementById("boardCompSelect");
    const dynList = Object.values(this.dynamicCompsById);
    const dynOptionsHtml = dynList.length
      ? `<optgroup label="🧠 คอมพ์คำนวณสดสำหรับสถานการณ์นี้">${dynList
          .map((c) => `<option value="${c.id}">[คำนวณสด ${c.tier}] ${c.name_th}</option>`)
          .join("")}</optgroup>`
      : "";
    const metaOptionsHtml = `<optgroup label="📚 สูตรคอมพ์เมต้าอ้างอิง">${this.data.comps
      .map((c) => `<option value="${c.id}">[${c.tier}] ${c.name_th}</option>`)
      .join("")}</optgroup>`;

    if (augSel) {
      const prev = augSel.value;
      augSel.innerHTML = `<option value="">-- อัตโนมัติ (ตามคอมพ์ที่ล็อก/คำนวณได้) --</option>` + dynOptionsHtml + metaOptionsHtml;
      if (this.state.lockedCompId && this.getCompById(this.state.lockedCompId)) {
        augSel.value = this.state.lockedCompId;
      } else if (prev && this.getCompById(prev)) {
        augSel.value = prev;
      }
    }
    if (boardSel) {
      boardSel.innerHTML = dynOptionsHtml + metaOptionsHtml;
      if (this.state.selectedBoardCompId && this.getCompById(this.state.selectedBoardCompId)) {
        boardSel.value = this.state.selectedBoardCompId;
      } else if (dynList.length) {
        this.state.selectedBoardCompId = dynList[0].id;
        boardSel.value = dynList[0].id;
      }
    }
  },

  bindNavigation() {
    document.querySelectorAll(".tab-btn, .mnav-btn").forEach((btn) => {
      btn.addEventListener("click", () => this.switchTab(btn.dataset.tab));
    });
    document.getElementById("quickScanBtn")?.addEventListener("click", () => {
      this.switchTab("scanner");
    });
    document.getElementById("gotoAugmentBtn")?.addEventListener("click", () => {
      this.closeMobileDrawer();
      this.switchTab("augments");
    });

    // iPhone / iPad Split View Bottom Sheet Input Drawer
    document.getElementById("openDrawerFab")?.addEventListener("click", () => this.openMobileDrawer());
    document.getElementById("closeDrawerBtn")?.addEventListener("click", () => this.closeMobileDrawer());
    document.getElementById("mobileDrawerBackdrop")?.addEventListener("click", () => this.closeMobileDrawer());

    // iPad Landscape Live Board Dock expand shortcut
    document.getElementById("dockOpenFullBtn")?.addEventListener("click", () => {
      this.switchTab("board");
    });
  },

  openMobileDrawer() {
    document.getElementById("inputPanelDrawer")?.classList.add("sheet-open");
    document.getElementById("mobileDrawerBackdrop")?.classList.remove("hidden");
  },

  closeMobileDrawer() {
    document.getElementById("inputPanelDrawer")?.classList.remove("sheet-open");
    document.getElementById("mobileDrawerBackdrop")?.classList.add("hidden");
  },

  switchTab(tabName) {
    document.querySelectorAll(".tab-btn, .mnav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${tabName}`);
    });
    const fab = document.getElementById("openDrawerFab");
    if (fab) fab.classList.toggle("hidden", tabName !== "comps");
    this.closeMobileDrawer();
    if (tabName === "items") {
      this.renderItemMatrix();
      this.renderBisLookup();
    }
    if (tabName === "board") this.renderBoardView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  },

  bindMatchBar() {
    const stageSel = document.getElementById("stageSelect");
    const levelSel = document.getElementById("levelSelect");
    const goldInp = document.getElementById("goldInput");
    const hpInp = document.getElementById("hpInput");

    // 1-Tap Phase Presets
    document.querySelectorAll("#phasePills .phase-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#phasePills .phase-pill").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        this.state.stage = btn.dataset.stage;
        this.state.level = parseInt(btn.dataset.level, 10);
        this.state.gold = parseInt(btn.dataset.gold, 10);
        if (btn.dataset.hp) {
          this.state.playerHp = parseInt(btn.dataset.hp, 10);
          if (hpInp) hpInp.value = String(this.state.playerHp);
        }
        if (stageSel) stageSel.value = this.state.stage;
        if (levelSel) levelSel.value = String(this.state.level);
        if (goldInp) goldInp.value = String(this.state.gold);
        this.refreshRecommendations();
        this.compareAugmentSlots();
        this.renderBoardView();
      });
    });

    stageSel?.addEventListener("change", () => {
      this.state.stage = stageSel.value;
      document.querySelectorAll("#phasePills .phase-pill").forEach((p) => {
        p.classList.toggle("active", p.dataset.stage === this.state.stage);
      });
      this.refreshRecommendations();
      this.compareAugmentSlots();
      this.renderBoardView();
    });
    levelSel?.addEventListener("change", () => {
      this.state.level = parseInt(levelSel.value, 10);
      this.refreshRecommendations();
      this.renderBoardView();
    });
    goldInp?.addEventListener("input", () => {
      this.state.gold = parseInt(goldInp.value, 10) || 0;
      this.refreshRecommendations();
    });
    hpInp?.addEventListener("input", () => {
      this.state.playerHp = Math.max(1, Math.min(100, parseInt(hpInp.value, 10) || 1));
      this.refreshRecommendations();
    });

    document.getElementById("resetMatchBtn")?.addEventListener("click", () => this.resetMatch());
    document.getElementById("clearAllTrayBtn")?.addEventListener("click", () => this.resetMatch());
  },

  resetMatch() {
    this.state.components = {};
    this.state.completedItems = [];
    this.state.champions = new Set();
    this.state.activeAugments = [];
    this.state.lockedCompId = null;
    this.state.expandedInlineBoardId = null;
    this.state.augSlots = [null, null, null];
    this.state.stage = "1-1";
    this.state.level = 1;
    this.state.gold = 0;
    this.state.playerHp = 100;
    this.state.expandedStatsId = null;

    const stageSel = document.getElementById("stageSelect");
    const levelSel = document.getElementById("levelSelect");
    const goldInp = document.getElementById("goldInput");
    const hpInp = document.getElementById("hpInput");
    if (stageSel) stageSel.value = "1-1";
    if (levelSel) levelSel.value = "1";
    if (goldInp) goldInp.value = "0";
    if (hpInp) hpInp.value = "100";
    document.querySelectorAll("#phasePills .phase-pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.stage === "1-1");
    });

    document.querySelectorAll(".aug-slot-input").forEach((el) => (el.value = ""));
    [0, 1, 2].forEach((i) => {
      const p = document.getElementById(`augSlotPreview${i}`);
      if (p) p.innerHTML = "";
    });
    const augOut = document.getElementById("augCompareResult");
    if (augOut) augOut.innerHTML = "";

    this.renderAllStatic();
    this.refreshRecommendations();
    this.toast("ล้างข้อมูลพร้อมเริ่มตาใหม่แล้ว!");
  },

  bindInputs() {
    // Dynamic vs Meta mode switch
    document.querySelectorAll("#compModeSwitch .mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.state.compMode = btn.dataset.mode;
        document.querySelectorAll("#compModeSwitch .mode-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.mode === this.state.compMode);
        });
        const titleEl = document.getElementById("compSectionTitle");
        const hintEl = document.getElementById("compSectionHint");
        if (this.state.compMode === "dynamic") {
          titleEl.textContent = "🧠 คอมพ์คำนวณสดสำหรับสถานการณ์นี้";
          hintEl.textContent = "แตะรูปตัวละครในการ์ดเพื่อติ๊กว่า \"ซื้อแล้ว\" ได้ทันที • กด \"♟️ ดูบอร์ด\" เพื่อดูตำแหน่งยืนตรงนี้เลย";
        } else {
          titleEl.textContent = "📚 สูตรคอมพ์เมต้าอ้างอิง (Patch 19.2b)";
          hintEl.textContent = "เทียบความเข้ากันกับสูตรเมต้ายอดนิยมประจำแพตช์";
        }
        this.renderActiveCompList();
      });
    });

    // Unified Omni-Search (Champions + Completed Items + Augments in 1 box!)
    const omniInp = document.getElementById("omniSearchInput");
    const omniDrop = document.getElementById("omniDropdown");
    omniInp?.addEventListener("input", () => {
      const q = omniInp.value.trim().toLowerCase();
      if (!q) {
        omniDrop.classList.add("hidden");
        return;
      }
      const results = [];
      this.data.champions
        .filter((c) => this.matchesQuery(c, q))
        .slice(0, 5)
        .forEach((c) => results.push({ kind: "champ", obj: c }));
      this.data.completed_items
        .filter((i) => this.matchesQuery(i, q))
        .slice(0, 4)
        .forEach((i) => results.push({ kind: "item", obj: i }));
      this.data.augments
        .filter((a) => this.matchesQuery(a, q))
        .slice(0, 4)
        .forEach((a) => results.push({ kind: "aug", obj: a }));

      if (!results.length) {
        omniDrop.classList.add("hidden");
        return;
      }

      omniDrop.innerHTML = results
        .map((r) => {
          if (r.kind === "champ") {
            const c = r.obj;
            return `<div class="dropdown-item" data-omni-kind="champ" data-omni-id="${c.id}">
              <span style="display:flex;align-items:center;gap:8px;">
                ${this.imgTag(c.image, c.name_en, `item-icon-sm c-cost-${c.cost}`)}
                <span><strong>${c.name_en}</strong> <span class="muted">(${c.name_th}) • ${c.traits.join("/")}</span></span>
              </span>
              <span class="pill pill-subtle">ตัวละคร ${c.cost}g</span>
            </div>`;
          }
          if (r.kind === "item") {
            const i = r.obj;
            return `<div class="dropdown-item" data-omni-kind="item" data-omni-id="${i.id}">
              <span style="display:flex;align-items:center;gap:8px;">
                ${this.imgTag(i.image, i.name_en, "item-icon-sm")}
                <span><strong>${i.name_en}</strong> <span class="muted">(${i.name_th})</span></span>
              </span>
              <span class="pill pill-gold">ไอเทมเต็ม</span>
            </div>`;
          }
          const a = r.obj;
          return `<div class="dropdown-item" data-omni-kind="aug" data-omni-id="${a.id}">
            <span style="display:flex;align-items:center;gap:8px;">
              ${this.imgTag(a.image, a.name_en, `item-icon-sm aug-border-${a.rarity}`)}
              <span><strong>${a.name_en}</strong> <span class="muted">(${a.name_th})</span></span>
            </span>
            <span class="pill pill-subtle rarity-${a.rarity}">Augment</span>
          </div>`;
        })
        .join("");

      omniDrop.classList.remove("hidden");
      omniDrop.querySelectorAll(".dropdown-item").forEach((el) => {
        el.addEventListener("click", () => {
          const kind = el.dataset.omniKind;
          const id = el.dataset.omniId;
          if (kind === "champ") {
            this.state.champions.add(id);
            this.renderChampionGrid();
          } else if (kind === "item") {
            this.state.completedItems.push(id);
          } else if (kind === "aug") {
            if (!this.state.activeAugments.includes(id)) this.state.activeAugments.push(id);
          }
          omniInp.value = "";
          omniDrop.classList.add("hidden");
          this.renderActiveTray();
          this.refreshRecommendations();
        });
      });
    });

    document.getElementById("clearComponentsBtn")?.addEventListener("click", () => {
      this.state.components = {};
      this.renderComponentsGrid();
      this.renderActiveTray();
      this.refreshRecommendations();
    });
    document.getElementById("clearChampsBtn")?.addEventListener("click", () => {
      this.state.champions.clear();
      this.renderChampionGrid();
      this.renderActiveTray();
      this.refreshRecommendations();
    });

    // Champion search & cost filters
    document.getElementById("champSearch")?.addEventListener("input", () => {
      this.renderChampionGrid();
    });
    document.querySelectorAll("#costFilterPills .cost-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#costFilterPills .cost-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        this.state.champCostFilter = pill.dataset.cost;
        this.renderChampionGrid();
      });
    });

    document.getElementById("bisSearchInput")?.addEventListener("input", () => {
      this.renderBisLookup();
    });
    document.querySelectorAll("#bisRoleFilters .cost-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#bisRoleFilters .cost-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        this.state.bisRoleFilter = pill.dataset.bisRole;
        this.renderBisLookup();
      });
    });
    document.querySelectorAll("#bisCostFilters .cost-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#bisCostFilters .cost-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        this.state.bisCostFilter = pill.dataset.bisCost;
        this.renderBisLookup();
      });
    });

    // Augment 3-slot inputs
    document.querySelectorAll(".aug-slot-input").forEach((inp) => {
      const slotIdx = parseInt(inp.dataset.slot, 10);
      const drop = document.querySelector(`[data-slot-dropdown="${slotIdx}"]`);
      inp.addEventListener("input", () => {
        const q = inp.value.trim().toLowerCase();
        if (!q) {
          drop.classList.add("hidden");
          return;
        }
        const matches = this.data.augments
          .filter((a) => this.matchesQuery(a, q))
          .slice(0, 8);
        if (!matches.length) {
          drop.classList.add("hidden");
          return;
        }
        drop.innerHTML = matches
          .map(
            (a) => `
          <div class="dropdown-item" data-aug-id="${a.id}">
            <div style="display:flex;align-items:center;gap:8px;">
              ${this.imgTag(a.image, a.name_en, `aug-icon-sm aug-border-${a.rarity}`)}
              <div><strong>${a.name_en}</strong> <span class="muted">(${a.name_th})</span></div>
            </div>
            <span class="rarity-${a.rarity}" style="font-size:11px;font-weight:700">${a.rarity} • ${a.tier}</span>
          </div>`
          )
          .join("");
        drop.classList.remove("hidden");
        drop.querySelectorAll(".dropdown-item").forEach((el) => {
          el.addEventListener("click", () => {
            this.setAugmentSlot(slotIdx, el.dataset.augId);
            drop.classList.add("hidden");
          });
        });
      });
    });

    document.getElementById("augCompSelect")?.addEventListener("change", () => {
      this.compareAugmentSlots();
    });

    document.getElementById("clearAugSlotsBtn")?.addEventListener("click", () => {
      this.state.augSlots = [null, null, null];
      document.querySelectorAll(".aug-slot-input").forEach((i) => (i.value = ""));
      [0, 1, 2].forEach((i) => (document.getElementById(`augSlotPreview${i}`).innerHTML = ""));
      document.getElementById("augCompareResult").innerHTML = "";
    });

    document.querySelectorAll("#augRarityFilters .cost-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#augRarityFilters .cost-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        this.state.augRarityFilter = pill.dataset.rarity;
        this.renderAugmentTierList();
      });
    });
    document.getElementById("augTierSearch")?.addEventListener("input", () => {
      this.renderAugmentTierList();
    });

    document.getElementById("boardCompSelect")?.addEventListener("change", (e) => {
      this.state.selectedBoardCompId = e.target.value;
      this.renderBoardView();
    });
    document.getElementById("lockThisCompBtn")?.addEventListener("click", () => {
      if (this.state.selectedBoardCompId) {
        this.lockComp(this.state.selectedBoardCompId);
      }
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) {
        document.querySelectorAll(".dropdown").forEach((d) => d.classList.add("hidden"));
      }
    });
  },

  matchesQuery(obj, q) {
    const hay = [
      obj.name_en || "",
      obj.name_th || "",
      ...(obj.aliases || []),
      ...(obj.traits || []),
      ...(obj.synergy_tags || []),
      obj.category || "",
      obj.desc_th || "",
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  },

  getFlatComponents() {
    const list = [];
    for (const [id, count] of Object.entries(this.state.components)) {
      for (let i = 0; i < count; i++) list.push(id);
    }
    return list;
  },

  renderAllStatic() {
    this.renderActiveTray();
    this.renderComponentsGrid();
    this.renderChampionGrid();
    this.renderItemMatrix();
  },

  renderActiveTray() {
    const tray = document.getElementById("activeTray");
    const chips = document.getElementById("activeTrayChips");
    if (!tray || !chips) return;

    const parts = [];
    // Owned Champions
    Array.from(this.state.champions).forEach((id) => {
      const c = this.championsById[id];
      parts.push(`<span class="chip c-cost-${c?.cost || 1}">${this.imgTag(c?.image, c?.name_en, "item-icon-sm")} ${c?.name_en || id} <button data-tray-rem="champ:${id}">×</button></span>`);
    });
    // Completed Items
    this.state.completedItems.forEach((id, idx) => {
      const it = this.itemsById[id];
      parts.push(`<span class="chip">${this.imgTag(it?.image, it?.name_en, "item-icon-sm")} ${it?.name_en || id} <button data-tray-rem="item:${idx}">×</button></span>`);
    });
    // Active Augments
    this.state.activeAugments.forEach((id, idx) => {
      const a = this.augmentsById[id];
      parts.push(`<span class="chip">${this.imgTag(a?.image, a?.name_en, `item-icon-sm aug-border-${a?.rarity || "Gold"}`)} ${a?.name_en || id} <button data-tray-rem="aug:${idx}">×</button></span>`);
    });

    if (!parts.length) {
      tray.classList.add("hidden");
      return;
    }

    tray.classList.remove("hidden");
    chips.innerHTML = parts.join("");
    chips.querySelectorAll("[data-tray-rem]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [kind, val] = btn.dataset.trayRem.split(":");
        if (kind === "champ") this.state.champions.delete(val);
        else if (kind === "item") this.state.completedItems.splice(parseInt(val, 10), 1);
        else if (kind === "aug") this.state.activeAugments.splice(parseInt(val, 10), 1);
        this.renderActiveTray();
        this.renderChampionGrid();
        this.refreshRecommendations();
      });
    });
  },

  renderComponentsGrid() {
    const grid = document.getElementById("componentsGrid");
    if (!grid) return;
    grid.innerHTML = this.data.components
      .map((c) => {
        const count = this.state.components[c.id] || 0;
        return `
        <div class="comp-item-btn ${count > 0 ? "selected" : ""}" data-comp-id="${c.id}" title="${c.name_en} (${c.stat_th})">
          ${count > 0 ? `<button class="comp-minus-btn" data-minus-id="${c.id}" title="ลด 1 ชิ้น">-</button>` : ""}
          ${count > 0 ? `<span class="comp-count-badge">${count}</span>` : ""}
          ${this.imgTag(c.image, c.name_en, "comp-item-img", c.icon)}
          <span class="comp-item-name">${c.name_th}</span>
        </div>`;
      })
      .join("");

    grid.querySelectorAll(".comp-item-btn").forEach((btn) => {
      const id = btn.dataset.compId;
      btn.addEventListener("click", (e) => {
        if (e.target.dataset.minusId) {
          e.stopPropagation();
          this.changeComponent(id, -1);
          return;
        }
        this.changeComponent(id, 1);
      });
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.changeComponent(id, -1);
      });
    });

    // Also render Mobile 1-Tap 9-Component Quick Strip (iPhone 17 Pro Max!)
    const mqBar = document.getElementById("mobileQuickCompBar");
    if (mqBar) {
      mqBar.innerHTML = this.data.components
        .map((c) => {
          const count = this.state.components[c.id] || 0;
          return `
          <div class="mq-comp-btn ${count > 0 ? "selected" : ""}" data-mq-comp="${c.id}" title="${c.name_th} (แตะเพิ่ม / กดลบด้านซ้าย)">
            ${count > 0 ? `<button class="comp-minus-btn" data-mq-minus="${c.id}">-</button>` : ""}
            ${count > 0 ? `<span class="comp-count-badge">${count}</span>` : ""}
            ${this.imgTag(c.image, c.name_en)}
          </div>`;
        })
        .join("");
      mqBar.querySelectorAll(".mq-comp-btn").forEach((btn) => {
        const id = btn.dataset.mqComp;
        btn.addEventListener("click", (e) => {
          if (e.target.dataset.mqMinus) {
            e.stopPropagation();
            this.changeComponent(id, -1);
            return;
          }
          this.changeComponent(id, 1);
        });
      });
    }
    this.updateMobileFabBadge();
  },

  updateMobileFabBadge() {
    const badge = document.getElementById("fabCountBadge");
    if (!badge) return;
    const total =
      this.getFlatComponents().length +
      this.state.completedItems.length +
      this.state.champions.size +
      this.state.activeAugments.length;
    badge.textContent = String(total);
    badge.classList.toggle("hidden", total === 0);
  },

  changeComponent(id, delta) {
    const next = Math.max(0, (this.state.components[id] || 0) + delta);
    if (next === 0) delete this.state.components[id];
    else this.state.components[id] = next;
    this.renderComponentsGrid();
    this.renderItemMatrix();
    this.renderBisLookup();
    this.refreshRecommendations();
  },

  toggleChampionOwned(champId) {
    if (this.state.champions.has(champId)) {
      this.state.champions.delete(champId);
    } else {
      this.state.champions.add(champId);
      const ch = this.championsById[champId];
      if (ch) this.toast(`เพิ่ม ${ch.name_en} เข้าบอร์ดแล้ว — อัปเดตคอมพ์ทันที!`);
    }
    this.renderActiveTray();
    this.renderChampionGrid();
    this.refreshRecommendations();
  },

  renderChampionGrid() {
    const grid = document.getElementById("championGrid");
    const badge = document.getElementById("smartSortBadge");
    if (!grid) return;

    const q = (document.getElementById("champSearch")?.value || "").trim().toLowerCase();
    const costFilter = this.state.champCostFilter;

    // Collect traits currently active on player's selected champions for SMART SYNERGY SORTING!
    const activePlayerTraits = new Set();
    this.state.champions.forEach((cid) => {
      const ch = this.championsById[cid];
      (ch?.traits || []).forEach((t) => activePlayerTraits.add(t));
    });
    const hasSynergySort = activePlayerTraits.size > 0 && !q;
    badge?.classList.toggle("hidden", !hasSynergySort);

    let filtered = this.data.champions.filter((c) => {
      if (costFilter !== "all" && String(c.cost) !== costFilter) return false;
      if (q && !this.matchesQuery(c, q)) return false;
      return true;
    });

    // Smart sort: Selected first -> Synergy-matching units next -> Cost ascending!
    filtered = [...filtered].sort((a, b) => {
      const aSel = this.state.champions.has(a.id) ? 1 : 0;
      const bSel = this.state.champions.has(b.id) ? 1 : 0;
      if (aSel !== bSel) return bSel - aSel;

      if (activePlayerTraits.size > 0) {
        const aSyn = (a.traits || []).filter((t) => activePlayerTraits.has(t)).length;
        const bSyn = (b.traits || []).filter((t) => activePlayerTraits.has(t)).length;
        if (aSyn !== bSyn) return bSyn - aSyn;
      }
      if (a.cost !== b.cost) return a.cost - b.cost;
      return a.name_en.localeCompare(b.name_en);
    });

    grid.innerHTML = filtered
      .map((c) => {
        const isSel = this.state.champions.has(c.id);
        const synCount = (c.traits || []).filter((t) => activePlayerTraits.has(t)).length;
        const isHot = !isSel && synCount > 0;
        const isUnlockable = Boolean(c.unlock_rule);
        return `
        <button class="champ-btn c-cost-${c.cost} ${isSel ? "selected" : ""} ${isHot ? "synergy-hot" : ""}" data-champ-id="${c.id}" title="${c.name_th} (${c.traits.join(" / ")})${isUnlockable ? " — " + c.unlock_condition_th : ""}">
          ${this.imgTag(c.image, c.name_en, "champ-portrait-sm")}
          <div class="champ-btn-info">
            <div class="champ-btn-top">
              <span>${isHot ? "✦ " : ""}${c.name_en}${isUnlockable ? " 🔓" : ""}</span>
              <span class="muted">${c.cost}g</span>
            </div>
            <div class="champ-btn-traits">${c.traits.join(" • ")}</div>
          </div>
        </button>`;
      })
      .join("");

    grid.querySelectorAll(".champ-btn").forEach((btn) => {
      btn.addEventListener("click", () => this.toggleChampionOwned(btn.dataset.champId));
    });
  },

  async refreshRecommendations() {
    const payload = {
      components: this.getFlatComponents(),
      completed_items: this.state.completedItems,
      champions: Array.from(this.state.champions),
      augments: this.state.activeAugments,
      stage: this.state.stage,
      level: this.state.level,
      gold: this.state.gold,
      player_hp: this.state.playerHp,
    };

    let data;
    if (window.GSLocalEngine && this.data) {
      // Runs 100% on-device in 0ms (works offline on iOS .ipa AND PC!)
      data = window.GSLocalEngine.recommendComps(this.data, payload);
    } else {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      data = await res.json();
    }
    this.state.latestRecs = data;

    const nextDynMap = {};
    if (this.state.lockedCompId && this.dynamicCompsById[this.state.lockedCompId]) {
      nextDynMap[this.state.lockedCompId] = this.dynamicCompsById[this.state.lockedCompId];
    }
    (data.dynamic_comps || []).forEach((drec) => {
      if (drec.comp) nextDynMap[drec.comp.id] = drec.comp;
    });
    this.dynamicCompsById = nextDynMap;
    this.populateCompSelectors();

    this.renderInstantCoachHero(data);
    this.renderSlamItems(data.slam_items || []);
    this.renderLockedBanner();
    this.renderActiveCompList();
    this.renderIpadBoardDock(data);
    this.updateMobileFabBadge();
  },

  renderIpadBoardDock(data) {
    const dockBoard = document.getElementById("dockHexBoard");
    const dockName = document.getElementById("dockCompName");
    const dockTips = document.getElementById("dockTipsBox");
    const dockLv = document.getElementById("dockLvLabel");
    const dockOdds = document.getElementById("dockOddsStrip");
    if (!dockBoard) return;

    const allRecs = [...(data.dynamic_comps || []), ...(data.recommendations || [])];
    const focusRec =
      (this.state.lockedCompId && allRecs.find((r) => r.comp_id === this.state.lockedCompId)) ||
      (data.dynamic_comps && data.dynamic_comps[0]) ||
      (data.recommendations && data.recommendations[0]);
    if (!focusRec || !focusRec.comp) return;

    const comp = focusRec.comp;
    if (dockName) dockName.textContent = `${comp.name_th} (${comp.playstyle_th})`;
    dockBoard.innerHTML = this.buildHexGridHtml(comp);
    if (dockTips) {
      dockTips.innerHTML = `
        <div><strong>🎯 ยืนตำแหน่ง:</strong> ${comp.positioning_tips_th}</div>
        <div style="margin-top:4px;" class="muted"><strong>📈 แผนตอนนี้:</strong> ${focusRec.next_action_th}</div>`;
    }
    if (dockLv) dockLv.textContent = String(this.state.level);
    if (dockOdds && this.data?.roll_odds) {
      const row = this.data.roll_odds[this.state.level] || [100, 0, 0, 0, 0];
      dockOdds.innerHTML = row
        .map((pct, i) => `<div class="dock-odd-pill c-cost-${i + 1}"><span>${i + 1}g</span><strong>${pct}%</strong></div>`)
        .join("");
    }
  },

  renderInstantCoachHero(data) {
    const slamEl = document.getElementById("heroSlamBox");
    const buyEl = document.getElementById("heroBuyBox");
    const planEl = document.getElementById("heroPlanBox");
    if (!slamEl || !buyEl || !planEl) return;

    // Pick focus comp: locked comp -> #1 dynamic comp -> #1 meta comp
    const allRecs = [...(data.dynamic_comps || []), ...(data.recommendations || [])];
    const focusRec =
      (this.state.lockedCompId && allRecs.find((r) => r.comp_id === this.state.lockedCompId)) ||
      (data.dynamic_comps && data.dynamic_comps[0]) ||
      (data.recommendations && data.recommendations[0]);

    // 1. Mathematically Best Item Upgrade Right Now (calculated by real DPS/EHP gain!)
    const combat = focusRec?.combat;
    const topSlam = (data.slam_items || [])[0];
    if (combat?.best_upgrade_item_id && this.itemsById[combat.best_upgrade_item_id]) {
      const it = this.itemsById[combat.best_upgrade_item_id];
      slamEl.innerHTML = `
        ${this.imgTag(it.image, it.name_en, "item-icon-md")}
        <div>
          <strong>${it.name_en}</strong> <span class="muted">(${it.name_th})</span>
          <div class="muted" style="color:#fde68a;">${combat.best_upgrade_th}</div>
        </div>`;
    } else if (topSlam) {
      const it = topSlam.item;
      const carryId = focusRec?.comp?.item_holders?.[0]?.champion_id;
      const carry = this.championsById[carryId];
      slamEl.innerHTML = `
        ${this.imgTag(it.image, it.name_en, "item-icon-md")}
        <div>
          <strong>${it.name_en}</strong> <span class="muted">(${it.name_th})</span>
          <div class="muted">${carry ? `ใส่ให้ ${carry.name_en} หรือตัวถือของชั่วคราว` : `Slam Tier ${it.slam_tier}`}</div>
        </div>`;
    } else if (focusRec?.carousel_priority?.length) {
      const c1 = this.componentsById[focusRec.carousel_priority[0]];
      const c2 = this.componentsById[focusRec.carousel_priority[1]];
      slamEl.innerHTML = `<span class="muted">รอชิ้นส่วนเพิ่ม • วงล้อเล็ง:</span>
        ${c1 ? `<span class="pill pill-subtle">${this.imgTag(c1.image, c1.name_en, "item-icon-sm")} ${c1.name_th}</span>` : ""}
        ${c2 ? `<span class="pill pill-subtle">${this.imgTag(c2.image, c2.name_en, "item-icon-sm")} ${c2.name_th}</span>` : ""}`;
    } else {
      slamEl.innerHTML = `<span class="muted">แตะไอเทมดิบด้านซ้ายเพื่อให้โค้ชคำนวณของที่เพิ่ม DPS/EHP สูงสุด</span>`;
    }

    // 2. Top 3 Priority Missing Units to Buy Next (1-tap to mark as bought!)
    if (focusRec) {
      const missing = (focusRec.missing_core || []).slice(0, 3);
      if (missing.length) {
        buyEl.innerHTML = missing
          .map((uid) => {
            const ch = this.championsById[uid];
            return ch
              ? `<button class="hero-buy-btn c-cost-${ch.cost}" data-hero-buy="${ch.id}" title="แตะเมื่อซื้อ ${ch.name_en} แล้ว">
                  ${this.imgTag(ch.image, ch.name_en, "item-icon-sm")}
                  <span>+ ${ch.name_en}</span>
                </button>`
              : "";
          })
          .join("");
        buyEl.querySelectorAll("[data-hero-buy]").forEach((btn) => {
          btn.addEventListener("click", () => this.toggleChampionOwned(btn.dataset.heroBuy));
        });
      } else {
        buyEl.innerHTML = `<span style="color:var(--green);font-weight:600;">✅ ตัวหลักครบทีมแล้ว! เน้นอัปดาวและจัดตำแหน่ง</span>`;
      }

      // 3. Best Mathematical Tactical Advice (combining HP, DPS, EHP, Skills & Econ)
      planEl.innerHTML = `
        <div>
          <div style="font-weight:600;color:#fef08a;">${combat?.best_advice_th || focusRec.next_action_th}</div>
          <div class="muted" style="margin-top:2px;">💰 ${focusRec.next_action_th}</div>
        </div>`;
    }
  },

  renderSlamItems(slamItems) {
    const panel = document.getElementById("slamPanelBox");
    const row = document.getElementById("slamItemsRow");
    const badge = document.getElementById("slamCountBadge");
    if (!panel || !row || !badge) return;

    if (!slamItems.length) {
      panel.classList.add("hidden");
      return;
    }

    panel.classList.remove("hidden");
    badge.textContent = `ผสมได้ ${slamItems.length} ชิ้น`;
    row.innerHTML = slamItems
      .slice(0, 5)
      .map((entry) => {
        const item = entry.item;
        const r1 = this.componentsById[item.recipe[0]];
        const r2 = this.componentsById[item.recipe[1]];
        return `
        <div class="slam-card ${entry.top_comp_fit ? "top-fit" : ""}">
          <div style="display:flex;gap:8px;align-items:center;">
            ${this.imgTag(item.image, item.name_en, "item-icon-md")}
            <div style="min-width:0;flex:1;">
              <div class="slam-card-head">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.name_en}</span>
                <span class="pill pill-gold">${item.slam_tier}</span>
              </div>
              <div class="slam-recipe" style="display:flex;align-items:center;gap:4px;margin-top:2px;">
                ${this.imgTag(r1?.image, r1?.name_en, "item-icon-sm")} +
                ${this.imgTag(r2?.image, r2?.name_en, "item-icon-sm")}
              </div>
            </div>
          </div>
        </div>`;
      })
      .join("");
  },

  renderLockedBanner() {
    const banner = document.getElementById("lockedCompBanner");
    if (!banner) return;
    const comp = this.state.lockedCompId ? this.getCompById(this.state.lockedCompId) : null;
    if (!comp) {
      banner.classList.add("hidden");
      return;
    }
    banner.classList.remove("hidden");
    banner.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;">
        ${this.imgTag(comp.carry_image, comp.name_en, "champ-portrait-sm")}
        <div>
          <strong>📌 เป้าหมายหลักตานี้:</strong>
          <span class="gold-text" style="font-weight:700"> ${comp.name_th}</span>
          <span class="muted"> (${comp.playstyle_th})</span>
        </div>
      </div>
      <div class="comp-actions">
        <button class="btn btn-gold btn-sm" id="bannerOpenBoard">♟️ เปิดบอร์ดใหญ่</button>
        <button class="btn btn-ghost btn-sm" id="bannerUnlock">ปลดล็อก</button>
      </div>`;
    document.getElementById("bannerOpenBoard")?.addEventListener("click", () => {
      this.state.selectedBoardCompId = comp.id;
      document.getElementById("boardCompSelect").value = comp.id;
      this.switchTab("board");
    });
    document.getElementById("bannerUnlock")?.addEventListener("click", () => {
      this.state.lockedCompId = null;
      this.renderLockedBanner();
      this.refreshRecommendations();
    });
  },

  lockComp(compId) {
    const comp = this.getCompById(compId);
    if (!comp) return;
    this.state.lockedCompId = compId;
    this.state.selectedBoardCompId = compId;
    const augSel = document.getElementById("augCompSelect");
    if (augSel) augSel.value = compId;
    const boardSel = document.getElementById("boardCompSelect");
    if (boardSel) boardSel.value = compId;
    this.renderLockedBanner();
    this.renderActiveCompList();
    if (this.state.latestRecs) this.renderInstantCoachHero(this.state.latestRecs);
    this.toast(`ล็อก "${comp.name_th}" เป็นเป้าหมายหลักแล้ว!`);
  },

  renderActiveCompList() {
    if (!this.state.latestRecs) return;
    const list =
      this.state.compMode === "dynamic"
        ? this.state.latestRecs.dynamic_comps || []
        : this.state.latestRecs.recommendations || [];
    this.renderCompCards(list);
  },

  buildHexGridHtml(comp) {
    const holderBisMap = {};
    (comp.item_holders || []).forEach((h) => {
      holderBisMap[h.champion_id] = h.bis || [];
    });
    const boardMap = {};
    (comp.board || []).forEach((u) => {
      boardMap[`${u.row}-${u.col}`] = u;
    });

    let gridHtml = "";
    for (let r = 0; r < 4; r++) {
      gridHtml += `<div class="hex-row ${r % 2 === 1 ? "offset" : ""}">`;
      for (let c = 0; c < 7; c++) {
        const u = boardMap[`${r}-${c}`];
        if (u) {
          const ch = this.championsById[u.champion_id];
          const stars = "★".repeat(u.star || 2);
          const bisList = holderBisMap[u.champion_id] || [];
          const itemsStrip = bisList.length
            ? `<div class="hex-items-strip">${bisList
                .slice(0, 3)
                .map((iid) => {
                  const it = this.itemsById[iid];
                  return it ? this.imgTag(it.image, `${it.name_en} (${it.name_th})`) : "";
                })
                .join("")}</div>`
            : "";

          gridHtml += `
            <div class="hex-wrapper">
              <div class="hex-cell occupied role-${u.role}" title="${ch?.name_en || u.champion_id} (${ch?.name_th || ""}) - ${u.role}">
                ${this.imgTag(ch?.image, ch?.name_en, "hex-portrait")}
                <div class="hex-overlay">
                  <span class="hex-stars">${stars}</span>
                  <span class="hex-name">${ch?.name_en || u.champion_id}</span>
                </div>
              </div>
              ${itemsStrip}
            </div>`;
        } else {
          gridHtml += `<div class="hex-wrapper"><div class="hex-cell"></div></div>`;
        }
      }
      gridHtml += `</div>`;
    }
    return gridHtml;
  },

  renderCompCards(recs) {
    const container = document.getElementById("compList");
    if (!container) return;

    container.innerHTML = recs
      .map((rec) => {
        const comp = rec.comp;
        const tierCls = rec.tier === "S+" ? "tier-Splus" : `tier-${rec.tier}`;
        const isLocked = this.state.lockedCompId === rec.comp_id;
        const isExpanded = this.state.expandedInlineBoardId === rec.comp_id;
        const isStatsOpen = this.state.expandedStatsId === rec.comp_id;
        const combat = rec.combat;

        const holderBisMap = {};
        (comp.item_holders || []).forEach((h) => {
          holderBisMap[h.champion_id] = h.bis || [];
        });
        const boardStarMap = {};
        (comp.board || []).forEach((b) => {
          boardStarMap[b.champion_id] = b.star || 2;
        });

        // Clickable champion portraits directly on the card to toggle "Owned"!
        const unitsHtml = comp.core_units
          .map((uid) => {
            const c = this.championsById[uid];
            const owned = this.state.champions.has(uid);
            const bisList = holderBisMap[uid] || [];
            const star = boardStarMap[uid] || 2;
            const bisHtml = bisList.length
              ? `<div class="unit-bis-strip">${bisList
                  .slice(0, 3)
                  .map((iid) => {
                    const it = this.itemsById[iid];
                    return it ? this.imgTag(it.image, `${it.name_en} (${it.name_th})`) : "";
                  })
                  .join("")}</div>`
              : "";

            return `
            <div class="unit-card-mini clickable" data-toggle-unit="${uid}" title="แตะเพื่อติ๊กว่า ${owned ? "เอาออกจากบอร์ด" : "ซื้อ " + (c?.name_en || uid) + " แล้ว"}">
              <div class="unit-avatar-wrap c-cost-${c?.cost || 1} ${owned ? "owned" : ""}">
                ${this.imgTag(c?.image, c?.name_en)}
                ${star >= 3 ? `<span class="unit-star-badge">★★★</span>` : ""}
                ${owned ? `<span class="unit-owned-badge">✓</span>` : ""}
              </div>
              ${bisHtml}
              <span class="unit-mini-name">${c?.name_en || uid}</span>
            </div>`;
          })
          .join("");

        const carouselHtml = rec.carousel_priority
          .map((cid) => {
            const c = this.componentsById[cid];
            return c
              ? `<span class="pill pill-subtle" style="gap:4px;">${this.imgTag(c.image, c.name_en, "item-icon-sm")} ${c.name_th}</span>`
              : "";
          })
          .join("");

        const bannerStyle = comp.banner_image
          ? `style="background-image:url('${comp.banner_image}')"`
          : "";

        const activeTraitsHtml = (rec.active_traits || comp.active_traits_detail || []).length
          ? `<div class="trait-strip">${(rec.active_traits || comp.active_traits_detail)
              .slice(0, 6)
              .map(
                (t) => `<span class="trait-pill tier-${Math.min(3, t.tier_level || 1)}" title="${t.desc_th || ""}">
                  ${t.image ? this.imgTag(t.image, t.name, "trait-icon-xs") : ""}
                  ${t.name} <strong>${t.count}</strong>${t.next_bp ? `<span class="muted">/${t.next_bp}</span>` : ""}
                </span>`
              )
              .join("")}</div>`
          : "";

        const modePillHtml = rec.is_dynamic
          ? `<span class="dynamic-badge">🧠 ${rec.mode_label_th || "คำนวณสด"}</span>`
          : "";

        const sourcesList = rec.sources || comp.sources || [];
        const sourcesHtml = sourcesList.length
          ? sourcesList.slice(0, 3).map((s) => `<span class="pro-src-badge">★ ${s}</span>`).join("")
          : "";

        const unlocks = rec.unlock_checklist || comp.unlock_checklist || [];
        const unlockBoxHtml = unlocks.length
          ? `<div class="unlock-alert-box">
              ${unlocks
                .map(
                  (u) => `<div class="unlock-row">
                  ${this.imgTag(u.image, u.name_en, `item-icon-sm c-cost-${u.cost}`)}
                  <div class="unlock-info">
                    <div class="unlock-top-line">
                      <strong>${u.name_en} (${u.cost}g)</strong>
                      <span class="unlock-status-pill unlock-status-${u.status || "LOCKED_HARD"}">${u.status_th || "🔒 ยังล็อก"} (${u.progress_pct ?? 0}%)</span>
                    </div>
                    <div class="unlock-bar"><div class="unlock-bar-fill" style="width:${u.progress_pct ?? 0}%"></div></div>
                    <div style="color:#e2e8f0;">${u.progress_th || u.condition_th}</div>
                    <div class="muted" style="font-size:11px;">${u.condition_th}</div>
                  </div>
                </div>`
                )
                .join("")}
            </div>`
          : "";

        const inlineDrawerHtml = isExpanded
          ? `<div class="inline-board-drawer">
              <div class="hex-arena">
                <div class="arena-label">▲ ฝั่งศัตรู ▲</div>
                <div class="hex-board">${this.buildHexGridHtml(comp)}</div>
                <div class="arena-label">▼ ฝั่งเรา ▼</div>
              </div>
              <div class="tips-box" style="margin-top:8px;">
                <div><strong>🎯 ตำแหน่งยืน:</strong> ${comp.positioning_tips_th}</div>
                <div style="margin-top:4px;" class="muted"><strong>📈 แผนเงิน:</strong> ${rec.next_action_th}</div>
              </div>
            </div>`
          : "";

        const combatBarHtml = combat
          ? `<div class="combat-metrics-bar">
              <span class="metric-chip metric-dps" title="ดาเมจรวมทั้งทีม (ตีปกติ + สกิล)">🔥 ${combat.total_dps.toLocaleString()} DPS</span>
              <span class="metric-chip metric-ehp" title="เลือดสุทธิแนวหน้า (รวมเกราะ + กันเวท + โล่ + ฮีล)">🛡️ ${combat.frontline_ehp.toLocaleString()} EHP</span>
              <span class="metric-chip metric-split">📊 AD ${combat.ad_pct}% / AP ${combat.ap_pct}%</span>
              <span class="metric-chip metric-cc">❄️ CC ${combat.total_cc_sec}วิ</span>
              <span class="util-dot ${combat.utilities?.antiheal ? "util-ok" : "util-miss"}">${combat.utilities?.antiheal ? "✓ ตัดฮีล" : "✗ ตัดฮีล"}</span>
              <span class="util-dot ${(combat.ap_pct >= 55 ? combat.utilities?.mr_shred : combat.utilities?.armor_sunder) ? "util-ok" : "util-miss"}">${
                combat.ap_pct >= 55
                  ? combat.utilities?.mr_shred ? "✓ ลดกันเวท" : "✗ ลดกันเวท"
                  : combat.utilities?.armor_sunder ? "✓ เจาะเกราะ" : "✗ เจาะเกราะ"
              }</span>
            </div>
            <div class="best-advice-box">
              <strong>🧠 โค้ชคำนวณแนะนำ:</strong> ${combat.best_advice_th}
            </div>`
          : "";

        const statsDrawerHtml = isStatsOpen && combat
          ? `<div class="stats-drawer">
              <div class="diag-list">
                ${(combat.diagnosis || []).map((d) => `<div class="diag-item">${d}</div>`).join("")}
              </div>
              <div class="unit-stats-scroll">
                <table class="unit-stats-table">
                  <thead>
                    <tr>
                      <th>แชมเปี้ยน</th>
                      <th style="text-align:right;">HP / EHP</th>
                      <th style="text-align:right;">AD / AP / AS</th>
                      <th style="text-align:right;">DPS รวม (สกิล)</th>
                      <th>สกิล & ความถี่</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${(combat.units || [])
                      .map(
                        (u) => `<tr>
                        <td>
                          <div style="display:flex;align-items:center;gap:6px;">
                            ${this.imgTag(u.image, u.name_en, `item-icon-sm c-cost-${u.cost}`)}
                            <div>
                              <strong>${u.name_en}</strong> <span class="gold-text">${"★".repeat(u.star)}</span>
                              <div class="muted" style="font-size:10px;">เกราะ ${u.armor} / กันเวท ${u.mr}</div>
                            </div>
                          </div>
                        </td>
                        <td class="num">
                          <div>${u.hp.toLocaleString()}</div>
                          <div class="metric-ehp" style="font-size:10.5px;">EHP ${u.ehp.toLocaleString()}</div>
                        </td>
                        <td class="num">
                          <div>${u.ad} / ${u.ap}</div>
                          <div class="muted" style="font-size:10.5px;">AS ${u.as}</div>
                        </td>
                        <td class="num">
                          <div class="metric-dps" style="font-weight:700;">${u.total_dps.toLocaleString()}</div>
                          <div class="muted" style="font-size:10px;">สกิล ${u.skill_dps}</div>
                        </td>
                        <td>
                          <div><strong>${u.skill_name_th}</strong> <span class="muted">(${u.casts_per_sec}/วิ)</span></div>
                          <div class="muted" style="font-size:10.5px;">${u.skill_desc_th}</div>
                        </td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>
            </div>`
          : "";

        return `
        <article class="comp-card ${isLocked ? "is-locked" : ""}">
          <div class="comp-card-banner" ${bannerStyle}>
            <div class="comp-card-top" style="margin-bottom:0;">
              <div class="comp-title-wrap">
                <span class="tier-badge ${tierCls}">${rec.tier}</span>
                ${this.imgTag(comp.carry_image, comp.name_en, "champ-portrait-sm")}
                <div>
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <h3 style="font-size:15.5px;text-shadow:0 1px 4px #000;">${comp.name_th}</h3>
                    ${modePillHtml}
                    ${sourcesHtml}
                  </div>
                  <div class="muted" style="color:#cbd5e1;">${comp.playstyle_th} • มีแล้ว <strong>${rec.matched_core.length}/${comp.core_units.length}</strong> ตัว${combat ? ` • พลังสู้ ${combat.combat_power}/100` : ""}</div>
                </div>
              </div>
              <div class="match-meter">
                <div class="score-bar"><div class="score-fill" style="width:${rec.match_score}%"></div></div>
                <span class="score-pill">${rec.match_score}%</span>
              </div>
            </div>
          </div>

          <div class="comp-card-body">
            ${activeTraitsHtml}
            ${combatBarHtml}
            ${unlockBoxHtml}
            <div class="comp-units-row">${unitsHtml}</div>
            <div class="pivot-reason" style="margin-bottom:8px;">💡 ${rec.pivot_reason_th}</div>

            <div class="comp-meta-row">
              <div class="carousel-tags">
                <span class="muted">วงล้อ:</span>
                ${carouselHtml || `<span class="muted">ของครบแล้ว</span>`}
              </div>
              <div class="comp-actions">
                <button class="btn btn-secondary btn-sm" data-inline-stats="${comp.id}">
                  ${isStatsOpen ? "▲ ซ่อนสแตต" : "📊 สแตต & สกิล"}
                </button>
                <button class="btn btn-secondary btn-sm" data-inline-board="${comp.id}">
                  ${isExpanded ? "▲ ซ่อนบอร์ด" : "♟️ ดูบอร์ด 4×7"}
                </button>
                <button class="btn btn-secondary btn-sm" data-lock-comp="${comp.id}">
                  ${isLocked ? "📌 ล็อกอยู่" : "📌 ล็อก"}
                </button>
                <button class="btn btn-gold btn-sm" data-open-board="${comp.id}">
                  บอร์ดใหญ่ →
                </button>
              </div>
            </div>
            ${statsDrawerHtml}
            ${inlineDrawerHtml}
          </div>
        </article>`;
      })
      .join("");

    container.querySelectorAll("[data-toggle-unit]").forEach((el) => {
      el.addEventListener("click", () => this.toggleChampionOwned(el.dataset.toggleUnit));
    });
    container.querySelectorAll("[data-inline-stats]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = btn.dataset.inlineStats;
        this.state.expandedStatsId = this.state.expandedStatsId === cid ? null : cid;
        this.renderActiveCompList();
      });
    });
    container.querySelectorAll("[data-inline-board]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = btn.dataset.inlineBoard;
        this.state.expandedInlineBoardId = this.state.expandedInlineBoardId === cid ? null : cid;
        this.renderActiveCompList();
      });
    });
    container.querySelectorAll("[data-lock-comp]").forEach((btn) => {
      btn.addEventListener("click", () => this.lockComp(btn.dataset.lockComp));
    });
    container.querySelectorAll("[data-open-board]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.state.selectedBoardCompId = btn.dataset.openBoard;
        document.getElementById("boardCompSelect").value = btn.dataset.openBoard;
        this.switchTab("board");
      });
    });
  },

  /* ==================== TAB 3: ITEM MATRIX & BIS ==================== */
  renderItemMatrix() {
    const table = document.getElementById("itemMatrixTable");
    if (!table || !this.data) return;

    const comps = this.data.components;
    const inv = this.state.components;

    const pairMap = {};
    this.data.completed_items.forEach((item) => {
      const [a, b] = item.recipe;
      pairMap[`${a}|${b}`] = item;
      pairMap[`${b}|${a}`] = item;
    });

    const canCraft = (a, b) => {
      if (a === b) return (inv[a] || 0) >= 2;
      return (inv[a] || 0) >= 1 && (inv[b] || 0) >= 1;
    };

    let html = `<thead><tr><th>ไอเทมดิบ</th>${comps
      .map(
        (c) => `<th><div style="display:flex;flex-direction:column;align-items:center;gap:3px;">
          ${this.imgTag(c.image, c.name_en, "item-icon-md")}
          <span>${c.code}</span>
        </div></th>`
      )
      .join("")}</tr></thead><tbody>`;

    comps.forEach((rowComp) => {
      html += `<tr><th><div style="display:flex;align-items:center;gap:6px;white-space:nowrap;">
        ${this.imgTag(rowComp.image, rowComp.name_en, "item-icon-sm")}
        <span>${rowComp.name_th}</span>
      </div></th>`;
      comps.forEach((colComp) => {
        const item = pairMap[`${rowComp.id}|${colComp.id}`];
        const craftable = canCraft(rowComp.id, colComp.id);
        html += `
          <td class="matrix-cell ${craftable ? "craftable-now" : ""}" data-matrix-item="${item?.id || ""}" title="${item?.name_en || ""} (${item?.name_th || ""})">
            <div class="matrix-cell-inner">
              ${this.imgTag(item?.image, item?.name_en, "item-icon-md")}
              <span class="matrix-item-name" style="font-size:10px;line-height:1.15;">${item?.name_en || "-"}</span>
            </div>
          </td>`;
      });
      html += `</tr>`;
    });
    html += `</tbody>`;
    table.innerHTML = html;

    table.querySelectorAll(".matrix-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        const item = this.itemsById[cell.dataset.matrixItem];
        if (!item) return;
        const r1 = this.componentsById[item.recipe[0]];
        const r2 = this.componentsById[item.recipe[1]];
        const usedBy = [];
        this.data.comps.forEach((c) => {
          c.item_holders.forEach((h) => {
            if (h.bis.includes(item.id)) {
              const ch = this.championsById[h.champion_id];
              usedBy.push(`${ch?.name_en || h.champion_id} (${c.name_th})`);
            }
          });
        });

        const box = document.getElementById("matrixDetailCard");
        box.classList.remove("hidden");
        box.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div style="display:flex;align-items:center;gap:12px;">
              ${this.imgTag(item.image, item.name_en, "item-icon-lg")}
              <div>
                <h3>${item.name_en} <span class="gold-text">(${item.name_th})</span></h3>
                <div style="display:flex;align-items:center;gap:6px;margin-top:4px;">
                  <strong>สูตรผสม:</strong>
                  ${this.imgTag(r1?.image, r1?.name_en, "item-icon-sm")} ${r1?.name_th}
                  +
                  ${this.imgTag(r2?.image, r2?.name_en, "item-icon-sm")} ${r2?.name_th}
                </div>
              </div>
            </div>
            <span class="pill pill-gold">Slam Tier: ${item.slam_tier} • ${item.role}</span>
          </div>
          <p style="margin-top:10px;">${item.desc_th}</p>
          <p style="margin-top:6px;" class="muted"><strong>แชมเปี้ยนที่ใช้เป็นของหลัก (BiS):</strong> ${
            usedBy.length ? usedBy.join(" • ") : "ใช้เป็นไอเทมยืดหยุ่นได้หลายตัว"
          }</p>`;
      });
    });
  },

  renderBisLookup() {
    const container = document.getElementById("bisList");
    const badge = document.getElementById("bisCountBadge");
    if (!container || !this.data) return;

    const q = (document.getElementById("bisSearchInput")?.value || "").trim().toLowerCase();
    const roleFilter = this.state.bisRoleFilter || "all";
    const costFilter = this.state.bisCostFilter || "all";
    const inv = this.state.components;

    const canCraftItem = (it) => {
      if (!it || !it.recipe || it.recipe.length !== 2) return false;
      const [a, b] = it.recipe;
      if (a === b) return (inv[a] || 0) >= 2;
      return (inv[a] || 0) >= 1 && (inv[b] || 0) >= 1;
    };

    const filtered = this.data.champions.filter((ch) => {
      const cb = ch.computed_bis;
      if (!cb) return false;
      if (costFilter !== "all" && String(ch.cost) !== costFilter) return false;
      if (roleFilter === "tank" && cb.archetype !== "TANK") return false;
      if (roleFilter === "carry" && cb.archetype === "TANK") return false;
      if (roleFilter === "unlock" && !ch.unlock_rule) return false;

      if (q) {
        const bisObjs = (cb.bis || []).map((id) => this.itemsById[id]).filter(Boolean);
        const subObjs = (cb.substitutes || []).map((id) => this.itemsById[id]).filter(Boolean);
        const hay = [
          ch.name_en,
          ch.name_th,
          ...(ch.traits || []),
          ch.role,
          ch.unlock_condition_th || "",
          ...bisObjs.map((i) => `${i.name_en} ${i.name_th}`),
          ...subObjs.map((i) => `${i.name_en} ${i.name_th}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Sort highest cost / Pro verified first, or cost descending so key carries appear cleanly
    filtered.sort((a, b) => {
      const aCraft = (a.computed_bis?.bis || []).filter((id) => canCraftItem(this.itemsById[id])).length;
      const bCraft = (b.computed_bis?.bis || []).filter((id) => canCraftItem(this.itemsById[id])).length;
      if (aCraft !== bCraft) return bCraft - aCraft;
      if (a.cost !== b.cost) return b.cost - a.cost;
      return a.name_en.localeCompare(b.name_en);
    });

    if (badge) badge.textContent = `แสดง ${filtered.length} / ${this.data.champions.length} ตัวละคร`;

    container.innerHTML =
      filtered
        .map((ch) => {
          const cb = ch.computed_bis;
          const bisObjs = (cb.bis || []).map((id) => this.itemsById[id]).filter(Boolean);
          const subObjs = (cb.substitutes || []).map((id) => this.itemsById[id]).filter(Boolean);
          const isTank = cb.archetype === "TANK";

          return `
          <div class="bis-card c-cost-${ch.cost}">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
              ${this.imgTag(ch.image, ch.name_en, `champ-portrait-md c-cost-${ch.cost}`)}
              <div style="min-width:0;flex:1;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap;">
                  <strong>${ch.name_en} <span class="muted">(${ch.name_th})</span></strong>
                  <div style="display:flex;gap:4px;">
                    ${cb.is_pro_verified ? `<span class="pro-src-badge">★ Pro</span>` : ""}
                    ${ch.unlock_rule ? `<span class="pill pill-subtle" title="${ch.unlock_condition_th}">🔓 ปลดล็อก</span>` : ""}
                    <span class="pill pill-gold">${ch.cost}g</span>
                  </div>
                </div>
                <div class="muted">${(ch.traits || []).join(" • ")} | ${ch.role}</div>
              </div>
            </div>

            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:6px;">
              ${bisObjs
                .map((i) => {
                  const craft = canCraftItem(i);
                  return `<span class="bis-item-chip ${craft ? "craftable-now" : ""}" title="${i.name_th}${craft ? " (ผสมได้ทันที!)" : ""}">
                    ${this.imgTag(i.image, i.name_en, "item-icon-sm")} ${i.name_en}${craft ? " ⚡" : ""}
                  </span>`;
                })
                .join("")}
            </div>

            <div class="bis-gain-line">
              <span class="metric-dps">🔥 DPS ${cb.base_dps}→${cb.bis_dps} (+${cb.dps_gain_pct}%)</span>
              <span class="metric-ehp">🛡️ EHP ${cb.base_ehp.toLocaleString()}→${cb.bis_ehp.toLocaleString()} (+${cb.ehp_gain_pct}%)</span>
            </div>
            <div class="muted" style="font-size:11px;margin-bottom:6px;">${cb.reason_th}</div>

            ${
              ch.unlock_rule
                ? `<div class="muted" style="font-size:11px;color:#d8b4fe;margin-bottom:6px;">${ch.unlock_condition_th}</div>`
                : ""
            }

            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
              <span class="muted" style="font-size:11px;">ของทดแทน:</span>
              ${subObjs
                .map(
                  (i) => `<span class="chip" style="padding:1px 6px;font-size:10.5px;">${this.imgTag(i.image, i.name_en, "item-icon-sm")} ${i.name_en}</span>`
                )
                .join("")}
            </div>
          </div>`;
        })
        .join("") || `<p class="muted">ไม่พบแชมเปี้ยนหรือไอเทมที่ค้นหา</p>`;
  },

  /* ==================== TAB 2: AUGMENT ADVISOR ==================== */
  setAugmentSlot(slotIdx, augId) {
    const aug = this.augmentsById[augId];
    if (!aug) return;
    this.state.augSlots[slotIdx] = augId;
    const inp = document.querySelector(`.aug-slot-input[data-slot="${slotIdx}"]`);
    if (inp) inp.value = `${aug.name_en} (${aug.name_th})`;
    const prev = document.getElementById(`augSlotPreview${slotIdx}`);
    if (prev) {
      prev.innerHTML = `
        <div style="display:flex;gap:10px;align-items:flex-start;">
          ${this.imgTag(aug.image, aug.name_en, `aug-icon-md aug-border-${aug.rarity}`)}
          <div>
            <span class="rarity-${aug.rarity}" style="font-weight:700">${aug.rarity}</span> •
            Tier <strong>${aug.tier}</strong> • สาย ${aug.category}
            <div style="margin-top:3px;">${aug.desc_th}</div>
          </div>
        </div>`;
    }
    this.compareAugmentSlots();
  },

  async compareAugmentSlots() {
    const ids = this.state.augSlots.filter(Boolean);
    const out = document.getElementById("augCompareResult");
    if (!out) return;
    if (!ids.length) {
      out.innerHTML = "";
      return;
    }

    const selComp =
      document.getElementById("augCompSelect")?.value ||
      this.state.lockedCompId ||
      this.state.latestRecs?.dynamic_comps?.[0]?.comp_id ||
      this.state.latestRecs?.recommendations?.[0]?.comp_id ||
      null;
    const customCompObj = selComp && this.dynamicCompsById[selComp] ? this.dynamicCompsById[selComp] : null;

    const reqBody = {
      augment_ids: ids,
      selected_comp_id: selComp,
      stage: this.state.stage,
      custom_comp: customCompObj,
    };
    let data;
    if (window.GSLocalEngine && this.data) {
      data = window.GSLocalEngine.compareAugments(this.data, reqBody);
    } else {
      const res = await fetch("/api/augments/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reqBody),
      });
      data = await res.json();
    }

    out.innerHTML = (data.ranked || [])
      .map(
        (entry, idx) => `
      <div class="aug-verdict-card verdict-${entry.verdict_badge}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span class="verdict-badge ${entry.verdict_badge}">#${idx + 1} ${entry.verdict_th}</span>
          <strong class="gold-text" style="font-size:16px;">${entry.score} คะแนน</strong>
        </div>
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:6px;">
          ${this.imgTag(entry.augment.image, entry.augment.name_en, `aug-icon-lg aug-border-${entry.augment.rarity}`)}
          <div>
            <h3 style="font-size:15px;">${entry.augment.name_en}</h3>
            <div class="muted">${entry.augment.name_th} • <span class="rarity-${entry.augment.rarity}">${entry.augment.rarity}</span> • Tier ${entry.augment.tier}</div>
          </div>
        </div>
        <p style="font-size:12.5px;margin:6px 0;">${entry.augment.desc_th}</p>
        <ul style="padding-left:18px;font-size:12px;color:#cbd5e1;margin-bottom:10px;">
          ${entry.reasons_th.map((r) => `<li>${r}</li>`).join("")}
          <li>${entry.augment.when_to_pick_th}</li>
        </ul>
        <button class="btn btn-gold btn-sm" data-pick-aug="${entry.augment.id}">
          ✅ เลือกชิ้นนี้เข้าเกม
        </button>
      </div>`
      )
      .join("");

    out.querySelectorAll("[data-pick-aug]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const aid = btn.dataset.pickAug;
        if (!this.state.activeAugments.includes(aid)) {
          this.state.activeAugments.push(aid);
        }
        this.renderActiveTray();
        this.refreshRecommendations();
        this.toast(`บันทึก Augment "${this.augmentsById[aid]?.name_th}" เข้าเกมแล้ว!`);
      });
    });
  },

  renderAugmentTierList() {
    const container = document.getElementById("augTierList");
    if (!container || !this.data) return;
    const q = (document.getElementById("augTierSearch")?.value || "").trim().toLowerCase();
    const rarity = this.state.augRarityFilter;

    const list = this.data.augments.filter((a) => {
      if (rarity !== "all" && a.rarity !== rarity) return false;
      if (q && !this.matchesQuery(a, q)) return false;
      return true;
    });

    container.innerHTML = list
      .map(
        (a) => `
      <div class="aug-card">
        <div style="display:flex;gap:10px;align-items:flex-start;">
          ${this.imgTag(a.image, a.name_en, `aug-icon-md aug-border-${a.rarity}`)}
          <div style="min-width:0;flex:1;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong>${a.name_en}</strong>
              <span class="tier-badge ${a.tier === "S+" ? "tier-Splus" : `tier-${a.tier}`}">${a.tier}</span>
            </div>
            <div class="muted" style="margin:2px 0;">
              ${a.name_th} • <span class="rarity-${a.rarity}">${a.rarity}</span> • ${a.category}
            </div>
          </div>
        </div>
        <p style="font-size:12px;margin:7px 0 5px;">${a.desc_th}</p>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <span class="muted" style="font-size:11px;">${a.when_to_pick_th}</span>
          <button class="link-btn" data-quick-slot="${a.id}">+ เทียบ</button>
        </div>
      </div>`
      )
      .join("");

    container.querySelectorAll("[data-quick-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const emptyIdx = this.state.augSlots.findIndex((s) => !s);
        const idx = emptyIdx === -1 ? 2 : emptyIdx;
        this.setAugmentSlot(idx, btn.dataset.quickSlot);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  },

  /* ==================== TAB 4: FULL HEX BOARD & LEVELING ==================== */
  renderBoardView() {
    if (!this.data) return;
    const comp =
      this.getCompById(this.state.selectedBoardCompId) ||
      Object.values(this.dynamicCompsById)[0] ||
      this.data.comps[0];
    if (!comp) return;

    const metaEl = document.getElementById("boardCompMeta");
    metaEl.innerHTML = `
      <span class="pill pill-gold">Tier ${comp.tier}</span>
      <span class="pill pill-subtle">${comp.playstyle_th}</span>
      ${(comp.trait_breakpoints || []).map((t) => `<span class="pill pill-subtle">${t}</span>`).join("")}
    `;

    document.getElementById("hexBoard").innerHTML = this.buildHexGridHtml(comp);

    document.getElementById("boardTipsBox").innerHTML = `
      <div style="margin-bottom:8px;"><strong>🎯 ทริคจัดตำแหน่ง:</strong> ${comp.positioning_tips_th}</div>
      <div><strong>🔓 เคล็ดลับ Set 19 / Unlock:</strong> ${comp.unlock_notes_th || "-"}</div>
    `;

    const recEntry =
      this.state.latestRecs?.dynamic_comps?.find((r) => r.comp_id === comp.id) ||
      this.state.latestRecs?.recommendations?.find((r) => r.comp_id === comp.id);
    document.getElementById("liveActionCallout").innerHTML = `
      <strong>สถานะปัจจุบัน (สเตจ ${this.state.stage} • Lv.${this.state.level} • ${this.state.gold}G):</strong><br/>
      ${recEntry ? recEntry.next_action_th : comp.summary_th}
    `;

    document.getElementById("levelingTimeline").innerHTML = (comp.leveling_plan || [])
      .map(
        (step) => `
      <div class="timeline-item">
        <span class="timeline-stage">${step.stage} (Lv.${step.level})</span>
        <span>${step.action}</span>
      </div>`
      )
      .join("");

    const odds = this.data.roll_odds || {};
    let oddsHtml = `<thead><tr><th>Lv</th><th>1g</th><th>2g</th><th>3g</th><th>4g</th><th>5g</th></tr></thead><tbody>`;
    Object.keys(odds)
      .map(Number)
      .sort((a, b) => a - b)
      .forEach((lv) => {
        if (lv < 3 && lv !== this.state.level) return;
        const row = odds[lv];
        oddsHtml += `<tr class="${lv === this.state.level ? "current-lv" : ""}">
          <td>Lv.${lv}</td>
          ${row.map((v) => `<td>${v}%</td>`).join("")}
        </tr>`;
      });
    oddsHtml += `</tbody>`;
    document.getElementById("rollOddsTable").innerHTML = oddsHtml;

    document.getElementById("boardItemHolders").innerHTML = (comp.item_holders || [])
      .map((h) => {
        const ch = this.championsById[h.champion_id];
        const bisIcons = h.bis
          .map((id) => {
            const it = this.itemsById[id];
            return it
              ? `<span class="chip" style="padding:2px 6px;">${this.imgTag(it.image, it.name_en, "item-icon-sm")} ${it.name_en}</span>`
              : id;
          })
          .join(" ");
        const subIcons = (h.substitutes || [])
          .map((id) => {
            const it = this.itemsById[id];
            return it ? this.imgTag(it.image, `${it.name_en} (${it.name_th})`, "item-icon-sm") : "";
          })
          .join(" ");
        return `
        <div class="holder-row">
          <div style="display:flex;align-items:center;gap:9px;margin-bottom:6px;">
            ${this.imgTag(ch?.image, ch?.name_en, `champ-portrait-sm c-cost-${ch?.cost || 4}`)}
            <div>
              <strong>${ch?.name_en || h.champion_id}</strong> <span class="muted">(${ch?.name_th || ""})</span>
              <div class="muted">${h.role_th}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:4px;">
            <span class="gold-text" style="font-weight:600;">BiS:</span> ${bisIcons}
          </div>
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span class="muted">ทดแทนได้:</span> ${subIcons || "-"}
          </div>
        </div>`;
      })
      .join("");
  },

  /* ==================== APPLY SCANNER RESULTS ==================== */
  applyDetectedState(detected) {
    if (detected.stage && document.querySelector(`#stageSelect option[value="${detected.stage}"]`)) {
      this.state.stage = detected.stage;
      document.getElementById("stageSelect").value = detected.stage;
    }
    if (detected.level >= 1 && detected.level <= 10) {
      this.state.level = detected.level;
      document.getElementById("levelSelect").value = String(detected.level);
    }
    if (typeof detected.gold === "number" && detected.gold > 0) {
      this.state.gold = detected.gold;
      document.getElementById("goldInput").value = String(detected.gold);
    }
    if (typeof detected.hp === "number" && detected.hp > 0) {
      this.state.playerHp = Math.max(1, Math.min(100, detected.hp));
      const hpInp = document.getElementById("hpInput");
      if (hpInp) hpInp.value = String(this.state.playerHp);
    }
    if (Array.isArray(detected.detected_components) && detected.detected_components.length) {
      const nextMap = {};
      detected.detected_components.forEach((id) => {
        nextMap[id] = (nextMap[id] || 0) + 1;
      });
      this.state.components = nextMap;
    }
    if (Array.isArray(detected.detected_completed_items) && detected.detected_completed_items.length) {
      this.state.completedItems = [...detected.detected_completed_items];
    }
    if (Array.isArray(detected.detected_champions) && detected.detected_champions.length) {
      detected.detected_champions.forEach((id) => this.state.champions.add(id));
    }
    if (Array.isArray(detected.detected_augment_ids) && detected.detected_augment_ids.length) {
      detected.detected_augment_ids.slice(0, 3).forEach((aid, idx) => {
        this.setAugmentSlot(idx, aid);
      });
    }

    this.renderAllStatic();
    this.refreshRecommendations();
    this.renderBoardView();
    this.toast("นำข้อมูลจากภาพหน้าจอเข้าสู่ระบบเรียบร้อยแล้ว!");
  },

  toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
  },
};

window.GSApp = GSApp;
document.addEventListener("DOMContentLoaded", () => GSApp.init());
