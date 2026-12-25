from fastapi import APIRouter, Depends
from app.schemas import SessionCreateRequest, SessionCreateResponse
from app.session_store import session_store

router = APIRouter(tags=["session"])

@router.post("/session", response_model=SessionCreateResponse)
def create_session(body: SessionCreateRequest):
    session = session_store.create(
        goal_text=body.goal_text,
        language_code=body.language_code,
        start_url=body.start_url,
    )
    return SessionCreateResponse(
        session_id=session.session_id,
        language_code=session.language_code,
    )

@router.delete("/session/{session_id}")
def delete_session(session_id: str):
    deleted = session_store.delete(session_id)
    return {"ok": True, "deleted": deleted}
