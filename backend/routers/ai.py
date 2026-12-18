"""Gemini AI Chat and Global Voice Bar gateway endpoints."""

from typing import Any, Dict

from fastapi import APIRouter, Depends

from backend.core.security import get_current_user
from backend.models.schemas import AIChatRequest, AIVoiceRequest
from backend.services.gemini_service import generate_ai_chat_reply, process_voice_command

router = APIRouter(prefix="/ai", tags=["Gemini AI & Voice"])


@router.post("/chat")
async def ai_chat(
    payload: AIChatRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Proxy AI sidebar chat requests through the API Gateway to Gemini."""
    return await generate_ai_chat_reply(
        message=payload.message,
        active_page=payload.active_page,
        user=current_user,
        history=payload.history,
    )


@router.post("/voice")
async def ai_voice(
    payload: AIVoiceRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Proxy Global Voice Bar commands with active page context to Gemini."""
    return await process_voice_command(
        transcript=payload.transcript,
        active_page=payload.active_page,
        user=current_user,
    )
