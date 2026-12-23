from __future__ import annotations

from collections import Counter
from difflib import SequenceMatcher
import re
from typing import Any


ROLL_ODDS: dict[int, list[int]] = {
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
}

TIER_BASE_SCORE = {"S+": 96, "S": 90, "A": 78, "B": 65, "C": 52}

# Stage combat benchmarks for evaluating if Team DPS & Frontline EHP are strong enough
STAGE_BENCHMARKS: dict[int, dict[str, float]] = {
    1: {"dps": 280.0, "ehp": 3500.0},
    2: {"dps": 680.0, "ehp": 8500.0},
    3: {"dps": 1250.0, "ehp": 15500.0},
    4: {"dps": 1950.0, "ehp": 24000.0},
    5: {"dps": 2650.0, "ehp": 32500.0},
}

STAR_HP_MULT = {1: 1.0, 2: 1.8, 3: 3.24}
STAR_AD_MULT = {1: 1.0, 2: 1.5, 3: 2.25}


def _compute_trait_bonuses(active_traits: list[dict[str, Any]]) -> dict[str, Any]:
    """Convert active Set 19 trait breakpoints into concrete combat stat modifiers."""
    b: dict[str, float] = {
        "team_hp": 0.0,
        "front_hp": 0.0,
        "team_armor": 0.0,
        "team_mr": 0.0,
        "front_durability": 0.0,
        "team_ap": 0.0,
        "team_ad_pct": 0.0,
        "team_as_pct": 0.0,
        "team_crit_pct": 0.0,
        "team_dmg_amp": 0.0,
        "team_mana_regen": 0.0,
        "front_shield": 0.0,
        "omnivamp": 0.0,
    }
    spell_crit = False

    for t in active_traits:
        name = t.get("name", "")
        lvl = max(1, int(t.get("tier_level", 1)))
        if name == "Frontman":
            b["team_hp"] += [140, 280, 500][min(lvl - 1, 2)]
            b["front_hp"] += [220, 480, 880][min(lvl - 1, 2)]
        elif name == "Bodyguard":
            val = [24, 48, 80][min(lvl - 1, 2)]
            b["team_armor"] += val
            b["team_mr"] += val
        elif name == "Juggernaut":
            b["front_durability"] += [0.16, 0.28, 0.40][min(lvl - 1, 2)]
        elif name == "Arcanist":
            b["team_ap"] += [25, 52, 88][min(lvl - 1, 2)]
        elif name == "Swiftstriker":
            b["team_as_pct"] += [22, 48, 85][min(lvl - 1, 2)]
        elif name == "Hitmaker":
            b["team_ad_pct"] += [20, 42][min(lvl - 1, 1)]
        elif name == "Prodigy":
            b["team_mana_regen"] += [2.0, 4.5][min(lvl - 1, 1)]
        elif name == "Renegade":
            b["team_crit_pct"] += [22, 42][min(lvl - 1, 1)]
            b["team_dmg_amp"] += [10, 22][min(lvl - 1, 1)]
            spell_crit = True
        elif name == "Slayer":
            b["team_as_pct"] += [15, 30][min(lvl - 1, 1)]
            b["omnivamp"] += [15, 28][min(lvl - 1, 1)]
        elif name == "Choreographer":
            b["front_shield"] += [240, 480][min(lvl - 1, 1)]
            b["team_dmg_amp"] += [14, 28][min(lvl - 1, 1)]
        elif name == "Trickshot":
            b["team_dmg_amp"] += [12, 26][min(lvl - 1, 1)]
        elif name == "K/DA":
            b["team_hp"] += [140, 280, 460][min(lvl - 1, 2)]
            b["team_ap"] += [14, 28, 46][min(lvl - 1, 2)]
            b["team_ad_pct"] += [12, 24, 40][min(lvl - 1, 2)]
        elif name == "Ionic Spark":
            b["team_hp"] += [180, 360, 620, 1100][min(lvl - 1, 3)]
            b["team_ap"] += [12, 24, 42, 75][min(lvl - 1, 3)]
        elif name == "Pentakill":
            b["front_durability"] += [0.10, 0.18, 0.28][min(lvl - 1, 2)]
            b["team_dmg_amp"] += [12, 24, 42][min(lvl - 1, 2)]
        elif name == "True Damage":
            b["team_dmg_amp"] += [14, 28, 45][min(lvl - 1, 2)]
        elif name == "Beach Pop":
            b["team_as_pct"] += [14, 28, 48][min(lvl - 1, 2)]
            b["team_mana_regen"] += [1.5, 3.0, 5.0][min(lvl - 1, 2)]
        elif name == "Heartsteel":
            b["team_hp"] += [100, 220, 450][min(lvl - 1, 2)]
            b["team_dmg_amp"] += [8, 18, 35][min(lvl - 1, 2)]
        elif name == "Classical":
            b["team_dmg_amp"] += [12, 26, 48][min(lvl - 1, 2)]
        elif name == "Rock":
            b["team_ad_pct"] += [14, 28, 48][min(lvl - 1, 2)]
            b["team_ap"] += [14, 28, 48][min(lvl - 1, 2)]
        elif name == "Jazz":
            b["team_hp"] += 120 * lvl
            b["team_dmg_amp"] += 10 * lvl
        elif name in ("Gu Feng", "Hyperpop", "Illbeats", "EDM", "Encore"):
            b["team_as_pct"] += 12 * lvl
            b["team_dmg_amp"] += 10 * lvl
        elif t.get("type") == "unique":
            b["team_dmg_amp"] += 5.0

    b["spell_crit"] = 1.0 if spell_crit else 0.0
    return b


def _simulate_unit_stats(
    ch: dict[str, Any],
    star: int,
    item_ids: list[str],
    items_by_id: dict[str, dict[str, Any]],
    trait_bonuses: dict[str, Any],
) -> dict[str, Any]:
    """Compute realistic combat HP, EHP, AD, AS, AP, Cast Rate, Auto DPS & Skill DPS for 1 champion."""
    st = ch.get("stats", {})
    sk = ch.get("skill", {})
    prof = _champ_profile(ch)
    is_front = prof["is_frontline"]

    base_hp = float(st.get("hp", 750)) * STAR_HP_MULT.get(star, 1.8)
    base_ad = float(st.get("ad", 60)) * STAR_AD_MULT.get(star, 1.5)
    base_as = float(st.get("as", 0.75))
    armor = float(st.get("armor", 35)) + trait_bonuses["team_armor"]
    mr = float(st.get("mr", 35)) + trait_bonuses["team_mr"]
    mana_max = float(st.get("mana_max", 65))

    hp = base_hp + trait_bonuses["team_hp"] + (trait_bonuses["front_hp"] if is_front else 0.0)
    ad_pct = trait_bonuses["team_ad_pct"]
    as_pct = trait_bonuses["team_as_pct"]
    ap = 100.0 + trait_bonuses["team_ap"]
    crit_pct = 25.0 + trait_bonuses["team_crit_pct"]
    dmg_amp = trait_bonuses["team_dmg_amp"]
    mana_regen = trait_bonuses["team_mana_regen"]
    mana_per_atk = 10.0
    mana_discount = 0.0
    durability = trait_bonuses["front_durability"] if is_front else 0.0
    shield = float(sk.get("shield", 0)) * STAR_AD_MULT.get(star, 1.5) + (
        trait_bonuses["front_shield"] if is_front else 0.0
    )
    heal = float(sk.get("heal", 0)) * STAR_AD_MULT.get(star, 1.5)
    spell_crit = bool(trait_bonuses.get("spell_crit", 0.0))
    item_utils: set[str] = set()

    for iid in item_ids:
        it = items_by_id.get(iid)
        if not it:
            continue
        ist = it.get("stats", {})
        hp += float(ist.get("hp", 0))
        ad_pct += float(ist.get("ad_pct", 0))
        as_pct += float(ist.get("as_pct", 0))
        ap += float(ist.get("ap", 0))
        armor += float(ist.get("armor", 0))
        mr += float(ist.get("mr", 0))
        crit_pct += float(ist.get("crit_pct", 0))
        dmg_amp += float(ist.get("dmg_amp", 0))
        mana_regen += float(ist.get("mana_regen", 0))
        mana_per_atk += float(ist.get("mana_per_attack", 0))
        mana_discount += float(ist.get("mana_discount", 0))
        durability += float(ist.get("durability", 0)) / 100.0
        if ist.get("shield_pct_hp"):
            shield += hp * (float(ist["shield_pct_hp"]) / 100.0)
        if ist.get("spell_crit"):
            spell_crit = True
        for u in ist.get("utility", []):
            item_utils.add(u)

    # Final effective combat numbers
    durability = min(0.65, durability)
    final_ad = base_ad * (1.0 + ad_pct / 100.0)
    final_as = min(3.5, base_as * (1.0 + as_pct / 100.0))
    crit_rate = min(1.0, crit_pct / 100.0)
    crit_mult = 1.0 + crit_rate * 0.40
    amp_mult = 1.0 + dmg_amp / 100.0

    # EHP formula: HP * (1 + avg_def/100) / (1 - durability) + Shields + Effective Heals
    avg_def = (armor + mr) / 2.0
    mitigation = (1.0 + avg_def / 100.0) / max(0.35, 1.0 - durability)
    ehp = (hp + heal * 1.2) * mitigation + shield * (1.0 + avg_def / 140.0)

    # Cast rate (casts per second) — handle Ammo (Gnar/Jhin), Time (Smeech), and Manaless (Olaf/Kennen)
    off_role = (ch.get("official_role") or "").lower()
    if "ammo" in off_role and 0 < mana_max <= 10:
        casts_per_sec = min(1.5, final_as / max(1.0, mana_max))
    elif "time" in off_role and 0 < mana_max <= 10:
        casts_per_sec = min(1.0, 1.0 / max(2.0, mana_max))
    elif "manaless" in off_role or mana_max <= 0:
        casts_per_sec = 0.28
    else:
        eff_mana_max = max(20.0, mana_max - mana_discount)
        tank_hit_mana = 7.0 if is_front else 1.0
        mana_per_sec = final_as * mana_per_atk + mana_regen + tank_hit_mana
        casts_per_sec = min(1.2, mana_per_sec / eff_mana_max)

    # Auto DPS & Skill DPS
    auto_dps = final_ad * final_as * crit_mult * amp_mult

    dmgs = sk.get("base_dmg", [200, 320, 550])
    skill_base = float(dmgs[min(max(star - 1, 0), len(dmgs) - 1)])
    targets = float(sk.get("targets", 1.5))
    dtype = sk.get("damage_type", "AP")
    if dtype == "AP":
        skill_raw = skill_base * (ap / 100.0)
    elif dtype == "AD":
        skill_raw = skill_base * (1.0 + ad_pct / 110.0)
    else:
        skill_raw = skill_base * ((ap / 100.0) * 0.55 + (1.0 + ad_pct / 110.0) * 0.45)

    skill_crit_mult = crit_mult if spell_crit else 1.0
    skill_dps = skill_raw * (0.75 + 0.25 * targets) * casts_per_sec * skill_crit_mult * amp_mult
    total_dps = auto_dps + skill_dps

    phys_dps = auto_dps + (skill_dps if dtype == "AD" else (skill_dps * 0.5 if dtype == "Hybrid" else 0.0))
    mag_dps = skill_dps if dtype == "AP" else (skill_dps * 0.5 if dtype == "Hybrid" else 0.0)

    return {
        "champion_id": ch["id"],
        "name_en": ch["name_en"],
        "name_th": ch["name_th"],
        "cost": ch.get("cost", 1),
        "star": star,
        "image": ch.get("image", ""),
        "is_frontline": is_front,
        "items": item_ids,
        "hp": round(hp),
        "armor": round(armor),
        "mr": round(mr),
        "shield": round(shield),
        "ehp": round(ehp),
        "ad": round(final_ad),
        "as": round(final_as, 2),
        "ap": round(ap),
        "casts_per_sec": round(casts_per_sec, 2),
        "auto_dps": round(auto_dps),
        "skill_dps": round(skill_dps),
        "total_dps": round(total_dps),
        "phys_dps": round(phys_dps),
        "mag_dps": round(mag_dps),
        "cc_sec": float(sk.get("cc_sec", 0.0)),
        "skill_name_th": sk.get("name_th", ""),
        "skill_desc_th": sk.get("desc_th", ""),
        "skill_tags": list(set(sk.get("tags", [])) | item_utils),
    }


def simulate_team_combat(
    data: dict[str, Any],
    comp: dict[str, Any],
    active_traits: list[dict[str, Any]],
    components: list[str],
    stage: str = "3-2",
    level: int = 6,
    gold: int = 30,
    player_hp: int = 75,
) -> dict[str, Any]:
    """
    Simulate full team combat stats (HP, EHP, Auto DPS, Skill DPS, Cast Rate, AD/AP split,
    CC/Shred/Anti-heal coverage) and compute mathematical Best Tactical Recommendations!
    """
    champs_by_id = {c["id"]: c for c in data.get("champions", [])}
    items_by_id = _item_map(data)
    trait_bonuses = _compute_trait_bonuses(active_traits)

    holder_items = {h["champion_id"]: h.get("bis", []) for h in comp.get("item_holders", [])}
    board_stars = {b["champion_id"]: b.get("star", 2) for b in comp.get("board", [])}

    stage_major = 1
    try:
        stage_major = int(stage.split("-")[0])
    except Exception:
        pass
    bench = STAGE_BENCHMARKS.get(min(5, max(1, stage_major)), STAGE_BENCHMARKS[1])

    unit_reports: list[dict[str, Any]] = []
    all_tags: set[str] = set()
    total_dps = 0
    total_phys = 0
    total_mag = 0
    total_hp = 0
    frontline_ehp = 0
    total_cc = 0.0

    for uid in comp.get("core_units", []):
        ch = champs_by_id.get(uid)
        if not ch:
            continue
        star = board_stars.get(uid, 2)
        items = holder_items.get(uid, [])
        rep = _simulate_unit_stats(ch, star, items, items_by_id, trait_bonuses)
        unit_reports.append(rep)
        total_dps += rep["total_dps"]
        total_phys += rep["phys_dps"]
        total_mag += rep["mag_dps"]
        total_hp += rep["hp"]
        if rep["is_frontline"]:
            frontline_ehp += rep["ehp"]
        total_cc += rep["cc_sec"]
        all_tags.update(rep["skill_tags"])

    unit_reports.sort(key=lambda u: u["total_dps"], reverse=True)

    ad_pct = round((total_phys / max(1, total_dps)) * 100)
    ap_pct = 100 - ad_pct

    # Sub-scores (0..100) against stage benchmarks
    dps_score = round(min(100.0, (total_dps / bench["dps"]) * 82.0))
    ehp_score = round(min(100.0, (frontline_ehp / bench["ehp"]) * 82.0))

    has_cc = total_cc >= 1.5
    has_antiheal = "antiheal" in all_tags
    has_mr_shred = "mr_shred" in all_tags
    has_armor_sunder = "armor_sunder" in all_tags
    has_heal = "heal" in all_tags or "shield" in all_tags

    util_pts = 45
    if has_cc:
        util_pts += 15
    if has_antiheal:
        util_pts += 14
    if (ap_pct >= 55 and has_mr_shred) or (ad_pct >= 55 and has_armor_sunder):
        util_pts += 16
    if has_heal:
        util_pts += 10
    utility_score = min(100, util_pts)

    combat_power = round(dps_score * 0.42 + ehp_score * 0.36 + utility_score * 0.22)

    # Simulate exact stat gain of every craftable item on Main Carry & Main Tank!
    craftable = get_craftable_items(data, components)
    best_upgrade_th = ""
    best_upgrade_item_id = None
    best_upgrade_champ_id = None

    if craftable and comp.get("item_holders"):
        carry_id = comp["item_holders"][0]["champion_id"]
        tank_id = comp["item_holders"][1]["champion_id"] if len(comp["item_holders"]) > 1 else carry_id
        carry_ch = champs_by_id.get(carry_id)
        tank_ch = champs_by_id.get(tank_id)

        best_gain_score = 0.0
        for it in craftable:
            iid = it["id"]
            if carry_ch:
                base_c = _simulate_unit_stats(carry_ch, board_stars.get(carry_id, 2), [], items_by_id, trait_bonuses)
                with_c = _simulate_unit_stats(carry_ch, board_stars.get(carry_id, 2), [iid], items_by_id, trait_bonuses)
                dps_gain = with_c["total_dps"] - base_c["total_dps"]
                dps_pct_gain = (dps_gain / max(1, base_c["total_dps"])) * 100.0
                if dps_pct_gain > best_gain_score:
                    best_gain_score = dps_pct_gain
                    best_upgrade_item_id = iid
                    best_upgrade_champ_id = carry_id
                    best_upgrade_th = (
                        f"ผสม {it['name_en']} ใส่ {carry_ch['name_en']} → เพิ่มดาเมจจริง +{dps_gain} DPS (+{round(dps_pct_gain)}%) "
                        f"ร่ายสกิล {with_c['casts_per_sec']} ครั้ง/วิ"
                    )
            if tank_ch:
                base_t = _simulate_unit_stats(tank_ch, board_stars.get(tank_id, 2), [], items_by_id, trait_bonuses)
                with_t = _simulate_unit_stats(tank_ch, board_stars.get(tank_id, 2), [iid], items_by_id, trait_bonuses)
                ehp_gain = with_t["ehp"] - base_t["ehp"]
                ehp_pct_gain = (ehp_gain / max(1, base_t["ehp"])) * 100.0
                # Prioritize tank upgrade if frontline EHP is lagging behind DPS
                weight = 1.25 if ehp_score < dps_score else 0.85
                if ehp_pct_gain * weight > best_gain_score:
                    best_gain_score = ehp_pct_gain * weight
                    best_upgrade_item_id = iid
                    best_upgrade_champ_id = tank_id
                    best_upgrade_th = (
                        f"ผสม {it['name_en']} ใส่ {tank_ch['name_en']} → เพิ่มความถึกแนวหน้า +{ehp_gain:,} EHP (+{round(ehp_pct_gain)}%)"
                    )

    # Mathematical Bottleneck Diagnosis & #1 Best Tactical Recommendation
    diagnosis: list[str] = []

    if player_hp <= 35:
        diagnosis.append(
            f"🚨 เลือดคุณวิกฤต ({player_hp} HP) — ห้ามเก็บเงินแล้ว! กด Roll ปิด 2 ดาวและผสมของสู้ทันทีเพื่อยื้อชีวิต"
        )
    elif player_hp <= 55 and gold >= 30:
        diagnosis.append(
            f"⚠️ เลือดเริ่มต่ำ ({player_hp} HP) — โรลปรับแนวหน้าให้แข็งก่อน (EHP {frontline_ehp:,}) อย่าฝืนประหยัดทองเกินไป"
        )

    if best_upgrade_th:
        diagnosis.append(f"⚡ คุ้มค่าที่สุดตอนนี้: {best_upgrade_th}")

    if ehp_score < 72:
        diagnosis.append(
            f"🛡️ แนวหน้ายังบาง (EHP {frontline_ehp:,} ต่ำกว่าเกณฑ์สเตจ {stage_major}) → รีบเสริมของเลือด/เกราะ (Warmog / Crownguard / Gargoyle)"
        )
    if dps_score < 72:
        diagnosis.append(
            f"🔥 ดาเมจทีมยังไม่พอปิดไฟต์ ({total_dps:,} DPS) → เน้นทำ 3 ชิ้นหลักให้แครี่หรืออัป 2-3 ดาวตัวแบกก่อน"
        )
    if ap_pct >= 60 and not has_mr_shred:
        diagnosis.append(
            f"🔮 ทีมทำดาเมจเวทถึง {ap_pct}% แต่ยังขาดลดกันเวท (MR Shred) → ผสม Ionic Spark หรือ Void Staff จะเพิ่ม DPS ทั้งทีม ~22%"
        )
    if ad_pct >= 60 and not has_armor_sunder:
        diagnosis.append(
            f"⚔️ ทีมทำดาเมจกายภาพถึง {ad_pct}% แต่ยังขาดเจาะเกราะ (Sunder) → ผสม Evenshroud หรือ Last Whisper จะยิงแทงก์ละลายไวขึ้นมาก"
        )
    if not has_antiheal:
        diagnosis.append(
            "🩹 ยังไม่มีตัดฮีล (Anti-heal) → พิจารณา Sunfire Cape / Morellonomicon / Red Buff แก้ทางทีมดูดเลือด"
        )
    if not has_cc:
        diagnosis.append(
            "❄️ ทีมมีสกิล CC น้อย ({:.1f} วิ) → ควรเติมตัวคุมจังหวะอย่าง Leona / Thresh / Ekko / Swain".format(total_cc)
        )

    if not diagnosis:
        diagnosis.append(
            f"✅ บอร์ดสมดุลยอดเยี่ยม! (DPS {total_dps:,} • แนวหน้า EHP {frontline_ehp:,} • CC {total_cc:.1f} วิ) รักษาเศรษฐกิจและเช็กตำแหน่งหลบตัวล้วง"
        )

    return {
        "combat_power": combat_power,
        "dps_score": dps_score,
        "ehp_score": ehp_score,
        "utility_score": utility_score,
        "total_dps": total_dps,
        "frontline_ehp": frontline_ehp,
        "total_hp": total_hp,
        "total_cc_sec": round(total_cc, 1),
        "ad_pct": ad_pct,
        "ap_pct": ap_pct,
        "utilities": {
            "cc": has_cc,
            "antiheal": has_antiheal,
            "mr_shred": has_mr_shred,
            "armor_sunder": has_armor_sunder,
            "heal": has_heal,
        },
        "best_upgrade_th": best_upgrade_th,
        "best_upgrade_item_id": best_upgrade_item_id,
        "best_upgrade_champ_id": best_upgrade_champ_id,
        "best_advice_th": diagnosis[0],
        "diagnosis": diagnosis[:4],
        "units": unit_reports,
    }

# Ideal item pools per champion combat archetype for dynamic synthesis
ARCHETYPE_IDEAL_ITEMS: dict[str, list[str]] = {
    "AD_RANGED": ["guinsoos", "infinity_edge", "last_whisper", "giant_slayer", "deathblade", "red_buff", "runaans"],
    "AD_MELEE": ["bloodthirster", "titans", "edge_of_night", "infinity_edge", "steraks", "hoj", "quicksilver"],
    "AP_CASTER": ["blue_buff", "shojin", "rabadons", "jeweled_gauntlet", "nashors", "archangels", "morello", "gunblade"],
    "AP_MELEE": ["jeweled_gauntlet", "hoj", "bloodthirster", "crownguard", "rabadons", "ionic_spark_item", "titans"],
    "HYBRID_AS": ["guinsoos", "nashors", "gunblade", "giant_slayer", "red_buff", "statikk", "rabadons"],
    "TANK": ["warmogs", "gargoyle", "crownguard", "sunfire", "redemption", "ionic_spark_item", "evenshroud", "dragons_claw", "bramble", "steadfast", "protectors_vow"],
}

EMBLEM_TRAIT_MAP: dict[str, str] = {
    "pentakill_emblem": "Pentakill",
    "heartsteel_emblem": "Heartsteel",
    "kda_emblem": "K/DA",
    "ionic_emblem": "Ionic Spark",
    "illbeats_emblem": "Illbeats",
    "beachpop_emblem": "Beach Pop",
    "truedamage_emblem": "True Damage",
    "swiftstriker_emblem": "Swiftstriker",
}

COMPONENT_ARCHETYPE_HINTS: dict[str, list[str]] = {
    "bf_sword": ["AD_RANGED", "AD_MELEE"],
    "recurve_bow": ["AD_RANGED", "HYBRID_AS"],
    "rod": ["AP_CASTER", "AP_MELEE", "HYBRID_AS"],
    "tear": ["AP_CASTER", "TANK"],
    "chain_vest": ["TANK", "AD_MELEE"],
    "negatron": ["TANK", "AD_MELEE"],
    "belt": ["TANK", "AP_CASTER"],
    "gloves": ["AD_RANGED", "AD_MELEE", "AP_CASTER", "AP_MELEE"],
    "spatula": ["AD_RANGED", "AP_CASTER", "AD_MELEE"],
}


def normalize_text(s: str) -> str:
    return re.sub(r"[^a-z0-9ก-๙]+", " ", s.lower()).strip()


def get_craftable_items(
    data: dict[str, Any], components: list[str]
) -> list[dict[str, Any]]:
    inv = Counter(components)
    craftable: list[dict[str, Any]] = []
    for item in data.get("completed_items", []):
        recipe = item.get("recipe", [])
        if len(recipe) != 2:
            continue
        c1, c2 = recipe
        if c1 == c2:
            can_craft = inv[c1] >= 2
        else:
            can_craft = inv[c1] >= 1 and inv[c2] >= 1
        if can_craft:
            craftable.append(item)
    return craftable


def _item_map(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {item["id"]: item for item in data.get("completed_items", [])}


def _champ_profile(ch: dict[str, Any]) -> dict[str, Any]:
    off_role = (ch.get("official_role") or "").lower()
    role = (ch.get("role") or "").lower()
    traits = set(ch.get("traits", []))
    rng = int((ch.get("stats") or {}).get("range", 1 if "tank" in role else 4))

    is_tank_role = ("tank" in off_role) or ("tank" in role)
    if is_tank_role:
        is_frontline = True
    elif rng >= 3:
        is_frontline = False
    else:
        is_frontline = any(k in role for k in ("bruiser", "boss")) or bool(
            traits & {"Frontman", "Bodyguard", "Juggernaut"}
        )

    is_melee = (
        rng <= 2
        and not is_tank_role
        and (
            any(k in off_role for k in ("fighter", "assassin", "time"))
            or any(k in role for k in ("melee", "assassin", "fighter", "bruiser", "boss"))
        )
    )
    is_carry = (
        not is_tank_role
        and "support" not in role
        and (
            any(k in off_role for k in ("marksman", "caster", "fighter", "assassin", "specialist"))
            or any(k in role for k in ("carry", "assassin", "boss"))
            or (ch.get("cost", 1) >= 4 and not is_frontline)
        )
    )

    if is_tank_role or (is_frontline and not is_carry):
        arch = "TANK"
    elif "magicmarksman" in off_role or "ap/as" in role or "hybrid" in role:
        arch = "HYBRID_AS"
    elif any(k in off_role for k in ("magicfighter", "magicassassin")) or ("ap" in role and is_melee):
        arch = "AP_MELEE"
    elif any(k in off_role for k in ("attackfighter", "attackassassin", "attackspecialist_time")) or (
        is_melee and "ap" not in role
    ):
        arch = "AD_MELEE"
    elif any(k in off_role for k in ("magiccaster", "magicspecialist")) or "ap" in role:
        arch = "AP_CASTER"
    elif any(k in off_role for k in ("attackmarksman", "attackcaster", "hybridspecialist", "attackspecialist")) or "ad" in role:
        arch = "AD_RANGED"
    elif bool(traits & {"Arcanist", "Prodigy"}):
        arch = "AP_CASTER"
    else:
        arch = "AD_RANGED"

    return {
        "is_frontline": is_frontline,
        "is_melee": is_melee,
        "is_carry": is_carry,
        "archetype": arch,
    }


def _score_item_fit_for_champ(
    ch: dict[str, Any],
    archetype: str,
    completed_items: list[str],
    craftable_ids: set[str],
    components: list[str],
    pro_bis_map: dict[str, list[str]],
) -> tuple[float, list[str], list[str]]:
    """Score item fit using champion-specific Patch 19.2 Pro BiS first, falling back to archetype."""
    pro_list = pro_bis_map.get(ch["id"], [])
    arch_list = ARCHETYPE_IDEAL_ITEMS.get(archetype, ARCHETYPE_IDEAL_ITEMS["AD_RANGED"])
    ideal = list(dict.fromkeys(pro_list + arch_list))
    ideal_rank = {iid: len(ideal) - idx for idx, iid in enumerate(ideal)}

    ready_hits: list[str] = []
    craft_hits: list[str] = []
    pts = 0.0

    for iid in completed_items:
        if iid in ideal_rank:
            ready_hits.append(iid)
            pro_bonus = 6.0 if iid in pro_list[:3] else 0.0
            pts += 26.0 + pro_bonus + ideal_rank[iid] * 1.3

    for iid in ideal:
        if iid in craftable_ids and iid not in ready_hits:
            craft_hits.append(iid)
            pro_bonus = 5.0 if iid in pro_list[:3] else 0.0
            pts += 18.0 + pro_bonus + ideal_rank[iid] * 1.1
            if len(craft_hits) >= 3:
                break

    for comp_id in components:
        if archetype in COMPONENT_ARCHETYPE_HINTS.get(comp_id, []):
            pts += 5.5

    return min(100.0, pts), ready_hits[:3], craft_hits[:3]


def evaluate_unlock_status(
    ch: dict[str, Any],
    owned_set: set[str],
    champs_by_id: dict[str, dict[str, Any]],
    components: list[str],
    completed_items: list[str],
    level: int,
    gold: int,
    stage: str = "1-1",
) -> dict[str, Any] | None:
    """Evaluate live Unlock Quest progress & feasibility for an unlockable Set 19 champion."""
    rule = ch.get("unlock_rule")
    if not rule:
        return None

    cid = ch["id"]
    min_lv = int(rule.get("min_level", 1))
    rtype = rule.get("type", "")
    lv_ok = level >= min_lv
    total_item_equiv = len(completed_items) + (len(components) // 2)

    if cid in owned_set:
        return {
            "champion_id": cid,
            "name_en": ch["name_en"],
            "cost": ch.get("cost", 4),
            "image": ch.get("image", ""),
            "status": "UNLOCKED",
            "status_th": "✅ ปลดล็อกแล้ว",
            "progress_pct": 100,
            "progress_th": "มีตัวละครนี้แล้ว (ปลดล็อกเข้าพูลร้านค้าเรียบร้อย)",
            "condition_th": rule.get("condition_th", ""),
            "feasibility_delta": 8.0,
        }

    # Count player's owned units matching rule traits
    r_traits = set(rule.get("traits", []))
    matched_units = [
        champs_by_id[u]
        for u in owned_set
        if u in champs_by_id and (set(champs_by_id[u].get("traits", [])) & r_traits)
    ]
    unique_cnt = len(matched_units)
    # Estimate stars (~1.5 stars per owned unit on average mid-game, 1 star early)
    est_stars = round(unique_cnt * (1.5 if level >= 5 else 1.0))

    progress_pct = 0
    progress_th = ""
    status = "LOCKED_HARD"
    delta = -6.0

    if rtype == "trait_unique_count":
        target = int(rule.get("target", 4))
        progress_pct = min(100, round((unique_cnt / max(1, target)) * 100))
        lv_note = f"Lv.{level}/{min_lv}" if not lv_ok else f"Lv.{min_lv}+ ✓"
        if unique_cnt >= target and lv_ok:
            status, delta = "UNLOCKED", 10.0
            progress_th = f"ครบเงื่อนไขแล้ว! ({'/'.join(rule['traits'])} {unique_cnt}/{target} ตัว • {lv_note}) จะโผล่ร้านถัดไปทันที"
        elif unique_cnt >= max(1, target - 2):
            status, delta = "NEAR", 5.0
            progress_th = f"กำลังคืบหน้า: มี {'/'.join(rule['traits'])} {unique_cnt}/{target} ตัว ({lv_note}) — หาเพิ่มอีก {max(0, target - unique_cnt)} ตัว"
        else:
            status, delta = "LOCKED_HARD", -8.0 if min_lv >= 7 else -3.0
            progress_th = f"ยังไม่เริ่มเควสต์: มี {'/'.join(rule['traits'])} {unique_cnt}/{target} ตัว ({lv_note})"

    elif rtype == "trait_stars":
        target = int(rule.get("target", 5))
        progress_pct = min(100, round((est_stars / max(1, target)) * 100))
        lv_note = f"Lv.{level}/{min_lv}" if not lv_ok else f"Lv.{min_lv}+ ✓"
        if est_stars >= target and lv_ok:
            status, delta = "UNLOCKED", 10.0
            progress_th = f"พร้อมปลดล็อก! ({'/'.join(rule['traits'])} ~{est_stars}/{target} ดาว • {lv_note})"
        elif unique_cnt >= 2:
            status, delta = "NEAR", 5.0
            progress_th = f"กำลังคืบหน้า: มี {'/'.join(rule['traits'])} {unique_cnt} ตัว (~{est_stars}/{target} ดาว • {lv_note}) — อัป 2 ดาวตัวถูกเพื่อปลดล็อก"
        else:
            status, delta = "LOCKED_HARD", -8.0
            progress_th = f"ต้องเก็บตัว {'/'.join(rule['traits'])} ทำรวม {target} ดาว (ตอนนี้มี {unique_cnt} ตัว • {lv_note})"

    elif rtype == "item_on_traits":
        min_items = int(rule.get("min_items", 3))
        item_ok = total_item_equiv >= min_items
        has_holder = unique_cnt >= 1
        progress_pct = min(100, round(((min(total_item_equiv, min_items) + (1 if has_holder else 0)) / (min_items + 1)) * 100))
        lv_note = f"Lv.{level}/{min_lv}" if not lv_ok else f"Lv.{min_lv}+ ✓"
        if item_ok and has_holder and lv_ok:
            status, delta = "UNLOCKED", 10.0
            progress_th = f"พร้อมปลดล็อกทันที! สวมไอเทม {min_items} ชิ้นให้ {matched_units[0]['name_en']} ({lv_note})"
        elif item_ok or has_holder:
            status, delta = "NEAR", 4.0
            progress_th = f"ของพร้อม {min(total_item_equiv, min_items)}/{min_items} ชิ้น • ตัว {'/'.join(rule['traits'])} {'มีแล้ว' if has_holder else 'ยังไม่มี'} ({lv_note})"
        else:
            status, delta = "LOCKED_HARD", -6.0
            progress_th = f"ต้องมีไอเทม {min_items} ชิ้นใส่ตัว {'/'.join(rule['traits'])} ({lv_note})"

    elif rtype in ("champ_with_item", "champ_required"):
        req_ids = rule.get("req_champs", [])
        have_req = [champs_by_id[r]["name_en"] for r in req_ids if r in owned_set and r in champs_by_id]
        req_names = [champs_by_id[r]["name_en"] for r in req_ids if r in champs_by_id]
        min_items = int(rule.get("min_items", 0))
        if have_req and total_item_equiv >= min_items and lv_ok:
            status, progress_pct, delta = "NEAR", 80, 7.0
            progress_th = f"มีตัวตั้งต้น {'/'.join(have_req)} แล้ว! ทำเงื่อนไขตามเควสต์เพื่อปลดล็อก {ch['name_en']}"
        elif have_req:
            status, progress_pct, delta = "NEAR", 55, 3.0
            progress_th = f"มี {'/'.join(have_req)} แล้ว (รอ Lv.{min_lv}+ / ไอเทม)"
        else:
            status, progress_pct, delta = "LOCKED_HARD", 10, -9.0
            progress_th = f"ยังไม่มีตัวตั้งต้น ({' หรือ '.join(req_names)}) — ต้องซื้อก่อนถึงจะปลดล็อกได้"

    elif rtype == "gold_threshold":
        target = int(rule.get("target", 85))
        progress_pct = min(100, round((gold / max(1, target)) * 100))
        if gold >= target and lv_ok:
            status, delta = "UNLOCKED", 9.0
            progress_th = f"ทองครบ {gold}/{target}G (Lv.{level}) — ปลดล็อก {ch['name_en']} จบรอบนี้ทันที!"
        elif gold >= 50:
            status, delta = "NEAR", 2.0
            progress_th = f"ทองปัจจุบัน {gold}/{target}G (รอเก็บเพิ่มอีก {target - gold}G ที่ Lv.{min_lv}+)"
        else:
            status, delta = "LOCKED_HARD", -8.0
            progress_th = f"ทองยังไม่พอ ({gold}/{target}G) — ต้องประหยัดทองถึง {target}G ที่ Lv.{min_lv}+"

    elif rtype == "component_on_role":
        req_comp = rule.get("req_component", "chain_vest")
        has_c = req_comp in components
        progress_pct = 75 if (has_c and lv_ok) else (45 if has_c else 15)
        status = "NEAR" if has_c else "LOCKED_HARD"
        delta = 4.0 if has_c else -5.0
        progress_th = f"{'มีเกราะโซ่ในมือแล้ว!' if has_c else 'ยังไม่มีเกราะโซ่ (Chain Vest)'} • รอ Lv.{min_lv}+ แล้วใส่ให้ตัวตีไกล/จอมเวท"

    elif rtype == "trait_active":
        target = int(rule.get("target", 2))
        progress_pct = min(100, round((unique_cnt / max(1, target)) * 100))
        if unique_cnt >= target:
            status, delta = "NEAR", 6.0
            progress_th = f"เปิด {'/'.join(rule['traits'])} อยู่แล้ว ({unique_cnt}/{target}) — เล่นต่อเพื่อสะสมเควสต์ปลดล็อก"
        else:
            status, delta = "LOCKED_HARD", -6.0
            progress_th = f"ต้องเปิด {'/'.join(rule['traits'])} ({unique_cnt}/{target} ตัว) เพื่อเริ่มสะสมเควสต์"

    else:
        # Level-gated capstones (Vladimir Lv.8, Rakan Lv.8, Smeech Lv.9, Sona Lv.10, Seraphine early reroll)
        if lv_ok:
            status, progress_pct, delta = "NEAR", 65, 3.0
            progress_th = f"ถึง Lv.{min_lv}+ แล้ว — ทำตามเงื่อนไขเพื่อปลดล็อก {ch['name_en']}"
        else:
            gap = min_lv - level
            progress_pct = max(5, round((level / max(1, min_lv)) * 75))
            status = "LOCKED_HARD" if gap >= 3 else "NEAR"
            delta = -14.0 if gap >= 3 else -6.0
            progress_th = f"ต้องขึ้น Lv.{min_lv} (ตอนนี้ Lv.{level} • ขาดอีก {gap} เลเวล) ถึงจะปลดล็อกได้"

    status_label = {
        "UNLOCKED": "✅ พร้อมปลดล็อก",
        "NEAR": "⏳ กำลังทำเควสต์",
        "LOCKED_HARD": "🔒 ยังล็อกอยู่",
    }.get(status, "🔒 ยังล็อกอยู่")

    return {
        "champion_id": cid,
        "name_en": ch["name_en"],
        "cost": ch.get("cost", 4),
        "image": ch.get("image", ""),
        "min_level": min_lv,
        "status": status,
        "status_th": status_label,
        "progress_pct": progress_pct,
        "progress_th": progress_th,
        "condition_th": rule.get("condition_th", ""),
        "feasibility_delta": delta,
    }


def _extract_unlock_checklist(
    unit_ids: list[str],
    champs_by_id: dict[str, dict[str, Any]],
    owned_set: set[str] | None = None,
    components: list[str] | None = None,
    completed_items: list[str] | None = None,
    level: int = 1,
    gold: int = 0,
    stage: str = "1-1",
) -> list[dict[str, Any]]:
    checklist: list[dict[str, Any]] = []
    owned_set = owned_set or set()
    components = components or []
    completed_items = completed_items or []
    for uid in unit_ids:
        ch = champs_by_id.get(uid)
        if not ch:
            continue
        ev = evaluate_unlock_status(
            ch, owned_set, champs_by_id, components, completed_items, level, gold, stage
        )
        if ev:
            checklist.append(ev)
    # Sort: Main carries / higher cost unlocks first
    checklist.sort(key=lambda x: (x["status"] == "LOCKED_HARD", x["cost"]), reverse=True)
    return checklist


def _get_trait_status(
    team: list[dict[str, Any]],
    traits_meta: dict[str, Any],
    bonus_traits: Counter,
) -> list[dict[str, Any]]:
    counts: Counter = Counter(bonus_traits)
    for ch in team:
        for t in ch.get("traits", []):
            counts[t] += 1

    active: list[dict[str, Any]] = []
    for t_name, cnt in counts.items():
        meta = traits_meta.get(t_name, {"breakpoints": [2, 4], "type": "class", "desc_th": ""})
        bps = meta.get("breakpoints", [2, 4])
        reached = [b for b in bps if cnt >= b]
        if reached:
            tier_level = len(reached)
            next_bp = next((b for b in bps if b > cnt), None)
            active.append(
                {
                    "name": t_name,
                    "count": cnt,
                    "active_bp": reached[-1],
                    "next_bp": next_bp,
                    "tier_level": tier_level,
                    "type": meta.get("type", "class"),
                    "desc_th": meta.get("desc_th", ""),
                    "image": meta.get("image", ""),
                }
            )
    active.sort(
        key=lambda x: (
            x["type"] != "unique",
            x["tier_level"],
            x["active_bp"],
            x["type"] == "origin",
        ),
        reverse=True,
    )
    return active


def _auto_position_board(
    team: list[dict[str, Any]],
    main_carry_id: str,
    main_tank_id: str,
    playstyle: str,
) -> list[dict[str, Any]]:
    """Place dynamically computed team onto a 4x7 Hex Board cleanly without overlaps."""
    front_slots = [(0, 3), (0, 2), (0, 4), (0, 1), (0, 5), (0, 0), (0, 6), (1, 3)]
    melee_carry_slots = [(0, 2), (0, 4), (1, 2), (1, 4), (0, 1), (0, 5)]
    back_slots = [(3, 0), (3, 6), (3, 1), (3, 5), (3, 3), (3, 2), (3, 4), (2, 1), (2, 5)]

    used: set[tuple[int, int]] = set()
    placed: list[dict[str, Any]] = []

    def take_slot(candidates: list[tuple[int, int]]) -> tuple[int, int]:
        for pos in candidates:
            if pos not in used:
                used.add(pos)
                return pos
        for r in range(4):
            for c in range(7):
                if (r, c) not in used:
                    used.add((r, c))
                    return (r, c)
        return (0, 0)

    # Sort placement order: Main Tank first, Main Carry second, then frontline, then backline
    ordered = sorted(
        team,
        key=lambda ch: (
            0 if ch["id"] == main_tank_id else (1 if ch["id"] == main_carry_id else 2),
            -ch.get("cost", 1),
        ),
    )

    for ch in ordered:
        prof = _champ_profile(ch)
        cid = ch["id"]
        is_reroll_star = (
            cid == main_carry_id and playstyle in ("reroll_5", "reroll_6", "reroll_7")
        )
        star = 3 if is_reroll_star else 2

        if cid == main_tank_id:
            r, c = take_slot(front_slots)
            role = "tank"
        elif cid == main_carry_id:
            if prof["is_melee"] or prof["is_frontline"]:
                r, c = take_slot(melee_carry_slots + front_slots)
            else:
                r, c = take_slot(back_slots)
            role = "carry"
        elif prof["is_frontline"]:
            r, c = take_slot(front_slots + melee_carry_slots)
            role = "tank"
        elif prof["is_melee"]:
            r, c = take_slot(melee_carry_slots + front_slots)
            role = "carry" if ch.get("cost", 1) >= 4 else "support"
        else:
            r, c = take_slot(back_slots)
            role = "carry" if ch.get("cost", 1) >= 4 else "support"

        placed.append(
            {
                "row": r,
                "col": c,
                "champion_id": cid,
                "role": role,
                "star": star,
            }
        )
    return placed


def _build_dynamic_leveling_plan(
    playstyle: str, carry_name: str, tank_name: str
) -> list[dict[str, Any]]:
    if playstyle == "reroll_5":
        return [
            {"stage": "1-1 ถึง 1-4", "level": 3, "action": f"วงล้อแรกเล็งของให้ {carry_name} รอบครีปเก็บคู่ 1 บาท ห้ามซื้อ XP และขายตัวไม่ใช้เพื่อทำดอกเบี้ย 10G"},
            {"stage": "2-1 ถึง 2-6", "level": 4, "action": f"ห้ามกดซื้อ XP เก็บตัว {carry_name} และทำเงินให้ถึง 50G เร็วที่สุด"},
            {"stage": "3-1 / 3-2", "level": 5, "action": f"Slow Roll เหนือ 50G ที่เลเวล 5 หา {carry_name} 3 ดาว + แนวหน้า 2-3 ดาว"},
            {"stage": "4-1+", "level": 7, "action": "ปิด 3 ดาวแล้วค่อยดันเลเวล 7-8 เติมซินเนอร์จี้ให้ครบตามแผน"},
        ]
    if playstyle == "reroll_6":
        return [
            {"stage": "1-1 ถึง 1-4", "level": 3, "action": f"วงล้อแรกหยิบชิ้นส่วนหลักให้ {carry_name} รอบครีปเก็บคู่ 1-2 บาทที่เข้าซินเนอร์จี้เพื่อเตรียมเปิด 2-1"},
            {"stage": "2-1", "level": 4, "action": f"เก็บคู่ {carry_name} และตัวซินเนอร์จี้ใกล้เคียง ผสมของหลักเพื่อรักษาเลือด"},
            {"stage": "3-2", "level": 6, "action": f"ขึ้นเลเวล 6 โรลพอให้ได้ {carry_name} 2 ดาว แล้วเก็บเงินกลับไป 50G"},
            {"stage": "3-5 ถึง 4-2", "level": 6, "action": f"Slow Roll เหนือ 50G หา {carry_name} 3 ดาว (ถ้าเลือดต่ำกว่า 40 โรลปิดทันที)"},
            {"stage": "4-5+", "level": 8, "action": f"ได้ {carry_name} 3 ดาวแล้วดันเลเวล 7-8 เติม {tank_name} และตัว 4-5 บาทปิดบอร์ด"},
        ]
    if playstyle == "reroll_7":
        return [
            {"stage": "1-1 ถึง 1-4", "level": 3, "action": "วงล้อแรกหยิบของยืดหยุ่น (ธนู/ดาบ/เกราะ) รอบครีปเก็บคู่ 1 บาททำ 2 ดาวประคองต้นเกม"},
            {"stage": "2-1 ถึง 3-2", "level": 6, "action": "เน้นประคองเลือดและเก็บดอกเบี้ย 50G ใช้ตัวถูกถือของแทนชั่วคราว"},
            {"stage": "3-5 / 4-1", "level": 7, "action": f"ขึ้นเลเวล 7 แล้ว Slow Roll เหนือ 50G หา {carry_name} 3 ดาว + {tank_name} 2 ดาว"},
            {"stage": "5-1+", "level": 8, "action": "ดันเลเวล 8-9 เติมซินเนอร์จี้ตัว 5 บาทเพื่อปิดจ็อบท็อป 1-2"},
        ]
    if playstyle == "fast_9":
        return [
            {"stage": "1-1 ถึง 1-4", "level": 3, "action": f"วงล้อแรกเล็งของให้ {carry_name} รอบครีปเก็บคู่ 1 บาททำบอร์ดต้นเกมให้แข็งหรือทำดอกเบี้ย 10G ไวที่สุด"},
            {"stage": "2-1 ถึง 3-5", "level": 6, "action": f"ห้ามโรลเปลือง! ให้ตัว 1-2 บาทถือของ {carry_name} ไปก่อน เน้นทำเงิน 50G และรักษาเลือด"},
            {"stage": "4-2", "level": 8, "action": f"ขึ้นเลเวล 8 โรลแค่พอได้ {tank_name} 2 ดาวประคองเลือด แล้วเก็บเงินต่อ"},
            {"stage": "5-1 / 5-2", "level": 9, "action": f"ขึ้นเลเวล 9 Roll หา {carry_name} 2 ดาวและตัว 5-7 บาทปิดบอร์ดเต็มเพดาน"},
        ]
    return [
        {"stage": "1-1 ถึง 1-4", "level": 3, "action": f"วงล้อแรกเล็งของให้ {carry_name} รอบครีปเก็บคู่ 1 บาททำ 2 ดาวและเตรียมตัวปลดล็อกไว้บนม้านั่ง"},
        {"stage": "2-1", "level": 4, "action": f"ขึ้นเลเวล 4 ผสมของที่ Slam ได้ใส่ตัวถือของแทน {carry_name} เพื่อรักษาเลือด"},
        {"stage": "3-2", "level": 6, "action": "ขึ้นเลเวล 6 ปรับบอร์ดให้แข็งพอสู้ได้ (อย่าโรลต่ำกว่า 30G) เตรียมขึ้น 8"},
        {"stage": "4-1 / 4-2", "level": 8, "action": f"ขึ้นเลเวล 8 แล้ว Roll หา {carry_name} 2 ดาว + {tank_name} 2 ดาวทันที"},
        {"stage": "5-1+", "level": 9, "action": "บอร์ด 8 นิ่งแล้วค่อยเก็บเงินขึ้นเลเวล 9 เติมตัว 5 บาทหรือ 7 บาทปลดล็อก"},
    ]


def synthesize_situational_comps(
    data: dict[str, Any],
    components: list[str],
    completed_items: list[str],
    champions: list[str],
    augments: list[str],
    stage: str = "3-2",
    level: int = 6,
    gold: int = 30,
    player_hp: int = 75,
    max_results: int = 4,
) -> list[dict[str, Any]]:
    """
    Dynamically synthesize custom comps tailored to the player's EXACT current
    items, champions, augments, stage, level, and gold (NOT just preset matching).
    """
    all_champs = data.get("champions", [])
    champs_by_id = {c["id"]: c for c in all_champs}
    items_by_id = _item_map(data)
    traits_meta = data.get("traits", {})
    augments_by_id = {a["id"]: a for a in data.get("augments", [])}
    pro_bis_map = data.get("pro_champion_bis", {})
    pro_duo_cores = data.get("pro_duo_cores", [])

    comp_inv = Counter(components)
    craftable_list = get_craftable_items(data, components)
    craftable_ids = {i["id"] for i in craftable_list}
    owned_set = set(champions)
    aug_objs = [augments_by_id[a] for a in augments if a in augments_by_id]

    # Detect bonus traits from owned emblems or craftable emblems (if spatula present)
    emblem_traits: Counter = Counter()
    for iid in completed_items:
        if iid in EMBLEM_TRAIT_MAP:
            emblem_traits[EMBLEM_TRAIT_MAP[iid]] += 1

    # Detect augment signals
    aug_tags: set[str] = set()
    for a in aug_objs:
        aug_tags.update(a.get("synergy_tags", []))
    prefer_reroll = bool(aug_tags & {"reroll", "reroll_5", "reroll_6", "reroll_7"})
    prefer_fast9 = bool(aug_tags & {"fast_9"})

    # Determine realistic target board size based on current level & playstyle
    target_size = 9 if (level >= 9 or prefer_fast9) else 8

    # Count player's owned traits
    owned_trait_counts: Counter = Counter(emblem_traits)
    for cid in owned_set:
        ch = champs_by_id.get(cid)
        if ch:
            for t in ch.get("traits", []):
                owned_trait_counts[t] += 1

    # Score every potential carry champion in the entire Set 19 roster for THIS spot
    carry_candidates: list[tuple[float, dict[str, Any], dict[str, Any]]] = []
    for ch in all_champs:
        if ch["id"] == "baron_nashor" and ch["id"] not in owned_set:
            continue
        prof = _champ_profile(ch)
        if not prof["is_carry"] and ch.get("cost", 1) < 3:
            continue
        if prof["archetype"] == "TANK":
            continue

        item_fit, ready_hits, craft_hits = _score_item_fit_for_champ(
            ch, prof["archetype"], completed_items, craftable_ids, components, pro_bis_map
        )

        score = item_fit * 0.55
        cost = ch.get("cost", 1)

        # Boost proven Patch 19.2 Pro Meta Carries slightly (MetaTFT / TFTAcademy / Mobalytics / Golden Recipe)
        if ch["id"] in pro_bis_map:
            score += 4.5

        # Factor in Set 19 Unlock Quest feasibility!
        unlock_ev = evaluate_unlock_status(
            ch, owned_set, champs_by_id, components, completed_items, level, gold, stage
        )
        if unlock_ev:
            score += unlock_ev["feasibility_delta"]
            if player_hp <= 35 and unlock_ev["status"] == "LOCKED_HARD":
                score -= 12.0

        # Ownership & trait overlap with player's current board
        if ch["id"] in owned_set:
            score += 24.0
        trait_overlap = sum(owned_trait_counts[t] for t in ch.get("traits", []))
        score += min(trait_overlap * 9.5, 32.0)

        # Stage/Level & Augment cost sweet-spot
        if prefer_reroll:
            if cost in (2, 3):
                score += 14.0
            elif cost == 1:
                score += 6.0
        elif prefer_fast9 or level >= 8:
            if cost in (4, 5):
                score += 14.0
            elif cost == 7 and ch["id"] in owned_set:
                score += 16.0
        else:
            if cost == 4:
                score += 11.0
            elif cost == 2 and ch["id"] in owned_set:
                score += 10.0
            elif cost == 3:
                score += 7.0
            elif cost == 5:
                score += 6.0

        # Augment direct trait/damage synergy
        ch_traits = set(ch.get("traits", []))
        if ch_traits & aug_tags:
            score += 16.0
        if prof["archetype"].startswith("AP") and "AP" in aug_tags:
            score += 8.0
        if prof["archetype"].startswith("AD") and "AD" in aug_tags:
            score += 8.0

        carry_candidates.append(
            (
                score,
                ch,
                {
                    "prof": prof,
                    "item_fit": item_fit,
                    "ready_hits": ready_hits,
                    "craft_hits": craft_hits,
                },
            )
        )

    carry_candidates.sort(key=lambda x: x[0], reverse=True)

    # Pick diverse anchor carries (distinct primary origin & distinct carry) so user gets real tactical options
    chosen_seeds: list[tuple[float, dict[str, Any], dict[str, Any], str]] = []
    used_carries: set[str] = set()
    used_origins: set[str] = set()

    for sc, ch, info in carry_candidates:
        if ch["id"] in used_carries:
            continue
        origin = next(
            (t for t in ch.get("traits", []) if traits_meta.get(t, {}).get("type") == "origin"),
            ch.get("traits", ["Flex"])[0],
        )
        # Keep diversity: max 1 seed per main origin unless we don't have enough
        if origin in used_origins and len(chosen_seeds) < max_results:
            continue
        used_carries.add(ch["id"])
        used_origins.add(origin)

        # Label strategy mode
        if ch["id"] in owned_set and sum(owned_trait_counts[t] for t in ch.get("traits", [])) >= 2:
            mode_label = "ต่อยอดจากบอร์ดที่มี"
        elif info["ready_hits"] or info["craft_hits"]:
            mode_label = "จัดตามไอเทมในมือ"
        elif len(chosen_seeds) == 0:
            mode_label = "คอมพ์คำนวณสดแนะนำอันดับ 1"
        else:
            mode_label = "ทางเลือก Pivot สำรอง"

        chosen_seeds.append((sc, ch, info, mode_label))
        if len(chosen_seeds) >= max_results:
            break

    # Build a full balanced squad dynamically for each seed!
    synthesized: list[dict[str, Any]] = []
    for seed_idx, (seed_score, main_carry, info, mode_label) in enumerate(chosen_seeds):
        carry_traits = set(main_carry.get("traits", []))
        primary_origin = next(
            (t for t in main_carry.get("traits", []) if traits_meta.get(t, {}).get("type") == "origin"),
            main_carry.get("traits", ["Flex"])[0],
        )

        # Determine playstyle dynamically from carry cost & augments
        c_cost = main_carry.get("cost", 4)
        if c_cost == 1:
            playstyle, playstyle_th = "reroll_5", "Slow Roll เลเวล 5"
        elif c_cost == 2:
            playstyle, playstyle_th = "reroll_6", "Slow Roll เลเวล 6"
        elif c_cost == 3 and (prefer_reroll or level <= 7):
            playstyle, playstyle_th = "reroll_7", "Slow Roll เลเวล 7"
        elif c_cost >= 5 or prefer_fast9:
            playstyle, playstyle_th = "fast_9", "Fast 9 (High Cap)"
        else:
            playstyle, playstyle_th = "fast_8", "Fast 8 (Flex)"

        # Seed team: main carry + unlock enabler unit (if carry requires one!) + compatible owned champions
        team: list[dict[str, Any]] = [main_carry]
        team_ids: set[str] = {main_carry["id"]}

        # Auto-include required Unlock Quest enabler (e.g. Annie for Tibbers, Xayah for Wukong, Ziggs for Kobuko, Alune/Yone for Aphelios)
        carry_rule = main_carry.get("unlock_rule")
        if carry_rule and carry_rule.get("req_champs"):
            for req_cid in carry_rule["req_champs"]:
                if req_cid in champs_by_id and req_cid not in team_ids:
                    team.append(champs_by_id[req_cid])
                    team_ids.add(req_cid)
                    break

        # Keep owned units that share a trait with main carry OR are owned frontline tanks
        compatible_owned: list[tuple[int, dict[str, Any]]] = []
        for cid in owned_set:
            if cid in team_ids or cid == "baron_nashor":
                continue
            och = champs_by_id.get(cid)
            if not och:
                continue
            shared = len(set(och.get("traits", [])) & carry_traits)
            prof = _champ_profile(och)
            if shared > 0 or (prof["is_frontline"] and seed_idx == 0):
                compatible_owned.append((shared * 10 + och.get("cost", 1), och))
        compatible_owned.sort(key=lambda x: x[0], reverse=True)
        for _, och in compatible_owned[:4]:
            if len(team) < target_size:
                team.append(och)
                team_ids.add(och["id"])

        # Greedy Synergy Optimizer: fill remaining slots up to target_size
        while len(team) < target_size:
            curr_counts: Counter = Counter(emblem_traits)
            front_cnt = 0
            for member in team:
                for t in member.get("traits", []):
                    curr_counts[t] += 1
                if _champ_profile(member)["is_frontline"]:
                    front_cnt += 1

            best_cand = None
            best_val = -999.0

            for cand in all_champs:
                cid = cand["id"]
                if cid in team_ids:
                    continue
                if cid == "baron_nashor":
                    continue
                if cand.get("cost", 1) == 7 and level < 8 and cid not in owned_set and playstyle != "fast_9":
                    continue

                val = 0.0
                cand_prof = _champ_profile(cand)
                cand_cost = cand.get("cost", 1)

                # 1. Trait breakpoint activation & progression
                for t in cand.get("traits", []):
                    t_meta = traits_meta.get(t, {"breakpoints": [2, 4], "type": "class"})
                    bps = t_meta.get("breakpoints", [2, 4])
                    old_c = curr_counts[t]
                    new_c = old_c + 1
                    is_origin = t_meta.get("type") == "origin"

                    if new_c in bps:
                        val += 28.0 if is_origin else 23.0
                        if t == primary_origin:
                            val += 12.0
                    elif any(b > old_c for b in bps):
                        if old_c >= 1:
                            val += 9.5 if is_origin else 7.5
                        elif t in carry_traits:
                            val += 6.0

                # 2. Frontline / Backline balance
                desired_front = 4 if target_size >= 8 else 3
                if front_cnt < desired_front and cand_prof["is_frontline"]:
                    val += 19.0
                    if "main tank" in (cand.get("role") or "").lower():
                        val += 7.0
                elif front_cnt >= target_size - 2 and cand_prof["is_frontline"]:
                    val -= 14.0

                # 3. Ownership bonus (keep player's current board!)
                if cid in owned_set:
                    val += 20.0

                # 4. Cost realism for current stage/level/playstyle
                if playstyle in ("reroll_5", "reroll_6"):
                    if cand_cost in (1, 2, 3):
                        val += 5.0
                    elif cand_cost == 4:
                        val += 4.0
                else:
                    if cand_cost in (4, 5):
                        val += 7.5
                    elif cand_cost == 3:
                        val += 4.5
                    elif cand_cost == 1 and cid not in owned_set:
                        val -= 3.0

                # 5. Augment trait match
                if set(cand.get("traits", [])) & aug_tags:
                    val += 8.0

                # 6. Proven Patch 19.2 Pro Duo Core synergy (MetaTFT / TFTAcademy / Mobalytics / Golden Recipe)
                for core in pro_duo_cores:
                    core_units = core.get("units", [])
                    if cid in core_units and any(u in team_ids for u in core_units):
                        val += float(core.get("bonus", 12))
                        break

                # 7. Unlock Quest Feasibility for non-owned unlockable teammates!
                cand_unlock = evaluate_unlock_status(
                    cand, owned_set, champs_by_id, components, completed_items, level, gold, stage
                )
                if cand_unlock:
                    if cand_unlock["status"] == "UNLOCKED":
                        val += 6.0
                    elif cand_unlock["status"] == "LOCKED_HARD":
                        val -= 10.0 if cand_unlock.get("min_level", 1) >= 8 else 4.0

                # 8. Bonus if candidate helps progress Main Carry's Unlock Quest!
                if carry_rule and carry_rule.get("traits"):
                    if set(cand.get("traits", [])) & set(carry_rule["traits"]):
                        val += 8.0

                if val > best_val:
                    best_val = val
                    best_cand = cand

            if not best_cand:
                break
            team.append(best_cand)
            team_ids.add(best_cand["id"])

        # Pick Main Tank & Secondary Carry from constructed team
        front_members = [c for c in team if _champ_profile(c)["is_frontline"] and c["id"] != main_carry["id"]]
        front_members.sort(
            key=lambda c: (
                1 if "main tank" in (c.get("role") or "").lower() else 0,
                1 if c["id"] in owned_set else 0,
                c.get("cost", 1),
            ),
            reverse=True,
        )
        main_tank = front_members[0] if front_members else team[-1]

        other_carries = [
            c for c in team if c["id"] not in (main_carry["id"], main_tank["id"])
        ]
        other_carries.sort(
            key=lambda c: (
                1 if _champ_profile(c)["is_carry"] else 0,
                c.get("cost", 1),
            ),
            reverse=True,
        )
        sec_carry = other_carries[0] if other_carries else None

        # Allocate items dynamically using Champion's Computed/Pro 3-Item BiS + Player's ACTUAL inventory!
        def build_holder_items(ch_obj: dict[str, Any], used_done: Counter, used_comp: Counter) -> tuple[list[str], list[str], list[str]]:
            arch = _champ_profile(ch_obj)["archetype"]
            comp_bis = ch_obj.get("computed_bis", {}).get("bis", [])
            comp_subs = ch_obj.get("computed_bis", {}).get("substitutes", [])
            pro_list = pro_bis_map.get(ch_obj["id"], [])
            arch_list = ARCHETYPE_IDEAL_ITEMS.get(arch, ARCHETYPE_IDEAL_ITEMS["AD_RANGED"])
            ideal = list(dict.fromkeys(comp_bis + pro_list + comp_subs + arch_list))
            chosen_bis: list[str] = []
            craft_now: list[str] = []

            # 1) Assign already-owned completed items that fit
            for iid in ideal:
                if len(chosen_bis) >= 3:
                    break
                if used_done[iid] > 0:
                    used_done[iid] -= 1
                    chosen_bis.append(iid)

            # 2) Assign craftable items from player's current components
            for iid in ideal:
                if len(chosen_bis) >= 3:
                    break
                if iid in chosen_bis:
                    continue
                item_o = items_by_id.get(iid)
                if not item_o:
                    continue
                c1, c2 = item_o["recipe"]
                if (c1 == c2 and used_comp[c1] >= 2) or (c1 != c2 and used_comp[c1] >= 1 and used_comp[c2] >= 1):
                    used_comp[c1] -= 1
                    used_comp[c2] -= 1
                    chosen_bis.append(iid)
                    craft_now.append(iid)

            # 3) Fill remaining up to 3 with ideal BiS
            for iid in ideal:
                if len(chosen_bis) >= 3:
                    break
                if iid not in chosen_bis:
                    chosen_bis.append(iid)

            subs = [iid for iid in ideal if iid not in chosen_bis][:4]
            return chosen_bis, subs, craft_now

        rem_done = Counter(completed_items)
        rem_comp = Counter(comp_inv)

        carry_bis, carry_subs, carry_craft = build_holder_items(main_carry, rem_done, rem_comp)
        tank_bis, tank_subs, tank_craft = build_holder_items(main_tank, rem_done, rem_comp)
        item_holders: list[dict[str, Any]] = [
            {
                "champion_id": main_carry["id"],
                "role_th": f"แครี่หลัก ({'ต้องทำ 3 ดาว' if playstyle.startswith('reroll') else '2 ดาว'})",
                "bis": carry_bis,
                "substitutes": carry_subs,
            },
            {
                "champion_id": main_tank["id"],
                "role_th": "แทงก์หลักแนวหน้า",
                "bis": tank_bis,
                "substitutes": tank_subs,
            },
        ]
        if sec_carry:
            sec_bis, sec_subs, _ = build_holder_items(sec_carry, rem_done, rem_comp)
            item_holders.append(
                {
                    "champion_id": sec_carry["id"],
                    "role_th": "แครี่รอง / ถือของเหลือ",
                    "bis": sec_bis,
                    "substitutes": sec_subs,
                }
            )

        craftable_bis_all = list(dict.fromkeys(carry_craft + tank_craft))

        # Active traits & breakpoints
        active_traits = _get_trait_status(team, traits_meta, emblem_traits)
        trait_labels = [f"{t['name']} {t['active_bp']}" for t in active_traits[:5]]

        # Carousel priority components (missing for main carry & main tank)
        needed_c: Counter = Counter()
        for iid in carry_bis + tank_bis[:2]:
            it = items_by_id.get(iid)
            if it:
                for c_id in it.get("recipe", []):
                    needed_c[c_id] += 1
        carousel_priority = [cid for cid, _ in (needed_c - comp_inv).most_common(3)]

        # Dynamic hex board & positioning tips
        board = _auto_position_board(team, main_carry["id"], main_tank["id"], playstyle)
        carry_prof = _champ_profile(main_carry)
        if carry_prof["is_melee"]:
            pos_tip = f"วาง {main_carry['name_en']} เยื้องข้างแถวหน้าให้หลบแทงก์หลักศัตรูและพุ่งเข้าถึงแถวหลังไวที่สุด โดยให้ {main_tank['name_en']} ยืนกลางรับดาเมจและสกิล CC ก่อน"
        else:
            pos_tip = f"วาง {main_carry['name_en']} มุมหลังสุดฝั่งที่ปลอดภัย โดยมี {main_tank['name_en']} ยืนแนวหน้ากลางรับดาเมจ และวางตัวรองกันมุมข้าง ๆ หลบตัวล้วง (Qiyana / Akali)"

        # Run REAL Combat Stat & Skill Simulation on this newly built team!
        combat_sim = simulate_team_combat(
            data=data,
            comp={
                "core_units": [c["id"] for c in team],
                "item_holders": item_holders,
                "board": board,
            },
            active_traits=active_traits,
            components=components,
            stage=stage,
            level=level,
            gold=gold,
            player_hp=player_hp,
        )

        # Compute dynamic fit score blending Ownership + Item Fit + REAL Simulated Combat Power!
        owned_in_team = [c for c in team if c["id"] in owned_set]
        trait_power = sum(t["tier_level"] * 5 for t in active_traits if t.get("type") != "unique")
        base_fit = (
            combat_sim["combat_power"] * 0.42
            + min(trait_power, 20.0)
            + min(len(owned_in_team) * 6.0, 24.0)
            + (info["item_fit"] * 0.22)
        )
        if craftable_bis_all:
            base_fit += 6.0
        # Penalize greedy Fast 9 if player HP is critical (<=35)
        if player_hp <= 35 and playstyle == "fast_9":
            base_fit -= 10.0
        final_score = round(max(45.0, min(99.0, base_fit - seed_idx * 1.5)))

        tier_label = "S+" if final_score >= 88 else ("S" if final_score >= 78 else "A")

        # Dynamic comp title (prefer real band/class traits over 1-unit unique traits)
        non_unique_traits = [t for t in active_traits if t.get("type") != "unique"]
        top_t1 = non_unique_traits[0]["name"] if non_unique_traits else primary_origin
        top_t2 = non_unique_traits[1]["name"] if len(non_unique_traits) > 1 else ""
        comp_title_th = f"{top_t1}{(' × ' + top_t2) if top_t2 else ''} — แบกด้วย {main_carry['name_en']}"
        comp_title_en = f"Dynamic Flex: {main_carry['name_en']} & {main_tank['name_en']}"

        # Build clear Thai explanation WHY this comp was computed for THIS exact situation
        why_parts: list[str] = []
        if owned_in_team:
            why_parts.append(
                f"เก็บตัวที่คุณมีอยู่แล้วได้ {len(owned_in_team)} ตัว ({', '.join(c['name_en'] for c in owned_in_team[:4])})"
            )
        if info["ready_hits"]:
            why_parts.append(
                f"ไอเทมเต็มที่มีเข้ากับ {main_carry['name_en']} เป๊ะ ({', '.join(items_by_id[i]['name_en'] for i in info['ready_hits'][:2])})"
            )
        if craftable_bis_all:
            why_parts.append(
                f"ผสมของหลักใส่ได้ทันที ({', '.join(items_by_id[i]['name_en'] for i in craftable_bis_all[:2])})"
            )
        if active_traits:
            why_parts.append(f"เปิดซินเนอร์จี้ครบ {', '.join(trait_labels[:3])}")

        unlock_notes = main_carry.get("unlock_condition_th") or (
            f"สายยืดหยุ่น: ถ้า {main_carry['name_en']} โดนแย่ง สามารถโยกของไปใส่แครี่รอง ({sec_carry['name_en']}) ได้ทันที"
            if sec_carry
            else "สามารถปรับเปลี่ยนตัวเสริมตามร้านค้าที่สุ่มได้"
        )

        dyn_comp_id = f"dyn_{main_carry['id']}_{seed_idx}"
        leveling_plan = _build_dynamic_leveling_plan(
            playstyle, main_carry["name_en"], main_tank["name_en"]
        )

        # Detect Unlockable champions in this team & LIVE Unlock Quest progress!
        unit_id_list = [c["id"] for c in team]
        unlock_checklist = _extract_unlock_checklist(
            unit_id_list,
            champs_by_id,
            owned_set=owned_set,
            components=components,
            completed_items=completed_items,
            level=level,
            gold=gold,
            stage=stage,
        )
        # Adjust comp score based on unlock feasibility of key carry/tank!
        unlock_penalty = 0.0
        for u_ev in unlock_checklist:
            if u_ev["champion_id"] in (main_carry["id"], main_tank["id"]):
                if u_ev["status"] == "UNLOCKED":
                    unlock_penalty += 4.0
                elif u_ev["status"] == "LOCKED_HARD":
                    unlock_penalty -= 8.0 if player_hp <= 45 else 4.0
        final_score = round(max(40.0, min(99.0, final_score + unlock_penalty)))

        # Inject #1 pending unlock reminder into combat diagnosis if carry/tank is still locked!
        pending_unlocks = [u for u in unlock_checklist if u["status"] != "UNLOCKED"]
        if pending_unlocks:
            u0 = pending_unlocks[0]
            combat_sim["diagnosis"].insert(
                1 if len(combat_sim["diagnosis"]) > 0 else 0,
                f"🔓 เควสต์ปลดล็อก {u0['name_en']}: {u0['progress_th']}",
            )
            combat_sim["diagnosis"] = combat_sim["diagnosis"][:4]
        matched_sources: list[str] = []
        for core in pro_duo_cores:
            overlap = len(set(core.get("units", [])) & set(unit_id_list))
            if overlap >= 2:
                for src in core.get("source", "").split("/"):
                    s = src.strip()
                    if s and s not in matched_sources:
                        matched_sources.append(s)

        comp_obj = {
            "id": dyn_comp_id,
            "is_dynamic": True,
            "mode_label_th": mode_label,
            "sources": matched_sources,
            "name_th": comp_title_th,
            "name_en": comp_title_en,
            "tier": tier_label,
            "playstyle": playstyle,
            "playstyle_th": playstyle_th,
            "difficulty": "ยืดหยุ่น (Flex)",
            "damage_type": carry_prof["archetype"].split("_")[0],
            "tags": list(set([playstyle, carry_prof["archetype"].split("_")[0]] + [t["name"] for t in active_traits])),
            "key_traits": [t["name"] for t in active_traits],
            "trait_breakpoints": trait_labels,
            "active_traits_detail": active_traits,
            "summary_th": " • ".join(why_parts),
            "core_units": unit_id_list,
            "early_units": [c["id"] for c in team if c.get("cost", 1) <= 2],
            "item_holders": item_holders,
            "board": board,
            "positioning_tips_th": pos_tip,
            "unlock_notes_th": unlock_notes,
            "unlock_checklist": unlock_checklist,
            "leveling_plan": leveling_plan,
            "banner_image": main_carry.get("splash") or main_carry.get("image", ""),
            "carry_image": main_carry.get("image", ""),
        }

        next_action = _build_stage_action(comp_obj, stage, level, gold, player_hp=player_hp)

        synthesized.append(
            {
                "comp_id": dyn_comp_id,
                "is_dynamic": True,
                "mode_label_th": mode_label,
                "sources": matched_sources,
                "name_th": comp_title_th,
                "name_en": comp_title_en,
                "tier": tier_label,
                "playstyle": playstyle,
                "playstyle_th": playstyle_th,
                "difficulty": "ยืดหยุ่น (Flex)",
                "match_score": final_score,
                "item_score": round(info["item_fit"]),
                "champ_score": round(min(100, (len(owned_in_team) / max(1, len(owned_set))) * 100)) if owned_set else 60,
                "craftable_bis": craftable_bis_all,
                "already_have_bis": info["ready_hits"],
                "matched_core": [c["id"] for c in owned_in_team],
                "missing_core": [c["id"] for c in team if c["id"] not in owned_set],
                "carousel_priority": carousel_priority,
                "pivot_reason_th": " • ".join(why_parts),
                "next_action_th": next_action,
                "active_traits": active_traits,
                "unlock_checklist": unlock_checklist,
                "combat": combat_sim,
                "comp": comp_obj,
            }
        )

    synthesized.sort(key=lambda x: x["match_score"], reverse=True)
    return synthesized


def _comp_component_counts(
    comp: dict[str, Any], items_by_id: dict[str, dict[str, Any]]
) -> Counter:
    needed: Counter = Counter()
    for role in comp.get("item_holders", []):
        for item_id in role.get("bis", []):
            item = items_by_id.get(item_id)
            if item:
                for c in item.get("recipe", []):
                    needed[c] += 1
    return needed


def recommend_comps(
    data: dict[str, Any],
    components: list[str],
    completed_items: list[str],
    champions: list[str],
    augments: list[str],
    stage: str = "2-1",
    level: int = 4,
    gold: int = 20,
    player_hp: int = 75,
) -> dict[str, Any]:
    items_by_id = _item_map(data)
    champions_by_id = {c["id"]: c for c in data.get("champions", [])}
    augments_by_id = {a["id"]: a for a in data.get("augments", [])}
    comp_inv = Counter(components)
    done_inv = Counter(completed_items)
    champ_set = set(champions)
    aug_objs = [augments_by_id[a] for a in augments if a in augments_by_id]

    # 1. Dynamic Situational Comps (Built fresh + Combat Stat Simulated for THIS exact situation!)
    dynamic_comps = synthesize_situational_comps(
        data=data,
        components=components,
        completed_items=completed_items,
        champions=champions,
        augments=augments,
        stage=stage,
        level=level,
        gold=gold,
        player_hp=player_hp,
        max_results=4,
    )

    # 2. Preset Meta Comps (Optional reference mode)
    player_traits: Counter = Counter()
    for cid in champ_set:
        champ = champions_by_id.get(cid)
        if champ:
            for t in champ.get("traits", []):
                player_traits[t] += 1

    has_input = bool(components or completed_items or champions or augments)
    results: list[dict[str, Any]] = []

    for comp in data.get("comps", []):
        bis_items: list[str] = []
        primary_bis: list[str] = []
        for idx, holder in enumerate(comp.get("item_holders", [])):
            for iid in holder.get("bis", []):
                bis_items.append(iid)
                if idx == 0:
                    primary_bis.append(iid)

        craftable_bis: list[str] = []
        already_have_bis: list[str] = []
        item_points = 0.0
        max_item_points = max(len(bis_items) * 2.0, 1.0)
        temp_inv = Counter(comp_inv)
        temp_done = Counter(done_inv)

        for iid in bis_items:
            weight = 1.25 if iid in primary_bis else 1.0
            if temp_done[iid] > 0:
                temp_done[iid] -= 1
                already_have_bis.append(iid)
                item_points += 2.0 * weight
                continue
            item_obj = items_by_id.get(iid)
            if not item_obj:
                continue
            c1, c2 = item_obj["recipe"]
            if (c1 == c2 and temp_inv[c1] >= 2) or (
                c1 != c2 and temp_inv[c1] >= 1 and temp_inv[c2] >= 1
            ):
                temp_inv[c1] -= 1
                temp_inv[c2] -= 1
                craftable_bis.append(iid)
                item_points += 1.85 * weight
            elif temp_inv[c1] >= 1 or temp_inv[c2] >= 1:
                if temp_inv[c1] >= 1:
                    temp_inv[c1] -= 1
                else:
                    temp_inv[c2] -= 1
                item_points += 0.75 * weight

        raw_item_score = min(100.0, (item_points / max_item_points) * 100.0)
        if not (components or completed_items):
            raw_item_score = 50.0

        core_units = comp.get("core_units", [])
        early_units = comp.get("early_units", [])
        carry_ids = {h["champion_id"] for h in comp.get("item_holders", [])[:2]}
        matched_core = [u for u in core_units if u in champ_set]
        matched_early = [u for u in early_units if u in champ_set and u not in matched_core]

        champ_points = 0.0
        for uid in matched_core:
            c_obj = champions_by_id.get(uid, {})
            cost = c_obj.get("cost", 1)
            bonus = 2.4 if uid in carry_ids else (1.8 if cost >= 4 else 1.2)
            champ_points += bonus
        champ_points += len(matched_early) * 0.7

        comp_traits = set(comp.get("key_traits", []))
        trait_overlap = sum(player_traits[t] for t in comp_traits)
        champ_points += min(trait_overlap * 0.45, 2.5)

        denom_champs = max(len(core_units) * 1.1, 4.0)
        raw_champ_score = min(100.0, (champ_points / denom_champs) * 100.0)
        if not champions:
            raw_champ_score = 50.0

        aug_score = 60.0
        matched_augments: list[str] = []
        if aug_objs:
            aug_delta = 0.0
            comp_tags = set(comp.get("tags", []))
            playstyle = comp.get("playstyle", "")
            for a in aug_objs:
                a_tags = set(a.get("synergy_tags", []))
                overlap = a_tags & (comp_tags | {playstyle} | comp_traits)
                if overlap:
                    aug_delta += 18.0
                    matched_augments.append(a["id"])
                elif a.get("tier") in ("S+", "S"):
                    aug_delta += 6.0
            aug_score = max(25.0, min(100.0, 55.0 + aug_delta))

        tier_bonus = {"S+": 10, "S": 7, "A": 4, "B": 1}.get(comp.get("tier", "A"), 3)
        stage_penalty = 0.0
        playstyle = comp.get("playstyle", "fast_8")
        if playstyle in ("reroll_5", "reroll_6") and level >= 8 and not matched_core:
            stage_penalty = -12.0

        if has_input:
            total = (
                raw_item_score * 0.44
                + raw_champ_score * 0.36
                + aug_score * 0.14
                + tier_bonus
                + stage_penalty
            )
        else:
            total = TIER_BASE_SCORE.get(comp.get("tier", "A"), 75)

        total = round(max(10.0, min(99.0, total)))

        needed_comps = _comp_component_counts(comp, items_by_id)
        remaining_needed = needed_comps - comp_inv
        carousel_priority = [cid for cid, _ in remaining_needed.most_common(3)]

        reasons: list[str] = []
        if already_have_bis:
            names = [items_by_id[i]["name_th"] for i in already_have_bis[:2] if i in items_by_id]
            reasons.append(f"มีไอเทมหลักแล้ว ({', '.join(names)})")
        if craftable_bis:
            names = [items_by_id[i]["name_th"] for i in craftable_bis[:2] if i in items_by_id]
            reasons.append(f"ผสมของหลักได้ทันที ({', '.join(names)})")
        if matched_core:
            c_names = [champions_by_id[c]["name_en"] for c in matched_core[:3] if c in champions_by_id]
            reasons.append(f"มีตัวหลักในคอมพ์ ({', '.join(c_names)})")
        if matched_augments:
            reasons.append("เข้ากับ Augment ที่เลือกไว้")
        if not reasons:
            reasons.append(comp.get("summary_th", "คอมพ์เมต้าแกร่งประจำแพตช์ 19.2"))

        next_action = _build_stage_action(comp, stage, level, gold, player_hp=player_hp)

        # Also simulate combat stats for Meta Preset comps!
        meta_team_objs = [champions_by_id[u] for u in core_units if u in champions_by_id]
        meta_traits = _get_trait_status(meta_team_objs, data.get("traits", {}), Counter())
        meta_combat = simulate_team_combat(
            data=data,
            comp=comp,
            active_traits=meta_traits,
            components=components,
            stage=stage,
            level=level,
            gold=gold,
            player_hp=player_hp,
        )

        meta_unlocks = _extract_unlock_checklist(
            core_units,
            champions_by_id,
            owned_set=champ_set,
            components=components,
            completed_items=completed_items,
            level=level,
            gold=gold,
            stage=stage,
        )

        results.append(
            {
                "comp_id": comp["id"],
                "is_dynamic": False,
                "sources": comp.get("sources", []),
                "name_th": comp["name_th"],
                "name_en": comp["name_en"],
                "tier": comp["tier"],
                "playstyle": playstyle,
                "playstyle_th": comp.get("playstyle_th", ""),
                "difficulty": comp.get("difficulty", "ปานกลาง"),
                "match_score": total,
                "item_score": round(raw_item_score),
                "champ_score": round(raw_champ_score),
                "augment_score": round(aug_score),
                "craftable_bis": craftable_bis,
                "already_have_bis": already_have_bis,
                "matched_core": matched_core,
                "missing_core": [u for u in core_units if u not in champ_set],
                "carousel_priority": carousel_priority,
                "pivot_reason_th": " • ".join(reasons),
                "next_action_th": next_action,
                "active_traits": meta_traits,
                "unlock_checklist": meta_unlocks,
                "combat": meta_combat,
                "comp": comp,
            }
        )

    results.sort(key=lambda r: (r["match_score"], TIER_BASE_SCORE.get(r["tier"], 70)), reverse=True)

    # Combine top dynamic comps + top meta comps for slam item relevance
    slam_recs = recommend_slam_items(
        data,
        components,
        dynamic_comps=dynamic_comps[:2],
        top_comp_ids={r["comp_id"] for r in results[:3]},
    )

    return {
        "dynamic_comps": dynamic_comps,
        "recommendations": results,
        "slam_items": slam_recs,
        "roll_odds": ROLL_ODDS.get(level, ROLL_ODDS[8]),
        "level": level,
        "stage": stage,
        "gold": gold,
    }


def _build_stage_action(
    comp: dict[str, Any], stage: str, level: int, gold: int, player_hp: int = 75
) -> str:
    if player_hp <= 30:
        return f"🚨 เลือดวิกฤต ({player_hp} HP)! กด Roll หมดหน้าตักปิดตัว 2-3 ดาวและผสมของที่เพิ่ม EHP/DPS สูงสุดเดี๋ยวนี้ ห้ามเก็บเงิน!"
    playstyle = comp.get("playstyle", "fast_8")
    stage_major = 1
    stage_minor = 1
    try:
        parts = stage.split("-")
        stage_major = int(parts[0])
        stage_minor = int(parts[1]) if len(parts) > 1 else 1
    except Exception:
        pass

    # Stage 1 (Opening Carousel 1-1 & Minion Rounds 1-2 to 1-4)
    if stage_major == 1:
        if stage_minor == 1:
            dmg = comp.get("damage_type", "AD")
            if dmg == "AP":
                return "🎡 วงล้อเปิดเกม 1-1: เล็งหยิบ คทา (Rod) / น้ำตา (Tear) / ดาบ (B.F.) เพื่อเปิดสายเวทและผสม Shojin/Blue Buff ได้ไว"
            return "🎡 วงล้อเปิดเกม 1-1: เล็งหยิบ ธนู (Bow) / ดาบ (B.F.) / ถุงมือ (Gloves) แย่งของสาย AD/AS แพตช์ 19.2 (Vayne/Kayle/Zeri)"
        if stage_minor <= 3:
            return "👾 รอบครีป 1-2/1-3: เก็บคู่ 1 บาท (Pairs) ทุกตัวที่สุ่มได้เพื่อทำ 2 ดาวเปิด 2-1 ห้ามกดซื้อ XP และห้ามรีโรล!"
        return "💰 รอบครีปสุดท้าย 1-4: เช็กม้านั่ง — ถ้าขายตัวที่ไม่จำเป็นแล้วได้ครบ 10G ให้รีบขายเอาดอกเบี้ย 1 ทองก่อนขึ้น 2-1 และดู Augment แรก!"

    if playstyle == "reroll_5":
        if level < 5:
            return "เก็บเงินให้ครบ 50G ห้ามกดซื้อ XP — เตรียม Slow Roll หาตัว 1 บาท 3 ดาวที่เลเวล 5"
        if level == 5:
            return "Slow Roll เหนือ 50G หาตัวหลัก 1 บาท 3 ดาว (ถ้ารอบ 3-1 มีเยอะแล้ว Roll ลง 32G ได้)"
        return "ได้ตัว 3 ดาวแล้วดันเลเวลต่อเพื่อเติมซินเนอร์จี้และตัวแทงก์/ซัพพอร์ต"

    if playstyle == "reroll_6":
        if level < 6:
            return "ขึ้นเลเวล 6 ที่ 3-2 แล้วเก็บเงิน 50G เพื่อเริ่ม Slow Roll หาแครี่ 2 บาท 3 ดาว"
        if level == 6 and stage_major <= 4:
            return "Slow Roll เหนือ 50G ที่เลเวล 6 หาแครี่หลัก 3 ดาว — ถ้าเลือดต่ำกว่า 40 ให้ Roll หนักปิด 3 ดาว"
        return "ปิด 3 ดาวแล้วดันเลเวล 7-8 เติมซินเนอร์จี้ให้ครบและหามิด-เลตเกมซัพพอร์ต"

    if playstyle == "reroll_7":
        if level < 7:
            return "เก็บเงินรักษาเลือดแล้วขึ้นเลเวล 7 ช่วง 3-5 หรือ 4-1 เพื่อ Slow Roll หาตัว 3 บาท 3 ดาว"
        if level == 7:
            return "Slow Roll เหนือ 50G ที่เลเวล 7 หาตัวหลัก 3 บาท 3 ดาวและประคองแทงก์ 2 ดาว"
        return "ขึ้นเลเวล 8-9 ใส่ตัว 5 บาทเสริมบอร์ดปิดเกม"

    if playstyle == "fast_9":
        if stage_major <= 3:
            return "เน้นรักษาเลือด + เก็บดอกเบี้ย 50G ใช้ตัวถือของชั่วคราว (Item Holder) ห้ามโรลเปลือง"
        if level < 8:
            return "ขึ้นเลเวล 8 ที่ 4-2 โรลแค่พอประคองบอร์ด 2 ดาว แล้วรีบเก็บเงินขึ้นเลเวล 9"
        if level == 8:
            return "เก็บเงินขึ้นเลเวล 9 ช่วง 5-1/5-2 เพื่อหา 5 บาทและตัว Unlock 7 บาทปิดบอร์ด"
        return "โรลอัปเกรด 5 บาท/7 บาท เป็น 2 ดาวให้ครบและเช็กตำแหน่งหลบตัวล้วงทุกรอบ"

    if stage_major <= 2:
        return "ขึ้นเลเวล 4 ที่ 2-1, เลเวล 5 ที่ 2-5 ผสมของที่ Slam ได้เลยเพื่อรักษาเลือดและทำวินสตรีค"
    if stage_major == 3:
        return "ขึ้นเลเวล 6 ที่ 3-2 (โรลเล็กน้อยถ้าบอร์ดอ่อน) เก็บเงิน 50G เตรียมขึ้นเลเวล 8"
    if level < 8:
        return "ขึ้นเลเวล 8 ที่ 4-1 หรือ 4-2 แล้ว Roll หาแครี่ 4 บาทและแทงก์หลัก 2 ดาวทันที"
    if level == 8 and gold < 30:
        return "ประคองบอร์ดเลเวล 8 ให้ตัวหลัก 2 ดาวครบก่อน ค่อยเก็บเงินขึ้นเลเวล 9"
    return "เก็บเงินขึ้นเลเวล 9 เติมตัว 5 บาท (หรือตัวปลดล็อก) เพื่อปิดจ็อบท็อป 1-2"


def recommend_slam_items(
    data: dict[str, Any],
    components: list[str],
    dynamic_comps: list[dict[str, Any]] | None = None,
    top_comp_ids: set[str] | None = None,
) -> list[dict[str, Any]]:
    craftable = get_craftable_items(data, components)
    comps = data.get("comps", [])
    scored: list[dict[str, Any]] = []

    for item in craftable:
        iid = item["id"]
        matching_comps: list[str] = []
        top_hits = 0

        for drec in dynamic_comps or []:
            dcomp = drec.get("comp", {})
            for holder in dcomp.get("item_holders", []):
                if iid in holder.get("bis", []):
                    matching_comps.append(dcomp["name_th"])
                    top_hits += 2
                    break

        for comp in comps:
            for holder in comp.get("item_holders", []):
                if iid in holder.get("bis", []):
                    if comp["name_th"] not in matching_comps:
                        matching_comps.append(comp["name_th"])
                    if top_comp_ids and comp["id"] in top_comp_ids:
                        top_hits += 1
                    break

        base = {"S": 90, "A": 78, "B": 65}.get(item.get("slam_tier", "A"), 72)
        score = min(99, base + top_hits * 6 + min(len(matching_comps) * 2, 8))
        scored.append(
            {
                "item": item,
                "score": score,
                "matching_comps": matching_comps[:3],
                "top_comp_fit": top_hits > 0,
            }
        )

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored


def compare_augments(
    data: dict[str, Any],
    augment_ids: list[str],
    selected_comp_id: str | None = None,
    stage: str = "2-1",
    custom_comp: dict[str, Any] | None = None,
) -> dict[str, Any]:
    augments_by_id = {a["id"]: a for a in data.get("augments", [])}
    comp = custom_comp or next((c for c in data.get("comps", []) if c["id"] == selected_comp_id), None)

    stage_major = 2
    try:
        stage_major = int(stage.split("-")[0])
    except Exception:
        pass

    evaluated: list[dict[str, Any]] = []
    for aid in augment_ids:
        aug = augments_by_id.get(aid)
        if not aug:
            continue
        score = float(TIER_BASE_SCORE.get(aug.get("tier", "A"), 75))
        notes: list[str] = []
        cat = aug.get("category", "Combat")

        if cat == "Econ":
            if stage_major <= 2:
                score += 10
                notes.append("เก่งมากในช่วงเปิดเกม/สเตจ 2-1 ช่วยปั้นเศรษฐกิจนำล็อบบี้")
            elif stage_major == 3:
                score += 2
                notes.append("พอหยิบได้ในสเตจ 3-2 ถ้าเลือดยังเยอะ (>70)")
            else:
                score -= 14
                notes.append("สเตจ 4-2 ค่อนข้างช้า ควรเน้น Augment สายสู้ (Combat) มากกว่า")
        elif cat == "Combat":
            if stage_major >= 3:
                score += 9
                notes.append("เพิ่มพลังสู้ทันทีในสเตจกลาง-ท้ายเกม")
            else:
                score += 4
                notes.append("ช่วยประคองเลือดและทำวินสตรีคต้นเกมได้ดี")
        elif cat == "Item":
            score += 6
            notes.append("ช่วยแก้ปัญหาของขาดหรือได้ของ Artifact/Radiant พลิกเกม")
        elif cat == "Trait":
            score += 4

        synergy_match = False
        if comp:
            comp_tags = set(comp.get("tags", [])) | set(comp.get("key_traits", [])) | {comp.get("playstyle", "")}
            aug_tags = set(aug.get("synergy_tags", []))
            overlap = comp_tags & aug_tags
            if overlap:
                score += 13
                synergy_match = True
                notes.append(f"เข้ากับคอมพ์ {comp['name_th']} โดยตรง!")
            elif "reroll" in aug_tags and comp.get("playstyle", "").startswith("fast"):
                score -= 12
                notes.append("สายโรลไม่ค่อยเข้ากับคอมพ์ Fast 8/9 ที่เลือกไว้")
            elif "fast_9" in aug_tags and comp.get("playstyle", "").startswith("reroll"):
                score -= 10
                notes.append("สายเร่งเลเวลไม่ค่อยเข้ากับคอมพ์ Reroll")

        final_score = round(max(20.0, min(99.0, score)))
        evaluated.append(
            {
                "augment": aug,
                "score": final_score,
                "synergy_match": synergy_match,
                "reasons_th": notes,
            }
        )

    evaluated.sort(key=lambda x: x["score"], reverse=True)
    for idx, entry in enumerate(evaluated):
        if idx == 0:
            entry["verdict_th"] = "แนะนำให้เลือกชิ้นนี้"
            entry["verdict_badge"] = "PICK"
        elif idx == 1:
            entry["verdict_th"] = "ทางเลือกรองที่ดี"
            entry["verdict_badge"] = "OK"
        else:
            entry["verdict_th"] = "ควรเลี่ยง / กดรีโรลช่องนี้"
            entry["verdict_badge"] = "REROLL"

    return {
        "stage": stage,
        "selected_comp": comp["name_th"] if comp else None,
        "ranked": evaluated,
    }


def fuzzy_match_ocr_text(data: dict[str, Any], raw_text: str) -> dict[str, Any]:
    """Match noisy Thai/English OCR text against augments, champions, and items."""
    text_norm = normalize_text(raw_text)
    lines = [normalize_text(line) for line in raw_text.splitlines() if len(line.strip()) >= 3]
    candidates = [text_norm] + lines

    def match_collection(collection: list[dict[str, Any]], threshold: float = 0.72) -> list[dict[str, Any]]:
        found: list[tuple[float, dict[str, Any]]] = []
        seen: set[str] = set()
        for item in collection:
            names = [item.get("name_en", ""), item.get("name_th", "")] + item.get("aliases", [])
            best = 0.0
            for name in names:
                n_norm = normalize_text(name)
                if len(n_norm) < 3:
                    continue
                if n_norm in text_norm:
                    best = 1.0
                    break
                for line in candidates:
                    if not line:
                        continue
                    ratio = SequenceMatcher(None, n_norm, line).ratio()
                    if ratio > best:
                        best = ratio
                    if len(line) > len(n_norm):
                        words = line.split()
                        n_words = max(1, len(n_norm.split()))
                        for i in range(0, max(1, len(words) - n_words + 1)):
                            chunk = " ".join(words[i : i + n_words])
                            r2 = SequenceMatcher(None, n_norm, chunk).ratio()
                            if r2 > best:
                                best = r2
            if best >= threshold and item["id"] not in seen:
                seen.add(item["id"])
                found.append((best, item))
        found.sort(key=lambda x: x[0], reverse=True)
        return [
            {"id": obj["id"], "name_en": obj["name_en"], "name_th": obj["name_th"], "confidence": round(sc * 100)}
            for sc, obj in found
        ]

    return {
        "augments": match_collection(data.get("augments", []), threshold=0.70)[:5],
        "champions": match_collection(data.get("champions", []), threshold=0.78)[:10],
        "completed_items": match_collection(data.get("completed_items", []), threshold=0.75)[:6],
        "components": match_collection(data.get("components", []), threshold=0.78)[:6],
    }
