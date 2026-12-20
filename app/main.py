from __future__ import annotations

import json
from pathlib import Path
import socket
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import httpx
from pydantic import BaseModel, Field

from app.engine import (
    ROLL_ODDS,
    compare_augments,
    fuzzy_match_ocr_text,
    recommend_comps,
)

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_FILE = BASE_DIR / "data" / "set19_prismatic_tour.json"
CUSTOM_DATA_FILE = BASE_DIR / "data" / "custom_override.json"
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(title="Golden Spatula Tactical Companion", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def load_game_data() -> dict[str, Any]:
    path = CUSTOM_DATA_FILE if CUSTOM_DATA_FILE.exists() else DATA_FILE
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


class RecommendRequest(BaseModel):
    components: list[str] = Field(default_factory=list)
    completed_items: list[str] = Field(default_factory=list)
    champions: list[str] = Field(default_factory=list)
    augments: list[str] = Field(default_factory=list)
    stage: str = "1-1"
    level: int = 1
    gold: int = 0
    player_hp: int = 100


class AugmentCompareRequest(BaseModel):
    augment_ids: list[str] = Field(default_factory=list)
    selected_comp_id: str | None = None
    stage: str = "2-1"
    custom_comp: dict[str, Any] | None = None


class OCRMatchRequest(BaseModel):
    raw_text: str


class VisionAnalyzeRequest(BaseModel):
    image_base64: str
    mime_type: str = "image/png"
    api_key: str
    model: str = "gemini-2.5-flash"
    stage: str = ""
    current_comp_name: str = ""
    question: str = ""


class CustomDataPayload(BaseModel):
    data: dict[str, Any]


@app.get("/api/info")
def api_info() -> dict[str, Any]:
    data = load_game_data()
    return {
        "app": "Golden Spatula Tactical Companion",
        "set_name": data.get("meta", {}).get("set_name", "Set 19: Prismatic Tour"),
        "patch": data.get("meta", {}).get("patch", "19.2"),
        "lan_ip": get_lan_ip(),
        "is_custom_data": CUSTOM_DATA_FILE.exists(),
    }


@app.get("/api/data")
def api_get_data() -> dict[str, Any]:
    data = load_game_data()
    return {
        **data,
        "roll_odds": ROLL_ODDS,
        "lan_ip": get_lan_ip(),
        "is_custom_data": CUSTOM_DATA_FILE.exists(),
    }


@app.post("/api/data")
def api_save_custom_data(payload: CustomDataPayload) -> dict[str, Any]:
    required_keys = {"meta", "components", "completed_items", "champions", "augments", "comps"}
    missing = required_keys - set(payload.data.keys())
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"โครงสร้าง JSON ไม่ครบ ขาดคีย์: {', '.join(sorted(missing))}",
        )
    CUSTOM_DATA_FILE.write_text(
        json.dumps(payload.data, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return {"status": "saved", "message": "บันทึกฐานข้อมูลแพตช์ใหม่เรียบร้อยแล้ว"}


@app.delete("/api/data")
def api_reset_data() -> dict[str, Any]:
    if CUSTOM_DATA_FILE.exists():
        CUSTOM_DATA_FILE.unlink()
    return {"status": "reset", "message": "รีเซ็ตกลับเป็นฐานข้อมูล Set 19 เริ่มต้นแล้ว"}


@app.post("/api/recommend")
def api_recommend(req: RecommendRequest) -> dict[str, Any]:
    data = load_game_data()
    return recommend_comps(
        data=data,
        components=req.components,
        completed_items=req.completed_items,
        champions=req.champions,
        augments=req.augments,
        stage=req.stage,
        level=req.level,
        gold=req.gold,
        player_hp=req.player_hp,
    )


@app.post("/api/augments/compare")
def api_compare_augments(req: AugmentCompareRequest) -> dict[str, Any]:
    data = load_game_data()
    return compare_augments(
        data=data,
        augment_ids=req.augment_ids,
        selected_comp_id=req.selected_comp_id,
        stage=req.stage,
        custom_comp=req.custom_comp,
    )


@app.post("/api/ocr/match")
def api_ocr_match(req: OCRMatchRequest) -> dict[str, Any]:
    data = load_game_data()
    return fuzzy_match_ocr_text(data, req.raw_text)


@app.post("/api/vision/analyze")
async def api_vision_analyze(req: VisionAnalyzeRequest) -> dict[str, Any]:
    if not req.api_key or len(req.api_key.strip()) < 10:
        raise HTTPException(status_code=400, detail="กรุณากรอก Gemini API Key ก่อนใช้งาน AI Vision")

    data = load_game_data()
    comp_ids = [c["id"] for c in data.get("components", [])]
    item_ids = [i["id"] for i in data.get("completed_items", [])]
    champ_ids = [c["id"] for c in data.get("champions", [])]
    aug_ids = [a["id"] for a in data.get("augments", [])]
    comp_names = [f'{c["id"]}: {c["name_en"]} ({c["name_th"]})' for c in data.get("comps", [])]

    # Strip data URL prefix if present
    img_b64 = req.image_base64
    mime_type = req.mime_type
    if "," in img_b64 and img_b64.startswith("data:"):
        header, img_b64 = img_b64.split(",", 1)
        if ";" in header and ":" in header:
            mime_type = header.split(":")[1].split(";")[0]

    prompt = f"""คุณคือโค้ชระดับ Challenger ของเกม Golden Spatula (TFT Set 19: Prismatic Tour / Patch 19.2)
วิเคราะห์ภาพหน้าจอเกมที่แนบมานี้ (อาจเป็นเมนูภาษาไทยหรือภาษาอังกฤษ) แล้วตอบกลับเป็น **JSON เท่านั้น** ตามโครงสร้างด้านล่าง:

{{
  "screen_type": "augment_select | gameplay | shop | carousel | unknown",
  "stage": "เช่น 3-2 หรือว่างถ้ามองไม่เห็น",
  "level": 0,
  "gold": 0,
  "hp": 0,
  "detected_components": ["ใช้เฉพาะ id จากรายการด้านล่าง"],
  "detected_completed_items": ["ใช้เฉพาะ id จากรายการด้านล่าง"],
  "detected_champions": ["ใช้เฉพาะ id จากรายการด้านล่าง"],
  "detected_augments_raw": ["ชื่อ Augment ที่อ่านได้จากภาพ (ถ้ามีหน้าเลือก Augment)"],
  "detected_augment_ids": ["ใช้เฉพาะ id จากรายการด้านล่างถ้าตรงกัน"],
  "recommended_augment_pick": "ชื่อ Augment ที่ควรหยิบที่สุด + เหตุผลสั้น ๆ (ถ้ามีหน้าเลือก Augment)",
  "recommended_comp_id": "id คอมพ์ที่เหมาะที่สุดจากรายการ",
  "coaching_summary_th": "สรุปสถานการณ์และสิ่งที่ควรทำทันที 3-5 ข้อเป็นภาษาไทย (ระบุของที่ควรผสม, ตัวที่ควรซื้อ/ขาย, แผนเงิน/เลเวล, ตำแหน่งวางตัว)"
}}

Context เพิ่มเติมจากผู้เล่น:
- สเตจที่ระบุไว้: {req.stage or "ไม่ระบุ"}
- คอมพ์ที่กำลังเล็งไว้: {req.current_comp_name or "ยังไม่ล็อก"}
- คำถามเพิ่มเติม: {req.question or "ช่วยวิเคราะห์ภาพนี้และแนะนำการเล่นต่อที่ดีที่สุด"}

รายการ ID ที่อนุญาต:
- components: {", ".join(comp_ids)}
- completed_items: {", ".join(item_ids)}
- champions: {", ".join(champ_ids)}
- augments: {", ".join(aug_ids)}
- comps: {"; ".join(comp_names)}

หมายเหตุ: ตอบเป็น JSON ล้วน ห้ามมี markdown fence หรือข้อความนอก JSON ถ้าไม่เห็นค่าไหนให้ใส่เป็น [] หรือ 0 หรือ ""
"""

    models_to_try = [req.model.strip() or "gemini-2.5-flash"]
    if "gemini-2.0-flash" not in models_to_try:
        models_to_try.append("gemini-2.0-flash")

    last_error = ""
    async with httpx.AsyncClient(timeout=45.0) as client:
        for model_name in models_to_try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
            body = {
                "contents": [
                    {
                        "parts": [
                            {"text": prompt},
                            {"inline_data": {"mime_type": mime_type, "data": img_b64}},
                        ]
                    }
                ],
                "generationConfig": {
                    "temperature": 0.2,
                    "responseMimeType": "application/json",
                },
            }
            try:
                resp = await client.post(url, params={"key": req.api_key.strip()}, json=body)
                if resp.status_code != 200:
                    last_error = f"{model_name} HTTP {resp.status_code}: {resp.text[:250]}"
                    continue
                resp_json = resp.json()
                text_out = (
                    resp_json.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                    .strip()
                )
                if text_out.startswith("```"):
                    text_out = text_out.strip("`")
                    if text_out.startswith("json"):
                        text_out = text_out[4:].strip()
                parsed = json.loads(text_out)
                # Filter IDs against valid lists
                parsed["detected_components"] = [
                    x for x in parsed.get("detected_components", []) if x in comp_ids
                ]
                parsed["detected_completed_items"] = [
                    x for x in parsed.get("detected_completed_items", []) if x in item_ids
                ]
                parsed["detected_champions"] = [
                    x for x in parsed.get("detected_champions", []) if x in champ_ids
                ]
                parsed["detected_augment_ids"] = [
                    x for x in parsed.get("detected_augment_ids", []) if x in aug_ids
                ]
                parsed["model_used"] = model_name
                return parsed
            except Exception as exc:
                last_error = f"{model_name}: {exc}"

    raise HTTPException(status_code=502, detail=f"เรียก Gemini Vision ไม่สำเร็จ: {last_error}")


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(
        str(STATIC_DIR / "index.html"),
        headers={"Cache-Control": "no-store, must-revalidate"},
    )
