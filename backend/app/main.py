from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from app.config import Settings, get_settings
from app.guardrails import DailyCapReachedError, budget_breaker, limiter
from app.routers import guide, health, session, stt, tts

settings = get_settings()

app = FastAPI(title="Saarthi Voice Guide API", version="1.0.0")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

async def daily_cap_handler(request: Request, exc: DailyCapReachedError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"error": "daily_demo_cap_reached"})

app.add_exception_handler(DailyCapReachedError, daily_cap_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ALLOW_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-TTS-Model", "X-TTS-Fallback"],
)

app.include_router(health.router, prefix="/api/v1")
app.include_router(session.router, prefix="/api/v1")
app.include_router(stt.router, prefix="/api/v1")
app.include_router(guide.router, prefix="/api/v1")
app.include_router(tts.router, prefix="/api/v1")
