"""Google Gemini AI Service proxied exclusively through the FastAPI API Gateway."""

import json
import logging
import re
from typing import Any, Dict, List

import httpx

from backend.config import get_settings
from backend.database import get_db_cursor

logger = logging.getLogger("kakshakeeper.gemini")


def _load_campus_context(user: Dict[str, Any]) -> Dict[str, Any]:
    """Fetch real-time summary data from Supabase PostgreSQL for grounded AI answers."""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT
                COUNT(*)::int AS total_rooms,
                COUNT(*) FILTER (WHERE status = 'Available')::int AS available_rooms,
                COUNT(*) FILTER (WHERE status = 'Occupied')::int AS occupied_rooms,
                COUNT(*) FILTER (WHERE status = 'Maintenance')::int AS maintenance_rooms
            FROM buildings_floors_classrooms
            """
        )
        room_stats = dict(cur.fetchone())

        cur.execute(
            """
            SELECT building, floor, room_number, name, capacity, status
            FROM buildings_floors_classrooms
            ORDER BY building, floor, room_number
            LIMIT 25
            """
        )
        rooms = [dict(r) for r in cur.fetchall()]

        cur.execute(
            """
            SELECT b.title, b.booking_date::text, b.start_time::text, b.end_time::text,
                   b.status, c.building, c.room_number
            FROM bookings b
            JOIN buildings_floors_classrooms c ON c.id = b.classroom_id
            WHERE b.status != 'Cancelled' AND b.booking_date >= CURRENT_DATE
            ORDER BY b.booking_date, b.start_time
            LIMIT 10
            """
        )
        upcoming_bookings = [dict(r) for r in cur.fetchall()]

        cur.execute(
            """
            SELECT m.title, m.priority, m.status, c.building, c.room_number
            FROM maintenance_issues m
            JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
            WHERE m.status != 'Resolved'
            ORDER BY CASE m.priority
                WHEN 'Critical' THEN 1
                WHEN 'High' THEN 2
                WHEN 'Medium' THEN 3
                ELSE 4 END, m.created_at DESC
            LIMIT 10
            """
        )
        open_issues = [dict(r) for r in cur.fetchall()]

    return {
        "user": {"name": user["name"], "role": user["role"], "department": user["department"]},
        "room_stats": room_stats,
        "sample_rooms": rooms,
        "upcoming_bookings": upcoming_bookings,
        "open_maintenance_issues": open_issues,
    }


def _detect_navigation_intent(text: str) -> Dict[str, Any]:
    """Infer helpful navigation or quick action hints for the Voice Bar & AI Drawer."""
    lower = text.lower()
    route_map = [
        (("dashboard", "overview", "home", "kpi"), "dashboard", "Opened Dashboard"),
        (("classroom", "room", "available", "capacity", "lab"), "classrooms", "Showing Classrooms"),
        (("book", "reserve", "schedule", "slot", "booking"), "bookings", "Opened Bookings"),
        (("maintenance", "broken", "repair", "issue", "projector", "ac"), "maintenance", "Opened Maintenance"),
        (("staff", "assign", "technician", "workload", "sla"), "staff", "Opened Staff Allocation"),
        (("message", "chat", "contact", "reply", "dm"), "messages", "Opened Messages"),
        (("map", "explorer", "campus", "building", "location"), "explorer", "Opened Campus Explorer"),
        (("report", "analytics", "utilization", "export"), "reports", "Opened Reports"),
        (("setting", "profile", "preference"), "settings", "Opened Settings"),
    ]
    for keywords, route, label in route_map:
        if any(k in lower for k in keywords) and any(
            v in lower for v in ("open", "go to", "show", "navigate", "switch", "take me")
        ):
            return {"suggested_route": route, "action_label": label}
    return {"suggested_route": None, "action_label": None}


def _fallback_grounded_reply(prompt: str, active_page: str, ctx: Dict[str, Any], reason: str) -> str:
    """Return an honest, live-DB-grounded response when Gemini API key is not configured."""
    stats = ctx["room_stats"]
    avail_rooms = [r for r in ctx["sample_rooms"] if r["status"] == "Available"][:4]
    avail_str = ", ".join(f"{r['building']} {r['room_number']} (cap {r['capacity']})" for r in avail_rooms) or "None right now"
    open_cnt = len(ctx["open_maintenance_issues"])
    return (
        f"[KakshaKeeper Assistant — Live Campus Snapshot | Page: {active_page}]\n"
        f"• Rooms: {stats['available_rooms']} Available / {stats['occupied_rooms']} Occupied / "
        f"{stats['maintenance_rooms']} Under Maintenance (Total: {stats['total_rooms']}).\n"
        f"• Sample Available Rooms: {avail_str}.\n"
        f"• Active Open/In-Progress Maintenance Issues: {open_cnt}.\n"
        f"• Upcoming Active Bookings: {len(ctx['upcoming_bookings'])}.\n\n"
        f"Note: {reason} Set a valid GEMINI_API_KEY in `.env` for full conversational Gemini responses."
    )


async def generate_ai_chat_reply(
    message: str,
    active_page: str,
    user: Dict[str, Any],
    history: List[Dict[str, str]] | None = None,
    intent_text: str | None = None,
) -> Dict[str, Any]:
    """Call Google Gemini API from the backend with live PostgreSQL context."""
    settings = get_settings()
    ctx = _load_campus_context(user)
    nav_hint = _detect_navigation_intent(intent_text if intent_text is not None else message)

    if not settings.gemini_api_key or settings.gemini_api_key.startswith("your-"):
        reply = _fallback_grounded_reply(
            message,
            active_page,
            ctx,
            "GEMINI_API_KEY is not configured yet.",
        )
        return {
            "reply": reply,
            "active_page": active_page,
            "grounded_stats": ctx["room_stats"],
            "model": "live-db-fallback",
            **nav_hint,
        }

    system_instruction = (
        "You are the KakshaKeeper AI Assistant for an Integrated Campus Classroom and "
        "Maintenance Management System. Always refer to the platform strictly as KakshaKeeper. "
        "Answer concisely, accurately, and strictly grounded in the provided live database JSON. "
        "Never invent classrooms, bookings, or maintenance issues not present in the context. "
        f"Active UI Page: {active_page}. "
        f"Current User: {user['name']} ({user['role']}, {user['department']}).\n"
        f"Live Campus Context JSON:\n{json.dumps(ctx, default=str)}"
    )

    trimmed_history = list(history or [])[-6:]
    if (
        trimmed_history
        and trimmed_history[-1].get("role") != "assistant"
        and str(trimmed_history[-1].get("content", "")).strip() == message.strip()
    ):
        trimmed_history = trimmed_history[:-1]

    contents = []
    for item in trimmed_history:
        role = "model" if item.get("role") == "assistant" else "user"
        text = str(item.get("content", ""))[:1200]
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    payload = {
        "systemInstruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.3, "maxOutputTokens": 600},
    }

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                url,
                params={"key": settings.gemini_api_key},
                json=payload,
            )
        if resp.status_code != 200:
            logger.warning("Gemini API returned %s: %s", resp.status_code, resp.text[:200])
            reply = _fallback_grounded_reply(
                message,
                active_page,
                ctx,
                f"Gemini API returned HTTP {resp.status_code}.",
            )
            return {
                "reply": reply,
                "active_page": active_page,
                "grounded_stats": ctx["room_stats"],
                "model": "live-db-fallback",
                **nav_hint,
            }

        data = resp.json()
        candidates = data.get("candidates", [])
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        reply_text = "".join(p.get("text", "") for p in parts).strip()
        if not reply_text:
            reply_text = "I checked the live KakshaKeeper database, but could not generate a response."
        return {
            "reply": reply_text,
            "active_page": active_page,
            "grounded_stats": ctx["room_stats"],
            "model": settings.gemini_model,
            **nav_hint,
        }
    except Exception as exc:
        logger.exception("Gemini service call failed: %s", exc)
        reply = _fallback_grounded_reply(
            message,
            active_page,
            ctx,
            "Unable to reach Gemini API right now.",
        )
        return {
            "reply": reply,
            "active_page": active_page,
            "grounded_stats": ctx["room_stats"],
            "model": "live-db-fallback",
            **nav_hint,
        }


async def process_voice_command(
    transcript: str,
    active_page: str,
    user: Dict[str, Any],
) -> Dict[str, Any]:
    """Process a Global Voice Bar transcript with active page context."""
    prompt = (
        f"[VOICE COMMAND on page '{active_page}'] User spoke: \"{transcript}\". "
        "Provide a clear, natural spoken response in 1-3 short sentences suitable for text-to-speech."
    )
    result = await generate_ai_chat_reply(
        prompt,
        active_page=active_page,
        user=user,
        intent_text=transcript,
    )
    spoken = re.sub(r"[*`#•]+", "", result["reply"]).strip()
    spoken = re.sub(r"\s+", " ", spoken)
    return {
        **result,
        "transcript": transcript,
        "spoken_text": spoken[:480],
    }
