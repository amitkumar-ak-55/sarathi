from fastapi import APIRouter, Depends, HTTPException, Request
from app.config import Settings, get_settings
from app.guardrails import budget_breaker, limiter
from app.schemas import GuideNextStepRequest, GuideStepResponse, LanguageCode
from app.session_store import session_store
from app.services.planner import is_goal_complete, plan_next_step

router = APIRouter(tags=["guide"])

@router.post("/guide/next-step", response_model=GuideStepResponse)
@limiter.limit("20/minute")
async def guide_next_step(
    request: Request,
    body: GuideNextStepRequest,
    settings: Settings = Depends(get_settings),
):
    session = session_store.get(body.session_id)
    if session is None:
        raise HTTPException(
            status_code=404,
            detail="Session not found or expired",
        )
    if not is_goal_complete(session.goal_text, body.dom_snapshot):
        budget_breaker.check_and_increment_llm(settings.DAILY_MAX_LLM_CALLS)
    step_resp, _ = await plan_next_step(
        session=session,
        trigger_event=body.trigger_event,
        last_clicked_text=body.last_clicked_text,
        snapshot=body.dom_snapshot,
        settings=settings,
        step_number=session.step_number + 1,
    )
    recorded_num = session_store.record_step(
        session.session_id,
        body.dom_snapshot.url,
        step_resp.target_id,
        step_resp.step_summary_en,
    )
    step_resp.step_number = recorded_num
    return step_resp
