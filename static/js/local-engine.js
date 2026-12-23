/* Golden Spatula Tactical Companion — 100% Offline Standalone JS Engine (iOS Capacitor + Web)
 * Mirrors app/engine.py: Dynamic Flex Synthesis, Combat Stat & Skill Simulation,
 * 27-Champion Unlock Quest Evaluator, 3-Slot Augment Comparator, Offline OCR Fuzzy Matcher,
 * and Direct Gemini Vision Coach API.
 */

(function (global) {
  "use strict";

  const ROLL_ODDS = {
    1: [100, 0, 0, 0, 0],
    2: [100, 0, 0, 0, 0],
    3: [75, 25, 0, 0, 0],
    4: [55, 30, 15, 0, 0],
    5: [45, 33, 20, 2, 0],
    6: [30, 40, 25, 5, 0],
    7: [19, 30, 40, 10, 1],
    8: [18, 27, 32, 20, 3],
    9: [15, 20, 25, 30, 10],
    10: [5, 10, 20, 40, 25],
  };

  const TIER_BASE_SCORE = { "S+": 96, S: 90, A: 78, B: 65, C: 52 };

  const STAGE_BENCHMARKS = {
    1: { dps: 280, ehp: 3500 },
    2: { dps: 680, ehp: 8500 },
    3: { dps: 1250, ehp: 15500 },
    4: { dps: 1950, ehp: 24000 },
    5: { dps: 2650, ehp: 32500 },
  };

  const STAR_HP_MULT = { 1: 1.0, 2: 1.8, 3: 3.24 };
  const STAR_AD_MULT = { 1: 1.0, 2: 1.5, 3: 2.25 };

  const ARCHETYPE_IDEAL_ITEMS = {
    AD_RANGED: ["guinsoos", "infinity_edge", "last_whisper", "giant_slayer", "deathblade", "red_buff", "runaans"],
    AD_MELEE: ["bloodthirster", "titans", "edge_of_night", "infinity_edge", "steraks", "hoj", "quicksilver"],
    AP_CASTER: ["blue_buff", "shojin", "rabadons", "jeweled_gauntlet", "nashors", "archangels", "morello", "gunblade"],
    AP_MELEE: ["jeweled_gauntlet", "hoj", "bloodthirster", "crownguard", "rabadons", "ionic_spark_item", "titans"],
    HYBRID_AS: ["guinsoos", "nashors", "gunblade", "giant_slayer", "red_buff", "statikk", "rabadons"],
    TANK: ["warmogs", "gargoyle", "crownguard", "sunfire", "redemption", "ionic_spark_item", "evenshroud", "dragons_claw", "bramble", "steadfast", "protectors_vow"],
  };

  const EMBLEM_TRAIT_MAP = {
    pentakill_emblem: "Pentakill",
    heartsteel_emblem: "Heartsteel",
    kda_emblem: "K/DA",
    ionic_emblem: "Ionic Spark",
    illbeats_emblem: "Illbeats",
    beachpop_emblem: "Beach Pop",
    truedamage_emblem: "True Damage",
    swiftstriker_emblem: "Swiftstriker",
  };

  const COMPONENT_ARCHETYPE_HINTS = {
    bf_sword: ["AD_RANGED", "AD_MELEE"],
    recurve_bow: ["AD_RANGED", "HYBRID_AS"],
    rod: ["AP_CASTER", "AP_MELEE", "HYBRID_AS"],
    tear: ["AP_CASTER", "TANK"],
    chain_vest: ["TANK", "AD_MELEE"],
    negatron: ["TANK", "AD_MELEE"],
    belt: ["TANK", "AP_CASTER"],
    gloves: ["AD_RANGED", "AD_MELEE", "AP_CASTER", "AP_MELEE"],
    spatula: ["AD_RANGED", "AP_CASTER", "AD_MELEE"],
  };

  function countList(arr) {
    const map = {};
    for (const x of arr || []) map[x] = (map[x] || 0) + 1;
    return map;
  }

  function cloneMap(m) {
    return Object.assign({}, m);
  }

  function unique(arr) {
    return Array.from(new Set(arr));
  }

  function normalizeText(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9ก-๙]+/g, " ")
      .trim();
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const lenA = a.length;
    const lenB = b.length;
    const dp = new Array(lenB + 1).fill(0);
    let maxMatch = 0;
    for (let i = 1; i <= lenA; i++) {
      let prev = 0;
      for (let j = 1; j <= lenB; j++) {
        const tmp = dp[j];
        if (a[i - 1] === b[j - 1]) {
          dp[j] = prev + 1;
          if (dp[j] > maxMatch) maxMatch = dp[j];
        } else {
          dp[j] = Math.max(dp[j], dp[j - 1]);
        }
        prev = tmp;
      }
    }
    return (2 * dp[lenB]) / (lenA + lenB);
  }

  function getCraftableItems(data, components) {
    const inv = countList(components);
    const out = [];
    for (const item of data.completed_items || []) {
      const r = item.recipe || [];
      if (r.length !== 2) continue;
      const [c1, c2] = r;
      const ok = c1 === c2 ? (inv[c1] || 0) >= 2 : (inv[c1] || 0) >= 1 && (inv[c2] || 0) >= 1;
      if (ok) out.push(item);
    }
    return out;
  }

  function champProfile(ch) {
    const offRole = (ch.official_role || "").toLowerCase();
    const role = (ch.role || "").toLowerCase();
    const traits = new Set(ch.traits || []);
    const rng = Number((ch.stats || {}).range ?? (role.includes("tank") ? 1 : 4));

    const isTankRole = offRole.includes("tank") || role.includes("tank");
    let isFrontline = false;
    if (isTankRole) isFrontline = true;
    else if (rng >= 3) isFrontline = false;
    else {
      isFrontline =
        role.includes("bruiser") ||
        role.includes("boss") ||
        traits.has("Frontman") ||
        traits.has("Bodyguard") ||
        traits.has("Juggernaut");
    }

    const isMelee =
      rng <= 2 &&
      !isTankRole &&
      (offRole.includes("fighter") ||
        offRole.includes("assassin") ||
        offRole.includes("time") ||
        role.includes("melee") ||
        role.includes("assassin") ||
        role.includes("fighter") ||
        role.includes("bruiser") ||
        role.includes("boss"));

    const isCarry =
      !isTankRole &&
      !role.includes("support") &&
      (offRole.includes("marksman") ||
        offRole.includes("caster") ||
        offRole.includes("fighter") ||
        offRole.includes("assassin") ||
        offRole.includes("specialist") ||
        role.includes("carry") ||
        role.includes("assassin") ||
        role.includes("boss") ||
        ((ch.cost || 1) >= 4 && !isFrontline));

    let archetype = "AD_RANGED";
    if (isTankRole || (isFrontline && !isCarry)) archetype = "TANK";
    else if (offRole.includes("magicmarksman") || role.includes("ap/as") || role.includes("hybrid"))
      archetype = "HYBRID_AS";
    else if (offRole.includes("magicfighter") || offRole.includes("magicassassin") || (role.includes("ap") && isMelee))
      archetype = "AP_MELEE";
    else if (
      offRole.includes("attackfighter") ||
      offRole.includes("attackassassin") ||
      offRole.includes("attackspecialist_time") ||
      (isMelee && !role.includes("ap"))
    )
      archetype = "AD_MELEE";
    else if (offRole.includes("magiccaster") || offRole.includes("magicspecialist") || role.includes("ap"))
      archetype = "AP_CASTER";
    else if (
      offRole.includes("attackmarksman") ||
      offRole.includes("attackcaster") ||
      offRole.includes("hybridspecialist") ||
      offRole.includes("attackspecialist") ||
      role.includes("ad")
    )
      archetype = "AD_RANGED";
    else if (traits.has("Arcanist") || traits.has("Prodigy")) archetype = "AP_CASTER";
    else archetype = "AD_RANGED";

    return { is_frontline: isFrontline, is_melee: isMelee, is_carry: isCarry, archetype };
  }

  function computeTraitBonuses(activeTraits) {
    const b = {
      team_hp: 0,
      front_hp: 0,
      team_armor: 0,
      team_mr: 0,
      front_durability: 0,
      team_ap: 0,
      team_ad_pct: 0,
      team_as_pct: 0,
      team_crit_pct: 0,
      team_dmg_amp: 0,
      team_mana_regen: 0,
      front_shield: 0,
      omnivamp: 0,
      spell_crit: 0,
    };
    const pick = (arr, lvl) => arr[Math.min(Math.max(lvl - 1, 0), arr.length - 1)];

    for (const t of activeTraits || []) {
      const name = t.name || "";
      const lvl = Math.max(1, Number(t.tier_level || 1));
      if (name === "Frontman") {
        b.team_hp += pick([140, 280, 500], lvl);
        b.front_hp += pick([220, 480, 880], lvl);
      } else if (name === "Bodyguard") {
        const v = pick([24, 48, 80], lvl);
        b.team_armor += v;
        b.team_mr += v;
      } else if (name === "Juggernaut") b.front_durability += pick([0.16, 0.28, 0.4], lvl);
      else if (name === "Arcanist") b.team_ap += pick([25, 52, 88], lvl);
      else if (name === "Swiftstriker") b.team_as_pct += pick([22, 48, 85], lvl);
      else if (name === "Hitmaker") b.team_ad_pct += pick([20, 42], lvl);
      else if (name === "Prodigy") b.team_mana_regen += pick([2.0, 4.5], lvl);
      else if (name === "Renegade") {
        b.team_crit_pct += pick([22, 42], lvl);
        b.team_dmg_amp += pick([10, 22], lvl);
        b.spell_crit = 1;
      } else if (name === "Slayer") {
        b.team_as_pct += pick([15, 30], lvl);
        b.omnivamp += pick([15, 28], lvl);
      } else if (name === "Choreographer") {
        b.front_shield += pick([240, 480], lvl);
        b.team_dmg_amp += pick([14, 28], lvl);
      } else if (name === "Trickshot") b.team_dmg_amp += pick([12, 26], lvl);
      else if (name === "K/DA") {
        b.team_hp += pick([140, 280, 460], lvl);
        b.team_ap += pick([14, 28, 46], lvl);
        b.team_ad_pct += pick([12, 24, 40], lvl);
      } else if (name === "Ionic Spark") {
        b.team_hp += pick([180, 360, 620, 1100], lvl);
        b.team_ap += pick([12, 24, 42, 75], lvl);
      } else if (name === "Pentakill") {
        b.front_durability += pick([0.1, 0.18, 0.28], lvl);
        b.team_dmg_amp += pick([12, 24, 42], lvl);
      } else if (name === "True Damage") b.team_dmg_amp += pick([14, 28, 45], lvl);
      else if (name === "Beach Pop") {
        b.team_as_pct += pick([14, 28, 48], lvl);
        b.team_mana_regen += pick([1.5, 3.0, 5.0], lvl);
      } else if (name === "Heartsteel") {
        b.team_hp += pick([100, 220, 450], lvl);
        b.team_dmg_amp += pick([8, 18, 35], lvl);
      } else if (name === "Classical") b.team_dmg_amp += pick([12, 26, 48], lvl);
      else if (name === "Rock") {
        b.team_ad_pct += pick([14, 28, 48], lvl);
        b.team_ap += pick([14, 28, 48], lvl);
      } else if (name === "Jazz") {
        b.team_hp += 120 * lvl;
        b.team_dmg_amp += 10 * lvl;
      } else if (["Gu Feng", "Hyperpop", "Illbeats", "EDM", "Encore"].includes(name)) {
        b.team_as_pct += 12 * lvl;
        b.team_dmg_amp += 10 * lvl;
      } else if (t.type === "unique") {
        b.team_dmg_amp += 5;
      }
    }
    return b;
  }

  function simulateUnitStats(ch, star, itemIds, itemsById, tb) {
    const st = ch.stats || {};
    const sk = ch.skill || {};
    const prof = champProfile(ch);
    const isFront = prof.is_frontline;

    const baseHp = Number(st.hp || 750) * (STAR_HP_MULT[star] || 1.8);
    const baseAd = Number(st.ad || 60) * (STAR_AD_MULT[star] || 1.5);
    const baseAs = Number(st.as || 0.75);
    let armor = Number(st.armor || 35) + tb.team_armor;
    let mr = Number(st.mr || 35) + tb.team_mr;
    const manaMax = Number(st.mana_max || 65);

    let hp = baseHp + tb.team_hp + (isFront ? tb.front_hp : 0);
    let adPct = tb.team_ad_pct;
    let asPct = tb.team_as_pct;
    let ap = 100 + tb.team_ap;
    let critPct = 25 + tb.team_crit_pct;
    let dmgAmp = tb.team_dmg_amp;
    let manaRegen = tb.team_mana_regen;
    let manaPerAtk = 10;
    let manaDiscount = 0;
    let durability = isFront ? tb.front_durability : 0;
    let shield = Number(sk.shield || 0) * (STAR_AD_MULT[star] || 1.5) + (isFront ? tb.front_shield : 0);
    const heal = Number(sk.heal || 0) * (STAR_AD_MULT[star] || 1.5);
    let spellCrit = Boolean(tb.spell_crit);
    const itemUtils = new Set();

    for (const iid of itemIds || []) {
      const it = itemsById[iid];
      if (!it) continue;
      const ist = it.stats || {};
      hp += Number(ist.hp || 0);
      adPct += Number(ist.ad_pct || 0);
      asPct += Number(ist.as_pct || 0);
      ap += Number(ist.ap || 0);
      armor += Number(ist.armor || 0);
      mr += Number(ist.mr || 0);
      critPct += Number(ist.crit_pct || 0);
      dmgAmp += Number(ist.dmg_amp || 0);
      manaRegen += Number(ist.mana_regen || 0);
      manaPerAtk += Number(ist.mana_per_attack || 0);
      manaDiscount += Number(ist.mana_discount || 0);
      durability += Number(ist.durability || 0) / 100;
      if (ist.shield_pct_hp) shield += hp * (Number(ist.shield_pct_hp) / 100);
      if (ist.spell_crit) spellCrit = true;
      for (const u of ist.utility || []) itemUtils.add(u);
    }

    durability = Math.min(0.65, durability);
    const finalAd = baseAd * (1 + adPct / 100);
    const finalAs = Math.min(3.5, baseAs * (1 + asPct / 100));
    const critRate = Math.min(1.0, critPct / 100);
    const critMult = 1 + critRate * 0.4;
    const ampMult = 1 + dmgAmp / 100;

    const avgDef = (armor + mr) / 2;
    const mitigation = (1 + avgDef / 100) / Math.max(0.35, 1 - durability);
    const ehp = (hp + heal * 1.2) * mitigation + shield * (1 + avgDef / 140);

    const offRole = (ch.official_role || "").toLowerCase();
    let castsPerSec;
    if (offRole.includes("ammo") && manaMax > 0 && manaMax <= 10) {
      castsPerSec = Math.min(1.5, finalAs / Math.max(1, manaMax));
    } else if (offRole.includes("time") && manaMax > 0 && manaMax <= 10) {
      castsPerSec = Math.min(1.0, 1 / Math.max(2, manaMax));
    } else if (offRole.includes("manaless") || manaMax <= 0) {
      castsPerSec = 0.28;
    } else {
      const effManaMax = Math.max(20, manaMax - manaDiscount);
      const manaPerSec = finalAs * manaPerAtk + manaRegen + (isFront ? 7 : 1);
      castsPerSec = Math.min(1.2, manaPerSec / effManaMax);
    }

    const autoDps = finalAd * finalAs * critMult * ampMult;
    const dmgs = sk.base_dmg || [200, 320, 550];
    const skillBase = Number(dmgs[Math.min(Math.max(star - 1, 0), dmgs.length - 1)]);
    const targets = Number(sk.targets || 1.5);
    const dtype = sk.damage_type || "AP";

    let skillRaw = skillBase * (ap / 100);
    if (dtype === "AD") skillRaw = skillBase * (1 + adPct / 110);
    else if (dtype === "Hybrid") skillRaw = skillBase * ((ap / 100) * 0.55 + (1 + adPct / 110) * 0.45);

    const skillDps = skillRaw * (0.75 + 0.25 * targets) * castsPerSec * (spellCrit ? critMult : 1) * ampMult;
    const totalDps = autoDps + skillDps;
    const physDps = autoDps + (dtype === "AD" ? skillDps : dtype === "Hybrid" ? skillDps * 0.5 : 0);
    const magDps = dtype === "AP" ? skillDps : dtype === "Hybrid" ? skillDps * 0.5 : 0;

    return {
      champion_id: ch.id,
      name_en: ch.name_en,
      name_th: ch.name_th,
      cost: ch.cost || 1,
      star,
      image: ch.image || "",
      is_frontline: isFront,
      items: itemIds || [],
      hp: Math.round(hp),
      armor: Math.round(armor),
      mr: Math.round(mr),
      shield: Math.round(shield),
      ehp: Math.round(ehp),
      ad: Math.round(finalAd),
      as: Math.round(finalAs * 100) / 100,
      ap: Math.round(ap),
      casts_per_sec: Math.round(castsPerSec * 100) / 100,
      auto_dps: Math.round(autoDps),
      skill_dps: Math.round(skillDps),
      total_dps: Math.round(totalDps),
      phys_dps: Math.round(physDps),
      mag_dps: Math.round(magDps),
      cc_sec: Number(sk.cc_sec || 0),
      skill_name_th: sk.name_th || "",
      skill_desc_th: sk.desc_th || "",
      skill_tags: unique([...(sk.tags || []), ...Array.from(itemUtils)]),
    };
  }

  function simulateTeamCombat(data, comp, activeTraits, components, stage, level, gold, playerHp) {
    const champsById = Object.fromEntries((data.champions || []).map((c) => [c.id, c]));
    const itemsById = Object.fromEntries((data.completed_items || []).map((i) => [i.id, i]));
    const tb = computeTraitBonuses(activeTraits);

    const holderItems = {};
    for (const h of comp.item_holders || []) holderItems[h.champion_id] = h.bis || [];
    const boardStars = {};
    for (const b of comp.board || []) boardStars[b.champion_id] = b.star || 2;

    const stageMajor = parseInt(String(stage || "1-1").split("-")[0], 10) || 1;
    const bench = STAGE_BENCHMARKS[Math.min(5, Math.max(1, stageMajor))] || STAGE_BENCHMARKS[1];

    const unitReports = [];
    const allTags = new Set();
    let totalDps = 0, totalPhys = 0, totalMag = 0, totalHp = 0, frontlineEhp = 0, totalCc = 0;

    for (const uid of comp.core_units || []) {
      const ch = champsById[uid];
      if (!ch) continue;
      const rep = simulateUnitStats(ch, boardStars[uid] || 2, holderItems[uid] || [], itemsById, tb);
      unitReports.push(rep);
      totalDps += rep.total_dps;
      totalPhys += rep.phys_dps;
      totalMag += rep.mag_dps;
      totalHp += rep.hp;
      if (rep.is_frontline) frontlineEhp += rep.ehp;
      totalCc += rep.cc_sec;
      for (const tg of rep.skill_tags) allTags.add(tg);
    }
    unitReports.sort((a, b) => b.total_dps - a.total_dps);

    const adPct = Math.round((totalPhys / Math.max(1, totalDps)) * 100);
    const apPct = 100 - adPct;

    const dpsScore = Math.round(Math.min(100, (totalDps / bench.dps) * 82));
    const ehpScore = Math.round(Math.min(100, (frontlineEhp / bench.ehp) * 82));

    const hasCc = totalCc >= 1.5;
    const hasAntiheal = allTags.has("antiheal");
    const hasMrShred = allTags.has("mr_shred");
    const hasArmorSunder = allTags.has("armor_sunder");
    const hasHeal = allTags.has("heal") || allTags.has("shield");

    let utilPts = 45;
    if (hasCc) utilPts += 15;
    if (hasAntiheal) utilPts += 14;
    if ((apPct >= 55 && hasMrShred) || (adPct >= 55 && hasArmorSunder)) utilPts += 16;
    if (hasHeal) utilPts += 10;
    const utilityScore = Math.min(100, utilPts);
    const combatPower = Math.round(dpsScore * 0.42 + ehpScore * 0.36 + utilityScore * 0.22);

    // Best craftable item upgrade by real simulated DPS / EHP gain
    const craftable = getCraftableItems(data, components);
    let bestUpgradeTh = "";
    let bestUpgradeItemId = null;
    let bestUpgradeChampId = null;

    if (craftable.length && (comp.item_holders || []).length) {
      const carryId = comp.item_holders[0].champion_id;
      const tankId = comp.item_holders[1] ? comp.item_holders[1].champion_id : carryId;
      const carryCh = champsById[carryId];
      const tankCh = champsById[tankId];
      let bestGainScore = 0;

      for (const it of craftable) {
        const iid = it.id;
        if (carryCh) {
          const baseC = simulateUnitStats(carryCh, boardStars[carryId] || 2, [], itemsById, tb);
          const withC = simulateUnitStats(carryCh, boardStars[carryId] || 2, [iid], itemsById, tb);
          const dpsGain = withC.total_dps - baseC.total_dps;
          const dpsPctGain = (dpsGain / Math.max(1, baseC.total_dps)) * 100;
          if (dpsPctGain > bestGainScore) {
            bestGainScore = dpsPctGain;
            bestUpgradeItemId = iid;
            bestUpgradeChampId = carryId;
            bestUpgradeTh = `ผสม ${it.name_en} ใส่ ${carryCh.name_en} → เพิ่มดาเมจจริง +${dpsGain} DPS (+${Math.round(dpsPctGain)}%) ร่ายสกิล ${withC.casts_per_sec} ครั้ง/วิ`;
          }
        }
        if (tankCh) {
          const baseT = simulateUnitStats(tankCh, boardStars[tankId] || 2, [], itemsById, tb);
          const withT = simulateUnitStats(tankCh, boardStars[tankId] || 2, [iid], itemsById, tb);
          const ehpGain = withT.ehp - baseT.ehp;
          const ehpPctGain = (ehpGain / Math.max(1, baseT.ehp)) * 100;
          const weight = ehpScore < dpsScore ? 1.25 : 0.85;
          if (ehpPctGain * weight > bestGainScore) {
            bestGainScore = ehpPctGain * weight;
            bestUpgradeItemId = iid;
            bestUpgradeChampId = tankId;
            bestUpgradeTh = `ผสม ${it.name_en} ใส่ ${tankCh.name_en} → เพิ่มความถึกแนวหน้า +${ehpGain.toLocaleString()} EHP (+${Math.round(ehpPctGain)}%)`;
          }
        }
      }
    }

    const diagnosis = [];
    if (playerHp <= 35) {
      diagnosis.push(`🚨 เลือดคุณวิกฤต (${playerHp} HP) — ห้ามเก็บเงินแล้ว! กด Roll ปิด 2 ดาวและผสมของสู้ทันทีเพื่อยื้อชีวิต`);
    } else if (playerHp <= 55 && gold >= 30) {
      diagnosis.push(`⚠️ เลือดเริ่มต่ำ (${playerHp} HP) — โรลปรับแนวหน้าให้แข็งก่อน (EHP ${frontlineEhp.toLocaleString()}) อย่าฝืนประหยัดทองเกินไป`);
    }
    if (bestUpgradeTh) diagnosis.push(`⚡ คุ้มค่าที่สุดตอนนี้: ${bestUpgradeTh}`);
    if (ehpScore < 72) {
      diagnosis.push(`🛡️ แนวหน้ายังบาง (EHP ${frontlineEhp.toLocaleString()} ต่ำกว่าเกณฑ์สเตจ ${stageMajor}) → รีบเสริมของเลือด/เกราะ (Warmog / Crownguard / Gargoyle)`);
    }
    if (dpsScore < 72) {
      diagnosis.push(`🔥 ดาเมจทีมยังไม่พอปิดไฟต์ (${totalDps.toLocaleString()} DPS) → เน้นทำ 3 ชิ้นหลักให้แครี่หรืออัป 2-3 ดาวตัวแบกก่อน`);
    }
    if (apPct >= 60 && !hasMrShred) {
      diagnosis.push(`🔮 ทีมทำดาเมจเวทถึง ${apPct}% แต่ยังขาดลดกันเวท (MR Shred) → ผสม Ionic Spark หรือ Void Staff จะเพิ่ม DPS ทั้งทีม ~22%`);
    }
    if (adPct >= 60 && !hasArmorSunder) {
      diagnosis.push(`⚔️ ทีมทำดาเมจกายภาพถึง ${adPct}% แต่ยังขาดเจาะเกราะ (Sunder) → ผสม Evenshroud หรือ Last Whisper จะยิงแทงก์ละลายไวขึ้นมาก`);
    }
    if (!hasAntiheal) {
      diagnosis.push("🩹 ยังไม่มีตัดฮีล (Anti-heal) → พิจารณา Sunfire Cape / Morellonomicon / Red Buff แก้ทางทีมดูดเลือด");
    }
    if (!hasCc) {
      diagnosis.push(`❄️ ทีมมีสกิล CC น้อย (${totalCc.toFixed(1)} วิ) → ควรเติมตัวคุมจังหวะอย่าง Leona / Thresh / Ekko / Swain`);
    }
    if (!diagnosis.length) {
      diagnosis.push(`✅ บอร์ดสมดุลยอดเยี่ยม! (DPS ${totalDps.toLocaleString()} • แนวหน้า EHP ${frontlineEhp.toLocaleString()} • CC ${totalCc.toFixed(1)} วิ) รักษาเศรษฐกิจและเช็กตำแหน่งหลบตัวล้วง`);
    }

    return {
      combat_power: combatPower,
      dps_score: dpsScore,
      ehp_score: ehpScore,
      utility_score: utilityScore,
      total_dps: totalDps,
      frontline_ehp: frontlineEhp,
      total_hp: totalHp,
      total_cc_sec: Math.round(totalCc * 10) / 10,
      ad_pct: adPct,
      ap_pct: apPct,
      utilities: { cc: hasCc, antiheal: hasAntiheal, mr_shred: hasMrShred, armor_sunder: hasArmorSunder, heal: hasHeal },
      best_upgrade_th: bestUpgradeTh,
      best_upgrade_item_id: bestUpgradeItemId,
      best_upgrade_champ_id: bestUpgradeChampId,
      best_advice_th: diagnosis[0],
      diagnosis: diagnosis.slice(0, 4),
      units: unitReports,
    };
  }

  function evaluateUnlockStatus(ch, ownedSet, champsById, components, completedItems, level, gold) {
    const rule = ch.unlock_rule;
    if (!rule) return null;
    const cid = ch.id;
    const minLv = Number(rule.min_level || 1);
    const rtype = rule.type || "";
    const lvOk = level >= minLv;
    const totalItemEquiv = (completedItems || []).length + Math.floor((components || []).length / 2);

    if (ownedSet.has(cid)) {
      return {
        champion_id: cid,
        name_en: ch.name_en,
        cost: ch.cost || 4,
        image: ch.image || "",
        min_level: minLv,
        status: "UNLOCKED",
        status_th: "✅ ปลดล็อกแล้ว",
        progress_pct: 100,
        progress_th: "มีตัวละครนี้แล้ว (ปลดล็อกเข้าพูลร้านค้าเรียบร้อย)",
        condition_th: rule.condition_th || "",
        feasibility_delta: 8.0,
      };
    }

    const rTraits = new Set(rule.traits || []);
    const matchedUnits = Array.from(ownedSet)
      .map((u) => champsById[u])
      .filter((u) => u && (u.traits || []).some((t) => rTraits.has(t)));
    const uniqueCnt = matchedUnits.length;
    const estStars = Math.round(uniqueCnt * (level >= 5 ? 1.5 : 1.0));

    let progressPct = 0;
    let progressTh = "";
    let status = "LOCKED_HARD";
    let delta = -6.0;
    const lvNote = lvOk ? `Lv.${minLv}+ ✓` : `Lv.${level}/${minLv}`;

    if (rtype === "trait_unique_count") {
      const target = Number(rule.target || 4);
      progressPct = Math.min(100, Math.round((uniqueCnt / Math.max(1, target)) * 100));
      if (uniqueCnt >= target && lvOk) {
        status = "UNLOCKED"; delta = 10;
        progressTh = `ครบเงื่อนไขแล้ว! (${rule.traits.join("/")} ${uniqueCnt}/${target} ตัว • ${lvNote}) จะโผล่ร้านถัดไปทันที`;
      } else if (uniqueCnt >= Math.max(1, target - 2)) {
        status = "NEAR"; delta = 5;
        progressTh = `กำลังคืบหน้า: มี ${rule.traits.join("/")} ${uniqueCnt}/${target} ตัว (${lvNote}) — หาเพิ่มอีก ${Math.max(0, target - uniqueCnt)} ตัว`;
      } else {
        status = "LOCKED_HARD"; delta = minLv >= 7 ? -8 : -3;
        progressTh = `ยังไม่เริ่มเควสต์: มี ${rule.traits.join("/")} ${uniqueCnt}/${target} ตัว (${lvNote})`;
      }
    } else if (rtype === "trait_stars") {
      const target = Number(rule.target || 5);
      progressPct = Math.min(100, Math.round((estStars / Math.max(1, target)) * 100));
      if (estStars >= target && lvOk) {
        status = "UNLOCKED"; delta = 10;
        progressTh = `พร้อมปลดล็อก! (${rule.traits.join("/")} ~${estStars}/${target} ดาว • ${lvNote})`;
      } else if (uniqueCnt >= 2) {
        status = "NEAR"; delta = 5;
        progressTh = `กำลังคืบหน้า: มี ${rule.traits.join("/")} ${uniqueCnt} ตัว (~${estStars}/${target} ดาว • ${lvNote}) — อัป 2 ดาวตัวถูกเพื่อปลดล็อก`;
      } else {
        status = "LOCKED_HARD"; delta = -8;
        progressTh = `ต้องเก็บตัว ${rule.traits.join("/")} ทำรวม ${target} ดาว (ตอนนี้มี ${uniqueCnt} ตัว • ${lvNote})`;
      }
    } else if (rtype === "item_on_traits") {
      const minItems = Number(rule.min_items || 3);
      const itemOk = totalItemEquiv >= minItems;
      const hasHolder = uniqueCnt >= 1;
      progressPct = Math.min(100, Math.round(((Math.min(totalItemEquiv, minItems) + (hasHolder ? 1 : 0)) / (minItems + 1)) * 100));
      if (itemOk && hasHolder && lvOk) {
        status = "UNLOCKED"; delta = 10;
        progressTh = `พร้อมปลดล็อกทันที! สวมไอเทม ${minItems} ชิ้นให้ ${matchedUnits[0].name_en} (${lvNote})`;
      } else if (itemOk || hasHolder) {
        status = "NEAR"; delta = 4;
        progressTh = `ของพร้อม ${Math.min(totalItemEquiv, minItems)}/${minItems} ชิ้น • ตัว ${rule.traits.join("/")} ${hasHolder ? "มีแล้ว" : "ยังไม่มี"} (${lvNote})`;
      } else {
        status = "LOCKED_HARD"; delta = -6;
        progressTh = `ต้องมีไอเทม ${minItems} ชิ้นใส่ตัว ${rule.traits.join("/")} (${lvNote})`;
      }
    } else if (rtype === "champ_with_item" || rtype === "champ_required") {
      const reqIds = rule.req_champs || [];
      const haveReq = reqIds.filter((r) => ownedSet.has(r) && champsById[r]).map((r) => champsById[r].name_en);
      const reqNames = reqIds.filter((r) => champsById[r]).map((r) => champsById[r].name_en);
      const minItems = Number(rule.min_items || 0);
      if (haveReq.length && totalItemEquiv >= minItems && lvOk) {
        status = "NEAR"; progressPct = 80; delta = 7;
        progressTh = `มีตัวตั้งต้น ${haveReq.join("/")} แล้ว! ทำเงื่อนไขตามเควสต์เพื่อปลดล็อก ${ch.name_en}`;
      } else if (haveReq.length) {
        status = "NEAR"; progressPct = 55; delta = 3;
        progressTh = `มี ${haveReq.join("/")} แล้ว (รอ Lv.${minLv}+ / ไอเทม)`;
      } else {
        status = "LOCKED_HARD"; progressPct = 10; delta = -9;
        progressTh = `ยังไม่มีตัวตั้งต้น (${reqNames.join(" หรือ ")}) — ต้องซื้อก่อนถึงจะปลดล็อกได้`;
      }
    } else if (rtype === "gold_threshold") {
      const target = Number(rule.target || 85);
      progressPct = Math.min(100, Math.round((gold / Math.max(1, target)) * 100));
      if (gold >= target && lvOk) {
        status = "UNLOCKED"; delta = 9;
        progressTh = `ทองครบ ${gold}/${target}G (Lv.${level}) — ปลดล็อก ${ch.name_en} จบรอบนี้ทันที!`;
      } else if (gold >= 50) {
        status = "NEAR"; delta = 2;
        progressTh = `ทองปัจจุบัน ${gold}/${target}G (รอเก็บเพิ่มอีก ${target - gold}G ที่ Lv.${minLv}+)`;
      } else {
        status = "LOCKED_HARD"; delta = -8;
        progressTh = `ทองยังไม่พอ (${gold}/${target}G) — ต้องประหยัดทองถึง ${target}G ที่ Lv.${minLv}+`;
      }
    } else if (rtype === "component_on_role") {
      const hasC = (components || []).includes(rule.req_component || "chain_vest");
      progressPct = hasC && lvOk ? 75 : hasC ? 45 : 15;
      status = hasC ? "NEAR" : "LOCKED_HARD";
      delta = hasC ? 4 : -5;
      progressTh = `${hasC ? "มีเกราะโซ่ในมือแล้ว!" : "ยังไม่มีเกราะโซ่ (Chain Vest)"} • รอ Lv.${minLv}+ แล้วใส่ให้ตัวตีไกล/จอมเวท`;
    } else if (rtype === "trait_active") {
      const target = Number(rule.target || 2);
      progressPct = Math.min(100, Math.round((uniqueCnt / Math.max(1, target)) * 100));
      if (uniqueCnt >= target) {
        status = "NEAR"; delta = 6;
        progressTh = `เปิด ${rule.traits.join("/")} อยู่แล้ว (${uniqueCnt}/${target}) — เล่นต่อเพื่อสะสมเควสต์ปลดล็อก`;
      } else {
        status = "LOCKED_HARD"; delta = -6;
        progressTh = `ต้องเปิด ${rule.traits.join("/")} (${uniqueCnt}/${target} ตัว) เพื่อเริ่มสะสมเควสต์`;
      }
    } else {
      if (lvOk) {
        status = "NEAR"; progressPct = 65; delta = 3;
        progressTh = `ถึง Lv.${minLv}+ แล้ว — ทำตามเงื่อนไขเพื่อปลดล็อก ${ch.name_en}`;
      } else {
        const gap = minLv - level;
        progressPct = Math.max(5, Math.round((level / Math.max(1, minLv)) * 75));
        status = gap >= 3 ? "LOCKED_HARD" : "NEAR";
        delta = gap >= 3 ? -14 : -6;
        progressTh = `ต้องขึ้น Lv.${minLv} (ตอนนี้ Lv.${level} • ขาดอีก ${gap} เลเวล) ถึงจะปลดล็อกได้`;
      }
    }

    const statusLabel = { UNLOCKED: "✅ พร้อมปลดล็อก", NEAR: "⏳ กำลังทำเควสต์", LOCKED_HARD: "🔒 ยังล็อกอยู่" }[status];
    return {
      champion_id: cid,
      name_en: ch.name_en,
      cost: ch.cost || 4,
      image: ch.image || "",
      min_level: minLv,
      status,
      status_th: statusLabel,
      progress_pct: progressPct,
      progress_th: progressTh,
      condition_th: rule.condition_th || "",
      feasibility_delta: delta,
    };
  }

  function extractUnlockChecklist(unitIds, champsById, ownedSet, components, completedItems, level, gold) {
    const out = [];
    for (const uid of unitIds || []) {
      const ch = champsById[uid];
      if (!ch) continue;
      const ev = evaluateUnlockStatus(ch, ownedSet, champsById, components, completedItems, level, gold);
      if (ev) out.push(ev);
    }
    out.sort((a, b) => (b.status === "LOCKED_HARD" ? 1 : 0) - (a.status === "LOCKED_HARD" ? 1 : 0) || b.cost - a.cost);
    return out;
  }

  function scoreItemFitForChamp(ch, archetype, completedItems, craftableIds, components, proBisMap) {
    const proList = proBisMap[ch.id] || [];
    const archList = ARCHETYPE_IDEAL_ITEMS[archetype] || ARCHETYPE_IDEAL_ITEMS.AD_RANGED;
    const ideal = unique([...proList, ...archList]);
    const idealRank = {};
    ideal.forEach((iid, idx) => (idealRank[iid] = ideal.length - idx));

    const readyHits = [];
    const craftHits = [];
    let pts = 0;

    for (const iid of completedItems || []) {
      if (idealRank[iid]) {
        readyHits.push(iid);
        pts += 26 + (proList.slice(0, 3).includes(iid) ? 6 : 0) + idealRank[iid] * 1.3;
      }
    }
    for (const iid of ideal) {
      if (craftableIds.has(iid) && !readyHits.includes(iid)) {
        craftHits.push(iid);
        pts += 18 + (proList.slice(0, 3).includes(iid) ? 5 : 0) + idealRank[iid] * 1.1;
        if (craftHits.length >= 3) break;
      }
    }
    for (const cid of components || []) {
      if ((COMPONENT_ARCHETYPE_HINTS[cid] || []).includes(archetype)) pts += 5.5;
    }
    return { fit: Math.min(100, pts), readyHits: readyHits.slice(0, 3), craftHits: craftHits.slice(0, 3) };
  }

  function getTraitStatus(team, traitsMeta, bonusTraits) {
    const counts = cloneMap(bonusTraits || {});
    for (const ch of team) {
      for (const t of ch.traits || []) counts[t] = (counts[t] || 0) + 1;
    }
    const active = [];
    for (const [tName, cnt] of Object.entries(counts)) {
      const meta = (traitsMeta && traitsMeta[tName]) || { breakpoints: [2, 4], type: "class", desc_th: "", image: "" };
      const bps = meta.breakpoints || [2, 4];
      const reached = bps.filter((b) => cnt >= b);
      if (reached.length) {
        active.push({
          name: tName,
          count: cnt,
          active_bp: reached[reached.length - 1],
          next_bp: bps.find((b) => b > cnt) || null,
          tier_level: reached.length,
          type: meta.type || "class",
          desc_th: meta.desc_th || "",
          image: meta.image || "",
        });
      }
    }
    active.sort(
      (a, b) =>
        (b.type !== "unique" ? 1 : 0) - (a.type !== "unique" ? 1 : 0) ||
        b.tier_level - a.tier_level ||
        b.active_bp - a.active_bp ||
        (b.type === "origin" ? 1 : 0) - (a.type === "origin" ? 1 : 0)
    );
    return active;
  }

  function autoPositionBoard(team, mainCarryId, mainTankId, playstyle) {
    const frontSlots = [[0, 3], [0, 2], [0, 4], [0, 1], [0, 5], [0, 0], [0, 6], [1, 3]];
    const meleeSlots = [[0, 2], [0, 4], [1, 2], [1, 4], [0, 1], [0, 5]];
    const backSlots = [[3, 0], [3, 6], [3, 1], [3, 5], [3, 3], [3, 2], [3, 4], [2, 1], [2, 5]];
    const used = new Set();
    const placed = [];

    const takeSlot = (cands) => {
      for (const [r, c] of cands) {
        const k = `${r}-${c}`;
        if (!used.has(k)) {
          used.add(k);
          return [r, c];
        }
      }
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 7; c++) {
          const k = `${r}-${c}`;
          if (!used.has(k)) {
            used.add(k);
            return [r, c];
          }
        }
      }
      return [0, 0];
    };

    const ordered = [...team].sort((a, b) => {
      const pa = a.id === mainTankId ? 0 : a.id === mainCarryId ? 1 : 2;
      const pb = b.id === mainTankId ? 0 : b.id === mainCarryId ? 1 : 2;
      return pa - pb || (b.cost || 1) - (a.cost || 1);
    });

    for (const ch of ordered) {
      const prof = champProfile(ch);
      const isRerollStar = ch.id === mainCarryId && ["reroll_5", "reroll_6", "reroll_7"].includes(playstyle);
      const star = isRerollStar ? 3 : 2;
      let pos, role;
      if (ch.id === mainTankId) {
        pos = takeSlot(frontSlots);
        role = "tank";
      } else if (ch.id === mainCarryId) {
        pos = takeSlot(prof.is_melee || prof.is_frontline ? [...meleeSlots, ...frontSlots] : backSlots);
        role = "carry";
      } else if (prof.is_frontline) {
        pos = takeSlot([...frontSlots, ...meleeSlots]);
        role = "tank";
      } else if (prof.is_melee) {
        pos = takeSlot([...meleeSlots, ...frontSlots]);
        role = (ch.cost || 1) >= 4 ? "carry" : "support";
      } else {
        pos = takeSlot(backSlots);
        role = (ch.cost || 1) >= 4 ? "carry" : "support";
      }
      placed.push({ row: pos[0], col: pos[1], champion_id: ch.id, role, star });
    }
    return placed;
  }

  function buildStageAction(comp, stage, level, gold, playerHp) {
    if (playerHp <= 30) {
      return `🚨 เลือดวิกฤต (${playerHp} HP)! กด Roll หมดหน้าตักปิดตัว 2-3 ดาวและผสมของที่เพิ่ม EHP/DPS สูงสุดเดี๋ยวนี้ ห้ามเก็บเงิน!`;
    }
    const playstyle = comp.playstyle || "fast_8";
    const parts = String(stage || "1-1").split("-");
    const major = parseInt(parts[0], 10) || 1;
    const minor = parseInt(parts[1], 10) || 1;

    if (major === 1) {
      if (minor === 1) {
        return comp.damage_type === "AP"
          ? "🎡 วงล้อเปิดเกม 1-1: เล็งหยิบ คทา (Rod) / น้ำตา (Tear) / ดาบ (B.F.) เพื่อเปิดสายเวทและผสม Shojin/Blue Buff ได้ไว"
          : "🎡 วงล้อเปิดเกม 1-1: เล็งหยิบ ธนู (Bow) / ดาบ (B.F.) / ถุงมือ (Gloves) แย่งของสาย AD/AS แพตช์ 19.2 (Vayne/Kayle/Zeri)";
      }
      if (minor <= 3) return "👾 รอบครีป 1-2/1-3: เก็บคู่ 1 บาท (Pairs) ทุกตัวที่สุ่มได้เพื่อทำ 2 ดาวเปิด 2-1 ห้ามกดซื้อ XP และห้ามรีโรล!";
      return "💰 รอบครีปสุดท้าย 1-4: เช็กม้านั่ง — ถ้าขายตัวที่ไม่จำเป็นแล้วได้ครบ 10G ให้รีบขายเอาดอกเบี้ย 1 ทองก่อนขึ้น 2-1 และดู Augment แรก!";
    }
    if (playstyle === "reroll_5") {
      if (level < 5) return "เก็บเงินให้ครบ 50G ห้ามกดซื้อ XP — เตรียม Slow Roll หาตัว 1 บาท 3 ดาวที่เลเวล 5";
      if (level === 5) return "Slow Roll เหนือ 50G หาตัวหลัก 1 บาท 3 ดาว (ถ้ารอบ 3-1 มีเยอะแล้ว Roll ลง 32G ได้)";
      return "ได้ตัว 3 ดาวแล้วดันเลเวลต่อเพื่อเติมซินเนอร์จี้และตัวแทงก์/ซัพพอร์ต";
    }
    if (playstyle === "reroll_6") {
      if (level < 6) return "ขึ้นเลเวล 6 ที่ 3-2 แล้วเก็บเงิน 50G เพื่อเริ่ม Slow Roll หาแครี่ 2 บาท 3 ดาว";
      if (level === 6 && major <= 4) return "Slow Roll เหนือ 50G ที่เลเวล 6 หาแครี่หลัก 3 ดาว — ถ้าเลือดต่ำกว่า 40 ให้ Roll หนักปิด 3 ดาว";
      return "ปิด 3 ดาวแล้วดันเลเวล 7-8 เติมซินเนอร์จี้ให้ครบและหามิด-เลตเกมซัพพอร์ต";
    }
    if (playstyle === "reroll_7") {
      if (level < 7) return "เก็บเงินรักษาเลือดแล้วขึ้นเลเวล 7 ช่วง 3-5 หรือ 4-1 เพื่อ Slow Roll หาตัว 3 บาท 3 ดาว";
      if (level === 7) return "Slow Roll เหนือ 50G ที่เลเวล 7 หาตัวหลัก 3 บาท 3 ดาวและประคองแทงก์ 2 ดาว";
      return "ขึ้นเลเวล 8-9 ใส่ตัว 5 บาทเสริมบอร์ดปิดเกม";
    }
    if (playstyle === "fast_9") {
      if (major <= 3) return "เน้นรักษาเลือด + เก็บดอกเบี้ย 50G ใช้ตัวถือของชั่วคราว (Item Holder) ห้ามโรลเปลือง";
      if (level < 8) return "ขึ้นเลเวล 8 ที่ 4-2 โรลแค่พอประคองบอร์ด 2 ดาว แล้วรีบเก็บเงินขึ้นเลเวล 9";
      if (level === 8) return "เก็บเงินขึ้นเลเวล 9 ช่วง 5-1/5-2 เพื่อหา 5 บาทและตัว Unlock 7 บาทปิดบอร์ด";
      return "โรลอัปเกรด 5 บาท/7 บาท เป็น 2 ดาวให้ครบและเช็กตำแหน่งหลบตัวล้วงทุกรอบ";
    }
    if (major <= 2) return "ขึ้นเลเวล 4 ที่ 2-1, เลเวล 5 ที่ 2-5 ผสมของที่ Slam ได้เลยเพื่อรักษาเลือดและทำวินสตรีค";
    if (major === 3) return "ขึ้นเลเวล 6 ที่ 3-2 (โรลเล็กน้อยถ้าบอร์ดอ่อน) เก็บเงิน 50G เตรียมขึ้นเลเวล 8";
    if (level < 8) return "ขึ้นเลเวล 8 ที่ 4-1 หรือ 4-2 แล้ว Roll หาแครี่ 4 บาทและแทงก์หลัก 2 ดาวทันที";
    if (level === 8 && gold < 30) return "ประคองบอร์ดเลเวล 8 ให้ตัวหลัก 2 ดาวครบก่อน ค่อยเก็บเงินขึ้นเลเวล 9";
    return "เก็บเงินขึ้นเลเวล 9 เติมตัว 5 บาท (หรือตัวปลดล็อก) เพื่อปิดจ็อบท็อป 1-2";
  }

  function buildDynamicLevelingPlan(playstyle, carryName, tankName) {
    if (playstyle === "reroll_5") {
      return [
        { stage: "1-1 ถึง 1-4", level: 3, action: `วงล้อแรกเล็งของให้ ${carryName} รอบครีปเก็บคู่ 1 บาท ห้ามซื้อ XP และขายตัวไม่ใช้เพื่อทำดอกเบี้ย 10G` },
        { stage: "2-1 ถึง 2-6", level: 4, action: `ห้ามกดซื้อ XP เก็บตัว ${carryName} และทำเงินให้ถึง 50G เร็วที่สุด` },
        { stage: "3-1 / 3-2", level: 5, action: `Slow Roll เหนือ 50G ที่เลเวล 5 หา ${carryName} 3 ดาว + แนวหน้า 2-3 ดาว` },
        { stage: "4-1+", level: 7, action: "ปิด 3 ดาวแล้วค่อยดันเลเวล 7-8 เติมซินเนอร์จี้ให้ครบตามแผน" },
      ];
    }
    if (playstyle === "reroll_6") {
      return [
        { stage: "1-1 ถึง 1-4", level: 3, action: `วงล้อแรกหยิบชิ้นส่วนหลักให้ ${carryName} รอบครีปเก็บคู่ 1-2 บาทที่เข้าซินเนอร์จี้เพื่อเตรียมเปิด 2-1` },
        { stage: "2-1", level: 4, action: `เก็บคู่ ${carryName} และตัวซินเนอร์จี้ใกล้เคียง ผสมของหลักเพื่อรักษาเลือด` },
        { stage: "3-2", level: 6, action: `ขึ้นเลเวล 6 โรลพอให้ได้ ${carryName} 2 ดาว แล้วเก็บเงินกลับไป 50G` },
        { stage: "3-5 ถึง 4-2", level: 6, action: `Slow Roll เหนือ 50G หา ${carryName} 3 ดาว (ถ้าเลือดต่ำกว่า 40 โรลปิดทันที)` },
        { stage: "4-5+", level: 8, action: `ได้ ${carryName} 3 ดาวแล้วดันเลเวล 7-8 เติม ${tankName} และตัว 4-5 บาทปิดบอร์ด` },
      ];
    }
    if (playstyle === "reroll_7") {
      return [
        { stage: "1-1 ถึง 1-4", level: 3, action: "วงล้อแรกหยิบของยืดหยุ่น (ธนู/ดาบ/เกราะ) รอบครีปเก็บคู่ 1 บาททำ 2 ดาวประคองต้นเกม" },
        { stage: "2-1 ถึง 3-2", level: 6, action: "เน้นประคองเลือดและเก็บดอกเบี้ย 50G ใช้ตัวถูกถือของแทนชั่วคราว" },
        { stage: "3-5 / 4-1", level: 7, action: `ขึ้นเลเวล 7 แล้ว Slow Roll เหนือ 50G หา ${carryName} 3 ดาว + ${tankName} 2 ดาว` },
        { stage: "5-1+", level: 8, action: "ดันเลเวล 8-9 เติมซินเนอร์จี้ตัว 5 บาทเพื่อปิดจ็อบท็อป 1-2" },
      ];
    }
    if (playstyle === "fast_9") {
      return [
        { stage: "1-1 ถึง 1-4", level: 3, action: `วงล้อแรกเล็งของให้ ${carryName} รอบครีปเก็บคู่ 1 บาททำบอร์ดต้นเกมให้แข็งหรือทำดอกเบี้ย 10G ไวที่สุด` },
        { stage: "2-1 ถึง 3-5", level: 6, action: `ห้ามโรลเปลือง! ให้ตัว 1-2 บาทถือของ ${carryName} ไปก่อน เน้นทำเงิน 50G และรักษาเลือด` },
        { stage: "4-2", level: 8, action: `ขึ้นเลเวล 8 โรลแค่พอได้ ${tankName} 2 ดาวประคองเลือด แล้วเก็บเงินต่อ` },
        { stage: "5-1 / 5-2", level: 9, action: `ขึ้นเลเวล 9 Roll หา ${carryName} 2 ดาวและตัว 5-7 บาทปิดบอร์ดเต็มเพดาน` },
      ];
    }
    return [
      { stage: "1-1 ถึง 1-4", level: 3, action: `วงล้อแรกเล็งของให้ ${carryName} รอบครีปเก็บคู่ 1 บาททำ 2 ดาวและเตรียมตัวปลดล็อกไว้บนม้านั่ง` },
      { stage: "2-1", level: 4, action: `ขึ้นเลเวล 4 ผสมของที่ Slam ได้ใส่ตัวถือของแทน ${carryName} เพื่อรักษาเลือด` },
      { stage: "3-2", level: 6, action: "ขึ้นเลเวล 6 ปรับบอร์ดให้แข็งพอสู้ได้ (อย่าโรลต่ำกว่า 30G) เตรียมขึ้น 8" },
      { stage: "4-1 / 4-2", level: 8, action: `ขึ้นเลเวล 8 แล้ว Roll หา ${carryName} 2 ดาว + ${tankName} 2 ดาวทันที` },
      { stage: "5-1+", level: 9, action: "บอร์ด 8 นิ่งแล้วค่อยเก็บเงินขึ้นเลเวล 9 เติมตัว 5 บาทหรือ 7 บาทปลดล็อก" },
    ];
  }

  function synthesizeSituationalComps(data, components, completedItems, champions, augments, stage, level, gold, playerHp, maxResults = 4) {
    const allChamps = data.champions || [];
    const champsById = Object.fromEntries(allChamps.map((c) => [c.id, c]));
    const itemsById = Object.fromEntries((data.completed_items || []).map((i) => [i.id, i]));
    const traitsMeta = data.traits || {};
    const augmentsById = Object.fromEntries((data.augments || []).map((a) => [a.id, a]));
    const proBisMap = data.pro_champion_bis || {};
    const proDuoCores = data.pro_duo_cores || [];

    const compInv = countList(components);
    const craftableIds = new Set(getCraftableItems(data, components).map((i) => i.id));
    const ownedSet = new Set(champions || []);
    const augObjs = (augments || []).map((a) => augmentsById[a]).filter(Boolean);

    const emblemTraits = {};
    for (const iid of completedItems || []) {
      if (EMBLEM_TRAIT_MAP[iid]) emblemTraits[EMBLEM_TRAIT_MAP[iid]] = (emblemTraits[EMBLEM_TRAIT_MAP[iid]] || 0) + 1;
    }

    const augTags = new Set();
    for (const a of augObjs) for (const t of a.synergy_tags || []) augTags.add(t);
    const preferReroll = ["reroll", "reroll_5", "reroll_6", "reroll_7"].some((t) => augTags.has(t));
    const preferFast9 = augTags.has("fast_9");
    const targetSize = level >= 9 || preferFast9 ? 9 : 8;

    const ownedTraitCounts = cloneMap(emblemTraits);
    for (const cid of ownedSet) {
      const ch = champsById[cid];
      if (ch) for (const t of ch.traits || []) ownedTraitCounts[t] = (ownedTraitCounts[t] || 0) + 1;
    }

    const carryCands = [];
    for (const ch of allChamps) {
      if (ch.id === "baron_nashor" && !ownedSet.has(ch.id)) continue;
      const prof = champProfile(ch);
      if ((!prof.is_carry && (ch.cost || 1) < 3) || prof.archetype === "TANK") continue;

      const fitObj = scoreItemFitForChamp(ch, prof.archetype, completedItems, craftableIds, components, proBisMap);
      let score = fitObj.fit * 0.55;
      const cost = ch.cost || 1;
      if (ownedSet.has(ch.id)) score += 24;
      const tOverlap = (ch.traits || []).reduce((acc, t) => acc + (ownedTraitCounts[t] || 0), 0);
      score += Math.min(tOverlap * 9.5, 32);

      if (preferReroll) score += cost === 2 || cost === 3 ? 14 : cost === 1 ? 6 : 0;
      else if (preferFast9 || level >= 8) score += cost === 4 || cost === 5 ? 14 : cost === 7 && ownedSet.has(ch.id) ? 16 : 0;
      else score += cost === 4 ? 11 : cost === 2 && ownedSet.has(ch.id) ? 10 : cost === 3 ? 7 : cost === 5 ? 6 : 0;

      if ((ch.traits || []).some((t) => augTags.has(t))) score += 16;
      if (prof.archetype.startsWith("AP") && augTags.has("AP")) score += 8;
      if (prof.archetype.startsWith("AD") && augTags.has("AD")) score += 8;
      if (proBisMap[ch.id]) score += 4.5;

      const uEv = evaluateUnlockStatus(ch, ownedSet, champsById, components, completedItems, level, gold);
      if (uEv) {
        score += uEv.feasibility_delta;
        if (playerHp <= 35 && uEv.status === "LOCKED_HARD") score -= 12;
      }

      carryCands.push({ score, ch, info: { prof, itemFit: fitObj.fit, readyHits: fitObj.readyHits, craftHits: fitObj.craftHits } });
    }
    carryCands.sort((a, b) => b.score - a.score);

    const chosenSeeds = [];
    const usedCarries = new Set();
    const usedOrigins = new Set();
    for (const c of carryCands) {
      if (usedCarries.has(c.ch.id)) continue;
      const origin = (c.ch.traits || []).find((t) => (traitsMeta[t] || {}).type === "origin") || (c.ch.traits || ["Flex"])[0];
      if (usedOrigins.has(origin) && chosenSeeds.length < maxResults) continue;
      usedCarries.add(c.ch.id);
      usedOrigins.add(origin);
      const tOverlap = (c.ch.traits || []).reduce((acc, t) => acc + (ownedTraitCounts[t] || 0), 0);
      const modeLabel =
        ownedSet.has(c.ch.id) && tOverlap >= 2
          ? "ต่อยอดจากบอร์ดที่มี"
          : c.info.readyHits.length || c.info.craftHits.length
          ? "จัดตามไอเทมในมือ"
          : chosenSeeds.length === 0
          ? "คอมพ์คำนวณสดแนะนำอันดับ 1"
          : "ทางเลือก Pivot สำรอง";
      chosenSeeds.push({ ...c, modeLabel });
      if (chosenSeeds.length >= maxResults) break;
    }

    const synthesized = [];
    chosenSeeds.forEach((seed, seedIdx) => {
      const mainCarry = seed.ch;
      const info = seed.info;
      const carryTraits = new Set(mainCarry.traits || []);
      const primaryOrigin = (mainCarry.traits || []).find((t) => (traitsMeta[t] || {}).type === "origin") || (mainCarry.traits || ["Flex"])[0];

      const cCost = mainCarry.cost || 4;
      let playstyle = "fast_8", playstyleTh = "Fast 8 (Flex)";
      if (cCost === 1) { playstyle = "reroll_5"; playstyleTh = "Slow Roll เลเวล 5"; }
      else if (cCost === 2) { playstyle = "reroll_6"; playstyleTh = "Slow Roll เลเวล 6"; }
      else if (cCost === 3 && (preferReroll || level <= 7)) { playstyle = "reroll_7"; playstyleTh = "Slow Roll เลเวล 7"; }
      else if (cCost >= 5 || preferFast9) { playstyle = "fast_9"; playstyleTh = "Fast 9 (High Cap)"; }

      const team = [mainCarry];
      const teamIds = new Set([mainCarry.id]);
      const carryRule = mainCarry.unlock_rule;

      if (carryRule && (carryRule.req_champs || []).length) {
        for (const reqCid of carryRule.req_champs) {
          if (champsById[reqCid] && !teamIds.has(reqCid)) {
            team.push(champsById[reqCid]);
            teamIds.add(reqCid);
            break;
          }
        }
      }

      const compatOwned = [];
      for (const cid of ownedSet) {
        if (teamIds.has(cid) || cid === "baron_nashor") continue;
        const och = champsById[cid];
        if (!och) continue;
        const shared = (och.traits || []).filter((t) => carryTraits.has(t)).length;
        const prof = champProfile(och);
        if (shared > 0 || (prof.is_frontline && seedIdx === 0)) {
          compatOwned.push({ w: shared * 10 + (och.cost || 1), ch: och });
        }
      }
      compatOwned.sort((a, b) => b.w - a.w);
      for (const item of compatOwned.slice(0, 4)) {
        if (team.length < targetSize) {
          team.push(item.ch);
          teamIds.add(item.ch.id);
        }
      }

      while (team.length < targetSize) {
        const currCounts = cloneMap(emblemTraits);
        let frontCnt = 0;
        for (const m of team) {
          for (const t of m.traits || []) currCounts[t] = (currCounts[t] || 0) + 1;
          if (champProfile(m).is_frontline) frontCnt++;
        }

        let bestCand = null;
        let bestVal = -999;
        for (const cand of allChamps) {
          const cid = cand.id;
          if (teamIds.has(cid) || cid === "baron_nashor") continue;
          if ((cand.cost || 1) === 7 && level < 8 && !ownedSet.has(cid) && playstyle !== "fast_9") continue;

          let val = 0;
          const candProf = champProfile(cand);
          const candCost = cand.cost || 1;

          for (const t of cand.traits || []) {
            const tm = traitsMeta[t] || { breakpoints: [2, 4], type: "class" };
            const bps = tm.breakpoints || [2, 4];
            const oldC = currCounts[t] || 0;
            const newC = oldC + 1;
            const isOrigin = tm.type === "origin";
            if (bps.includes(newC)) {
              val += isOrigin ? 28 : 23;
              if (t === primaryOrigin) val += 12;
            } else if (bps.some((b) => b > oldC)) {
              if (oldC >= 1) val += isOrigin ? 9.5 : 7.5;
              else if (carryTraits.has(t)) val += 6;
            }
          }

          const desiredFront = targetSize >= 8 ? 4 : 3;
          if (frontCnt < desiredFront && candProf.is_frontline) {
            val += 19 + ((cand.role || "").toLowerCase().includes("main tank") ? 7 : 0);
          } else if (frontCnt >= targetSize - 2 && candProf.is_frontline) {
            val -= 14;
          }

          if (ownedSet.has(cid)) val += 20;
          if (playstyle === "reroll_5" || playstyle === "reroll_6") {
            val += candCost <= 3 ? 5 : candCost === 4 ? 4 : 0;
          } else {
            val += candCost === 4 || candCost === 5 ? 7.5 : candCost === 3 ? 4.5 : candCost === 1 && !ownedSet.has(cid) ? -3 : 0;
          }
          if ((cand.traits || []).some((t) => augTags.has(t))) val += 8;

          for (const core of proDuoCores) {
            const cu = core.units || [];
            if (cu.includes(cid) && cu.some((u) => teamIds.has(u))) {
              val += Number(core.bonus || 12);
              break;
            }
          }

          const candUnlock = evaluateUnlockStatus(cand, ownedSet, champsById, components, completedItems, level, gold);
          if (candUnlock) {
            if (candUnlock.status === "UNLOCKED") val += 6;
            else if (candUnlock.status === "LOCKED_HARD") val -= (candUnlock.min_level || 1) >= 8 ? 10 : 4;
          }
          if (carryRule && (carryRule.traits || []).length && (cand.traits || []).some((t) => carryRule.traits.includes(t))) {
            val += 8;
          }

          if (val > bestVal) {
            bestVal = val;
            bestCand = cand;
          }
        }
        if (!bestCand) break;
        team.push(bestCand);
        teamIds.add(bestCand.id);
      }

      const frontMembers = team
        .filter((c) => champProfile(c).is_frontline && c.id !== mainCarry.id)
        .sort(
          (a, b) =>
            ((b.role || "").toLowerCase().includes("main tank") ? 1 : 0) - ((a.role || "").toLowerCase().includes("main tank") ? 1 : 0) ||
            (ownedSet.has(b.id) ? 1 : 0) - (ownedSet.has(a.id) ? 1 : 0) ||
            (b.cost || 1) - (a.cost || 1)
        );
      const mainTank = frontMembers[0] || team[team.length - 1];
      const secCarry = team
        .filter((c) => c.id !== mainCarry.id && c.id !== mainTank.id)
        .sort((a, b) => (champProfile(b).is_carry ? 1 : 0) - (champProfile(a).is_carry ? 1 : 0) || (b.cost || 1) - (a.cost || 1))[0] || null;

      const remDone = countList(completedItems);
      const remComp = cloneMap(compInv);

      const buildHolderItems = (chObj) => {
        const arch = champProfile(chObj).archetype;
        const ideal = unique([
          ...((chObj.computed_bis && chObj.computed_bis.bis) || []),
          ...(proBisMap[chObj.id] || []),
          ...((chObj.computed_bis && chObj.computed_bis.substitutes) || []),
          ...(ARCHETYPE_IDEAL_ITEMS[arch] || ARCHETYPE_IDEAL_ITEMS.AD_RANGED),
        ]);
        const chosenBis = [];
        const craftNow = [];
        for (const iid of ideal) {
          if (chosenBis.length >= 3) break;
          if ((remDone[iid] || 0) > 0) {
            remDone[iid]--;
            chosenBis.push(iid);
          }
        }
        for (const iid of ideal) {
          if (chosenBis.length >= 3) break;
          if (chosenBis.includes(iid)) continue;
          const it = itemsById[iid];
          if (!it) continue;
          const [c1, c2] = it.recipe;
          const ok = c1 === c2 ? (remComp[c1] || 0) >= 2 : (remComp[c1] || 0) >= 1 && (remComp[c2] || 0) >= 1;
          if (ok) {
            remComp[c1]--;
            remComp[c2]--;
            chosenBis.push(iid);
            craftNow.push(iid);
          }
        }
        for (const iid of ideal) {
          if (chosenBis.length >= 3) break;
          if (!chosenBis.includes(iid)) chosenBis.push(iid);
        }
        return { bis: chosenBis, subs: ideal.filter((i) => !chosenBis.includes(i)).slice(0, 4), craftNow };
      };

      const cItems = buildHolderItems(mainCarry);
      const tItems = buildHolderItems(mainTank);
      const itemHolders = [
        { champion_id: mainCarry.id, role_th: `แครี่หลัก (${playstyle.startsWith("reroll") ? "ต้องทำ 3 ดาว" : "2 ดาว"})`, bis: cItems.bis, substitutes: cItems.subs },
        { champion_id: mainTank.id, role_th: "แทงก์หลักแนวหน้า", bis: tItems.bis, substitutes: tItems.subs },
      ];
      if (secCarry) {
        const sItems = buildHolderItems(secCarry);
        itemHolders.push({ champion_id: secCarry.id, role_th: "แครี่รอง / ถือของเหลือ", bis: sItems.bis, substitutes: sItems.subs });
      }

      const craftableBisAll = unique([...cItems.craftNow, ...tItems.craftNow]);
      const activeTraits = getTraitStatus(team, traitsMeta, emblemTraits);
      const traitLabels = activeTraits.slice(0, 5).map((t) => `${t.name} ${t.active_bp}`);

      const neededC = {};
      for (const iid of [...cItems.bis, ...tItems.bis.slice(0, 2)]) {
        const it = itemsById[iid];
        if (it) for (const cid of it.recipe || []) neededC[cid] = (neededC[cid] || 0) + 1;
      }
      const carouselPriority = Object.entries(neededC)
        .map(([k, v]) => [k, v - (compInv[k] || 0)])
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => k);

      const board = autoPositionBoard(team, mainCarry.id, mainTank.id, playstyle);
      const unitIdList = team.map((c) => c.id);
      const combatSim = simulateTeamCombat(data, { core_units: unitIdList, item_holders: itemHolders, board }, activeTraits, components, stage, level, gold, playerHp);
      const unlockChecklist = extractUnlockChecklist(unitIdList, champsById, ownedSet, components, completedItems, level, gold);

      const ownedInTeam = team.filter((c) => ownedSet.has(c.id));
      const traitPower = activeTraits.filter((t) => t.type !== "unique").reduce((acc, t) => acc + t.tier_level * 5, 0);
      let baseFit = combatSim.combat_power * 0.42 + Math.min(traitPower, 20) + Math.min(ownedInTeam.length * 6, 24) + info.itemFit * 0.22;
      if (craftableBisAll.length) baseFit += 6;
      if (playerHp <= 35 && playstyle === "fast_9") baseFit -= 10;

      let unlockPenalty = 0;
      for (const uEv of unlockChecklist) {
        if (uEv.champion_id === mainCarry.id || uEv.champion_id === mainTank.id) {
          if (uEv.status === "UNLOCKED") unlockPenalty += 4;
          else if (uEv.status === "LOCKED_HARD") unlockPenalty -= playerHp <= 45 ? 8 : 4;
        }
      }
      const finalScore = Math.round(Math.max(40, Math.min(99, baseFit - seedIdx * 1.5 + unlockPenalty)));
      const tierLabel = finalScore >= 88 ? "S+" : finalScore >= 78 ? "S" : "A";

      const pendingUnlocks = unlockChecklist.filter((u) => u.status !== "UNLOCKED");
      if (pendingUnlocks.length) {
        const u0 = pendingUnlocks[0];
        combatSim.diagnosis.splice(combatSim.diagnosis.length > 0 ? 1 : 0, 0, `🔓 เควสต์ปลดล็อก ${u0.name_en}: ${u0.progress_th}`);
        combatSim.diagnosis = combatSim.diagnosis.slice(0, 4);
      }

      const nonUnique = activeTraits.filter((t) => t.type !== "unique");
      const topT1 = nonUnique[0] ? nonUnique[0].name : primaryOrigin;
      const topT2 = nonUnique[1] ? nonUnique[1].name : "";
      const compTitleTh = `${topT1}${topT2 ? " × " + topT2 : ""} — แบกด้วย ${mainCarry.name_en}`;
      const compTitleEn = `Dynamic Flex: ${mainCarry.name_en} & ${mainTank.name_en}`;

      const whyParts = [];
      if (ownedInTeam.length) whyParts.push(`เก็บตัวที่คุณมีอยู่แล้วได้ ${ownedInTeam.length} ตัว (${ownedInTeam.slice(0, 4).map((c) => c.name_en).join(", ")})`);
      if (info.readyHits.length) whyParts.push(`ไอเทมเต็มที่มีเข้ากับ ${mainCarry.name_en} เป๊ะ (${info.readyHits.slice(0, 2).map((i) => itemsById[i]?.name_en).join(", ")})`);
      if (craftableBisAll.length) whyParts.push(`ผสมของหลักใส่ได้ทันที (${craftableBisAll.slice(0, 2).map((i) => itemsById[i]?.name_en).join(", ")})`);
      if (activeTraits.length) whyParts.push(`เปิดซินเนอร์จี้ครบ ${traitLabels.slice(0, 3).join(", ")}`);

      const carryProf = champProfile(mainCarry);
      const posTip = carryProf.is_melee
        ? `วาง ${mainCarry.name_en} เยื้องข้างแถวหน้าให้หลบแทงก์หลักศัตรูและพุ่งเข้าถึงแถวหลังไวที่สุด โดยให้ ${mainTank.name_en} ยืนกลางรับดาเมจและสกิล CC ก่อน`
        : `วาง ${mainCarry.name_en} มุมหลังสุดฝั่งที่ปลอดภัย โดยมี ${mainTank.name_en} ยืนแนวหน้ากลางรับดาเมจ และวางตัวรองกันมุมข้าง ๆ หลบตัวล้วง (Qiyana / Akali)`;

      const matchedSources = [];
      for (const core of proDuoCores) {
        const ov = (core.units || []).filter((u) => unitIdList.includes(u)).length;
        if (ov >= 2) {
          for (const s of (core.source || "").split("/")) {
            const st = s.trim();
            if (st && !matchedSources.includes(st)) matchedSources.push(st);
          }
        }
      }

      const dynCompId = `dyn_${mainCarry.id}_${seedIdx}`;
      const compObj = {
        id: dynCompId,
        is_dynamic: true,
        mode_label_th: seed.modeLabel,
        sources: matchedSources,
        name_th: compTitleTh,
        name_en: compTitleEn,
        tier: tierLabel,
        playstyle,
        playstyle_th: playstyleTh,
        difficulty: "ยืดหยุ่น (Flex)",
        damage_type: carryProf.archetype.split("_")[0],
        tags: unique([playstyle, carryProf.archetype.split("_")[0], ...activeTraits.map((t) => t.name)]),
        key_traits: activeTraits.map((t) => t.name),
        trait_breakpoints: traitLabels,
        active_traits_detail: activeTraits,
        summary_th: whyParts.join(" • "),
        core_units: unitIdList,
        early_units: team.filter((c) => (c.cost || 1) <= 2).map((c) => c.id),
        item_holders: itemHolders,
        board,
        positioning_tips_th: posTip,
        unlock_notes_th: mainCarry.unlock_condition_th || (secCarry ? `สายยืดหยุ่น: ถ้า ${mainCarry.name_en} โดนแย่ง โยกของใส่ ${secCarry.name_en} ได้ทันที` : "ปรับเปลี่ยนตัวเสริมตามร้านค้า"),
        unlock_checklist: unlockChecklist,
        leveling_plan: buildDynamicLevelingPlan(playstyle, mainCarry.name_en, mainTank.name_en),
        banner_image: mainCarry.splash || mainCarry.image || "",
        carry_image: mainCarry.image || "",
      };

      synthesized.push({
        comp_id: dynCompId,
        is_dynamic: true,
        mode_label_th: seed.modeLabel,
        sources: matchedSources,
        name_th: compTitleTh,
        name_en: compTitleEn,
        tier: tierLabel,
        playstyle,
        playstyle_th: playstyleTh,
        difficulty: "ยืดหยุ่น (Flex)",
        match_score: finalScore,
        item_score: Math.round(info.itemFit),
        champ_score: ownedSet.size ? Math.round(Math.min(100, (ownedInTeam.length / ownedSet.size) * 100)) : 60,
        craftable_bis: craftableBisAll,
        already_have_bis: info.readyHits,
        matched_core: ownedInTeam.map((c) => c.id),
        missing_core: unitIdList.filter((u) => !ownedSet.has(u)),
        carousel_priority: carouselPriority,
        pivot_reason_th: whyParts.join(" • "),
        next_action_th: buildStageAction(compObj, stage, level, gold, playerHp),
        active_traits: activeTraits,
        unlock_checklist: unlockChecklist,
        combat: combatSim,
        comp: compObj,
      });
    });

    synthesized.sort((a, b) => b.match_score - a.match_score);
    return synthesized;
  }

  function recommendSlamItems(data, components, dynamicComps, topCompIds) {
    const craftable = getCraftableItems(data, components);
    const scored = [];
    for (const item of craftable) {
      const iid = item.id;
      const matchingComps = [];
      let topHits = 0;
      for (const drec of dynamicComps || []) {
        const dc = drec.comp || {};
        if ((dc.item_holders || []).some((h) => (h.bis || []).includes(iid))) {
          matchingComps.push(dc.name_th);
          topHits += 2;
        }
      }
      for (const comp of data.comps || []) {
        if ((comp.item_holders || []).some((h) => (h.bis || []).includes(iid))) {
          if (!matchingComps.includes(comp.name_th)) matchingComps.push(comp.name_th);
          if (topCompIds && topCompIds.has(comp.id)) topHits += 1;
        }
      }
      const base = { S: 90, A: 78, B: 65 }[item.slam_tier || "A"] || 72;
      const score = Math.min(99, base + topHits * 6 + Math.min(matchingComps.length * 2, 8));
      scored.push({ item, score, matching_comps: matchingComps.slice(0, 3), top_comp_fit: topHits > 0 });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  function recommendComps(data, req) {
    const components = req.components || [];
    const completedItems = req.completed_items || [];
    const champions = req.champions || [];
    const augments = req.augments || [];
    const stage = req.stage || "1-1";
    const level = Number(req.level || 1);
    const gold = Number(req.gold || 0);
    const playerHp = Number(req.player_hp ?? 100);

    const itemsById = Object.fromEntries((data.completed_items || []).map((i) => [i.id, i]));
    const champsById = Object.fromEntries((data.champions || []).map((c) => [c.id, c]));
    const augmentsById = Object.fromEntries((data.augments || []).map((a) => [a.id, a]));
    const compInv = countList(components);
    const doneInv = countList(completedItems);
    const champSet = new Set(champions);
    const augObjs = augments.map((a) => augmentsById[a]).filter(Boolean);

    const dynamicComps = synthesizeSituationalComps(data, components, completedItems, champions, augments, stage, level, gold, playerHp, 4);

    const playerTraits = {};
    for (const cid of champSet) {
      const ch = champsById[cid];
      if (ch) for (const t of ch.traits || []) playerTraits[t] = (playerTraits[t] || 0) + 1;
    }

    const hasInput = Boolean(components.length || completedItems.length || champions.length || augments.length);
    const results = [];

    for (const comp of data.comps || []) {
      const bisItems = [];
      const primaryBis = new Set();
      (comp.item_holders || []).forEach((h, idx) => {
        for (const iid of h.bis || []) {
          bisItems.push(iid);
          if (idx === 0) primaryBis.add(iid);
        }
      });

      const craftableBis = [];
      const alreadyHaveBis = [];
      let itemPts = 0;
      const maxItemPts = Math.max(bisItems.length * 2, 1);
      const tInv = cloneMap(compInv);
      const tDone = cloneMap(doneInv);

      for (const iid of bisItems) {
        const w = primaryBis.has(iid) ? 1.25 : 1.0;
        if ((tDone[iid] || 0) > 0) {
          tDone[iid]--;
          alreadyHaveBis.push(iid);
          itemPts += 2 * w;
          continue;
        }
        const it = itemsById[iid];
        if (!it) continue;
        const [c1, c2] = it.recipe;
        const ok = c1 === c2 ? (tInv[c1] || 0) >= 2 : (tInv[c1] || 0) >= 1 && (tInv[c2] || 0) >= 1;
        if (ok) {
          tInv[c1]--;
          tInv[c2]--;
          craftableBis.push(iid);
          itemPts += 1.85 * w;
        } else if ((tInv[c1] || 0) >= 1 || (tInv[c2] || 0) >= 1) {
          if ((tInv[c1] || 0) >= 1) tInv[c1]--;
          else tInv[c2]--;
          itemPts += 0.75 * w;
        }
      }
      const rawItemScore = components.length || completedItems.length ? Math.min(100, (itemPts / maxItemPts) * 100) : 50;

      const coreUnits = comp.core_units || [];
      const earlyUnits = comp.early_units || [];
      const carryIds = new Set((comp.item_holders || []).slice(0, 2).map((h) => h.champion_id));
      const matchedCore = coreUnits.filter((u) => champSet.has(u));
      const matchedEarly = earlyUnits.filter((u) => champSet.has(u) && !matchedCore.includes(u));

      let champPts = 0;
      for (const uid of matchedCore) {
        const cost = (champsById[uid] || {}).cost || 1;
        champPts += carryIds.has(uid) ? 2.4 : cost >= 4 ? 1.8 : 1.2;
      }
      champPts += matchedEarly.length * 0.7;
      const tOv = (comp.key_traits || []).reduce((acc, t) => acc + (playerTraits[t] || 0), 0);
      champPts += Math.min(tOv * 0.45, 2.5);
      const rawChampScore = champions.length ? Math.min(100, (champPts / Math.max(coreUnits.length * 1.1, 4)) * 100) : 50;

      let augScore = 60;
      const matchedAugs = [];
      if (augObjs.length) {
        let delta = 0;
        const cTags = new Set([...(comp.tags || []), comp.playstyle || "", ...(comp.key_traits || [])]);
        for (const a of augObjs) {
          if ((a.synergy_tags || []).some((t) => cTags.has(t))) {
            delta += 18;
            matchedAugs.push(a.id);
          } else if (a.tier === "S+" || a.tier === "S") {
            delta += 6;
          }
        }
        augScore = Math.max(25, Math.min(100, 55 + delta));
      }

      const tierBonus = { "S+": 10, S: 7, A: 4, B: 1 }[comp.tier || "A"] || 3;
      const stagePen = (comp.playstyle === "reroll_5" || comp.playstyle === "reroll_6") && level >= 8 && !matchedCore.length ? -12 : 0;
      const total = Math.round(
        Math.max(10, Math.min(99, hasInput ? rawItemScore * 0.44 + rawChampScore * 0.36 + augScore * 0.14 + tierBonus + stagePen : TIER_BASE_SCORE[comp.tier || "A"] || 75))
      );

      const neededC = {};
      for (const h of comp.item_holders || []) {
        for (const iid of h.bis || []) {
          const it = itemsById[iid];
          if (it) for (const c of it.recipe || []) neededC[c] = (neededC[c] || 0) + 1;
        }
      }
      const carouselPriority = Object.entries(neededC)
        .map(([k, v]) => [k, v - (compInv[k] || 0)])
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => k);

      const reasons = [];
      if (alreadyHaveBis.length) reasons.push(`มีไอเทมหลักแล้ว (${alreadyHaveBis.slice(0, 2).map((i) => itemsById[i]?.name_th).join(", ")})`);
      if (craftableBis.length) reasons.push(`ผสมของหลักได้ทันที (${craftableBis.slice(0, 2).map((i) => itemsById[i]?.name_th).join(", ")})`);
      if (matchedCore.length) reasons.push(`มีตัวหลักในคอมพ์ (${matchedCore.slice(0, 3).map((c) => champsById[c]?.name_en).join(", ")})`);
      if (matchedAugs.length) reasons.push("เข้ากับ Augment ที่เลือกไว้");
      if (!reasons.length) reasons.push(comp.summary_th || "คอมพ์เมต้าแกร่งประจำแพตช์ 19.2");

      const metaTeam = coreUnits.map((u) => champsById[u]).filter(Boolean);
      const metaTraits = getTraitStatus(metaTeam, data.traits || {}, {});
      const metaCombat = simulateTeamCombat(data, comp, metaTraits, components, stage, level, gold, playerHp);
      const metaUnlocks = extractUnlockChecklist(coreUnits, champsById, champSet, components, completedItems, level, gold);

      results.push({
        comp_id: comp.id,
        is_dynamic: false,
        sources: comp.sources || [],
        name_th: comp.name_th,
        name_en: comp.name_en,
        tier: comp.tier,
        playstyle: comp.playstyle,
        playstyle_th: comp.playstyle_th || "",
        difficulty: comp.difficulty || "ปานกลาง",
        match_score: total,
        item_score: Math.round(rawItemScore),
        champ_score: Math.round(rawChampScore),
        augment_score: Math.round(augScore),
        craftable_bis: craftableBis,
        already_have_bis: alreadyHaveBis,
        matched_core: matchedCore,
        missing_core: coreUnits.filter((u) => !champSet.has(u)),
        carousel_priority: carouselPriority,
        pivot_reason_th: reasons.join(" • "),
        next_action_th: buildStageAction(comp, stage, level, gold, playerHp),
        active_traits: metaTraits,
        unlock_checklist: metaUnlocks,
        combat: metaCombat,
        comp,
      });
    }

    results.sort((a, b) => b.match_score - a.match_score || (TIER_BASE_SCORE[b.tier] || 70) - (TIER_BASE_SCORE[a.tier] || 70));
    const slamItems = recommendSlamItems(data, components, dynamicComps.slice(0, 2), new Set(results.slice(0, 3).map((r) => r.comp_id)));

    return {
      dynamic_comps: dynamicComps,
      recommendations: results,
      slam_items: slamItems,
      roll_odds: ROLL_ODDS[level] || ROLL_ODDS[8],
      level,
      stage,
      gold,
    };
  }

  function compareAugments(data, req) {
    const augById = Object.fromEntries((data.augments || []).map((a) => [a.id, a]));
    const comp = req.custom_comp || (data.comps || []).find((c) => c.id === req.selected_comp_id) || null;
    const major = parseInt(String(req.stage || "2-1").split("-")[0], 10) || 2;

    const evaluated = [];
    for (const aid of req.augment_ids || []) {
      const aug = augById[aid];
      if (!aug) continue;
      let score = TIER_BASE_SCORE[aug.tier || "A"] || 75;
      const notes = [];
      const cat = aug.category || "Combat";

      if (cat === "Econ") {
        if (major <= 2) { score += 10; notes.push("เก่งมากในช่วงเปิดเกม/สเตจ 2-1 ช่วยปั้นเศรษฐกิจนำล็อบบี้"); }
        else if (major === 3) { score += 2; notes.push("พอหยิบได้ในสเตจ 3-2 ถ้าเลือดยังเยอะ (>70)"); }
        else { score -= 14; notes.push("สเตจ 4-2 ค่อนข้างช้า ควรเน้น Augment สายสู้ (Combat) มากกว่า"); }
      } else if (cat === "Combat") {
        score += major >= 3 ? 9 : 4;
        notes.push(major >= 3 ? "เพิ่มพลังสู้ทันทีในสเตจกลาง-ท้ายเกม" : "ช่วยประคองเลือดและทำวินสตรีคต้นเกมได้ดี");
      } else if (cat === "Item") {
        score += 6;
        notes.push("ช่วยแก้ปัญหาของขาดหรือได้ของ Artifact/Radiant พลิกเกม");
      } else if (cat === "Trait") score += 4;

      let synMatch = false;
      if (comp) {
        const cTags = new Set([...(comp.tags || []), ...(comp.key_traits || []), comp.playstyle || ""]);
        const aTags = aug.synergy_tags || [];
        if (aTags.some((t) => cTags.has(t))) {
          score += 13;
          synMatch = true;
          notes.push(`เข้ากับคอมพ์ ${comp.name_th} โดยตรง!`);
        } else if (aTags.includes("reroll") && (comp.playstyle || "").startsWith("fast")) {
          score -= 12;
          notes.push("สายโรลไม่ค่อยเข้ากับคอมพ์ Fast 8/9 ที่เลือกไว้");
        } else if (aTags.includes("fast_9") && (comp.playstyle || "").startsWith("reroll")) {
          score -= 10;
          notes.push("สายเร่งเลเวลไม่ค่อยเข้ากับคอมพ์ Reroll");
        }
      }

      evaluated.push({ augment: aug, score: Math.round(Math.max(20, Math.min(99, score))), synergy_match: synMatch, reasons_th: notes });
    }

    evaluated.sort((a, b) => b.score - a.score);
    evaluated.forEach((e, idx) => {
      e.verdict_th = idx === 0 ? "แนะนำให้เลือกชิ้นนี้" : idx === 1 ? "ทางเลือกรองที่ดี" : "ควรเลี่ยง / กดรีโรลช่องนี้";
      e.verdict_badge = idx === 0 ? "PICK" : idx === 1 ? "OK" : "REROLL";
    });

    return { stage: req.stage || "2-1", selected_comp: comp ? comp.name_th : null, ranked: evaluated };
  }

  function fuzzyMatchOcrText(data, rawText) {
    const textNorm = normalizeText(rawText);
    const lines = String(rawText || "").split(/\r?\n/).map(normalizeText).filter((l) => l.length >= 3);
    const cands = [textNorm, ...lines];

    const matchCol = (col, threshold, limit) => {
      const found = [];
      const seen = new Set();
      for (const item of col || []) {
        const names = [item.name_en, item.name_th, ...(item.aliases || [])].filter(Boolean);
        let best = 0;
        for (const name of names) {
          const nn = normalizeText(name);
          if (nn.length < 3) continue;
          if (textNorm.includes(nn)) { best = 1; break; }
          for (const line of cands) {
            if (!line) continue;
            const r = similarity(nn, line);
            if (r > best) best = r;
          }
        }
        if (best >= threshold && !seen.has(item.id)) {
          seen.add(item.id);
          found.push({ id: item.id, name_en: item.name_en, name_th: item.name_th, confidence: Math.round(best * 100) });
        }
      }
      found.sort((a, b) => b.confidence - a.confidence);
      return found.slice(0, limit);
    };

    return {
      augments: matchCol(data.augments, 0.7, 5),
      champions: matchCol(data.champions, 0.78, 10),
      completed_items: matchCol(data.completed_items, 0.75, 6),
      components: matchCol(data.components, 0.78, 6),
    };
  }

  async function analyzeVisionDirect(data, req) {
    if (!req.api_key || req.api_key.trim().length < 10) {
      throw new Error("กรุณากรอก Gemini API Key ก่อนใช้งาน AI Vision");
    }
    let imgB64 = req.image_base64 || "";
    let mimeType = req.mime_type || "image/png";
    if (imgB64.startsWith("data:") && imgB64.includes(",")) {
      const [hdr, body] = imgB64.split(",", 2);
      imgB64 = body;
      const m = hdr.match(/data:([^;]+);/);
      if (m) mimeType = m[1];
    }

    const compIds = (data.components || []).map((c) => c.id);
    const itemIds = (data.completed_items || []).map((i) => i.id);
    const champIds = (data.champions || []).map((c) => c.id);
    const augIds = (data.augments || []).map((a) => a.id);
    const compNames = (data.comps || []).map((c) => `${c.id}: ${c.name_en} (${c.name_th})`);

    const prompt = `คุณคือโค้ชระดับ Challenger ของเกม Golden Spatula (Set 19: Prismatic Tour / Patch 19.2)
วิเคราะห์ภาพหน้าจอเกมที่แนบมา แล้วตอบกลับเป็น JSON ล้วนตามโครงสร้างนี้:
{"screen_type":"augment_select|gameplay|shop|carousel|unknown","stage":"","level":0,"gold":0,"hp":0,"detected_components":[],"detected_completed_items":[],"detected_champions":[],"detected_augments_raw":[],"detected_augment_ids":[],"recommended_augment_pick":"","recommended_comp_id":"","coaching_summary_th":"สรุป 3-5 ข้อภาษาไทย"}
Context: สเตจ=${req.stage || "-"}, คอมพ์=${req.current_comp_name || "-"}, คำถาม=${req.question || "ช่วยวิเคราะห์และแนะนำการเล่นต่อที่ดีที่สุด"}
Allowed IDs:
- components: ${compIds.join(", ")}
- completed_items: ${itemIds.join(", ")}
- champions: ${champIds.join(", ")}
- augments: ${augIds.slice(0, 80).join(", ")}
- comps: ${compNames.join("; ")}`;

    const models = unique([req.model || "gemini-2.5-flash", "gemini-2.0-flash"]);
    let lastErr = "";
    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(req.api_key.trim())}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: imgB64 } }] }],
            generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
          }),
        });
        if (!res.ok) {
          lastErr = `${model} HTTP ${res.status}`;
          continue;
        }
        const json = await res.json();
        let text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        if (text.startsWith("```")) text = text.replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
        const parsed = JSON.parse(text);
        parsed.detected_components = (parsed.detected_components || []).filter((x) => compIds.includes(x));
        parsed.detected_completed_items = (parsed.detected_completed_items || []).filter((x) => itemIds.includes(x));
        parsed.detected_champions = (parsed.detected_champions || []).filter((x) => champIds.includes(x));
        parsed.detected_augment_ids = (parsed.detected_augment_ids || []).filter((x) => augIds.includes(x));
        parsed.model_used = model;
        return parsed;
      } catch (e) {
        lastErr = `${model}: ${e.message}`;
      }
    }
    throw new Error(`เรียก Gemini Vision ไม่สำเร็จ: ${lastErr}`);
  }

  global.GSLocalEngine = {
    ROLL_ODDS,
    getCraftableItems,
    evaluateUnlockStatus,
    simulateTeamCombat,
    recommendComps,
    compareAugments,
    fuzzyMatchOcrText,
    analyzeVisionDirect,
  };
})(window);
