# ruff: noqa: I001  (the .env must load before llm and database read it at import)
import logging
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

import openai
from sanic import Sanic, json as sanic_json
from sanic.request import Request
from sanic.response import JSONResponse
from sanic_cors import CORS

from database import init_db, log_generation
from llm import generate_wisdoms
from ratelimit import RateLimiter

logger = logging.getLogger("epoche")

# development: no limits (you pay for your own clicks)
# production: per-IP and global daily limits, serves the built frontend
ENV = os.getenv("EPOCHE_ENV", "development").lower()
IS_PROD = ENV == "production"

app = Sanic("epoche")

# Behind a reverse proxy (Caddy/nginx) trust its X-Forwarded-For so limits apply per client
app.config.PROXIES_COUNT = int(os.getenv("PROXIES_COUNT", "1" if IS_PROD else "0"))

limiter = RateLimiter(
    per_minute=int(os.getenv("RATE_LIMIT_PER_MINUTE", "6")),
    per_day=int(os.getenv("RATE_LIMIT_PER_DAY", "60")),
    global_per_day=int(os.getenv("GLOBAL_DAILY_LIMIT", "2000")),
) if IS_PROD else None

# The frontend uses relative /api URLs (Vite proxy in dev, same origin in prod),
# so CORS only matters if you host the frontend elsewhere
cors_origins = [o for o in os.getenv("CORS_ORIGINS", "").split(",") if o]
if cors_origins:
    CORS(app, origins=cors_origins)


@app.before_server_start
async def setup_db(app: Sanic) -> None:
    await init_db()
    logger.info("epoche running in %s mode%s", ENV, " (rate limited)" if limiter else "")


MAX_SITUATION = 280
MAX_PREVIOUS = 50
MAX_FRAGMENTS = 5
MAX_FRAGMENT_CHARS = 2000
MIN_TEMP, MAX_TEMP = 0.3, 1.3


def _strings(value: object, limit: int) -> list[str]:
    """A JSON array of strings from untrusted input; anything else is dropped."""
    if not isinstance(value, list):
        return []
    return [v for v in value if isinstance(v, str) and v.strip()][:limit]


@app.post("/api/generate")
async def generate(request: Request) -> JSONResponse:
    """Generate up to five oblique phrases for a situation."""
    data = request.json if isinstance(request.json, dict) else {}

    situation = data.get("situation")
    if not isinstance(situation, str) or not situation.strip():
        return sanic_json({"error": "Situation is required"}, status=400)
    situation = situation.strip()
    if len(situation) > MAX_SITUATION:
        return sanic_json({"error": f"Situation must be {MAX_SITUATION} characters or less"}, status=400)

    temperature = data.get("temperature", 0.7)
    if isinstance(temperature, bool) or not isinstance(temperature, (int, float)):
        return sanic_json({"error": "Temperature must be a number"}, status=400)
    temperature = max(MIN_TEMP, min(MAX_TEMP, float(temperature)))

    if limiter:
        retry_after = limiter.check(request.remote_addr or request.ip)
        if retry_after:
            return sanic_json(
                {"error": "The oracle needs silence. Try again later.", "retry_after": retry_after},
                status=429,
                headers={"Retry-After": str(retry_after)},
            )

    previous_wisdoms = _strings(data.get("previous_wisdoms"), 10_000)[-MAX_PREVIOUS:]
    # The browser picks the fragments (library + the user's reservoir) and sends only those
    fragments = [f[:MAX_FRAGMENT_CHARS] for f in _strings(data.get("fragments"), MAX_FRAGMENTS)]

    try:
        wisdoms = await generate_wisdoms(
            situation=situation,
            previous_wisdoms=previous_wisdoms,
            temperature=temperature,
            fragments=fragments,
        )
    except Exception as e:
        # Log details server-side; in production don't leak provider errors to clients
        logger.exception("Generation failed")
        message = "The oracle is silent. Try again." if IS_PROD else describe_error(e)
        return sanic_json({"error": message}, status=500)

    try:
        await log_generation(situation, temperature, fragments, wisdoms)
    except Exception:
        logger.exception("Usage log failed")  # never costs the user their answer

    return sanic_json({"wisdoms": wisdoms})


def describe_error(e: Exception) -> str:
    """Development-only: say what actually went wrong and how to fix it."""
    if isinstance(e, openai.AuthenticationError) or (
        isinstance(e, openai.OpenAIError) and "api_key" in str(e)
    ):
        return "[dev] LLM authentication failed: check OPENAI_API_KEY in src/api/.env, then restart the API"
    if isinstance(e, openai.RateLimitError):
        return "[dev] OpenAI rate limit or quota exceeded: check billing/limits on your OpenAI account"
    if isinstance(e, openai.NotFoundError):
        return f"[dev] OpenAI model not found: check OPENAI_MODEL ({e})"
    if isinstance(e, openai.APIConnectionError):
        return "[dev] Could not reach OpenAI: network or proxy problem"
    return f"[dev] {type(e).__name__}: {e}"


@app.get("/api/health")
async def health(request: Request) -> JSONResponse:
    """Health check endpoint."""
    return sanic_json({"status": "ok", "env": ENV})


# In production, serve the built frontend (npm run build) from the same process
DIST = Path(__file__).resolve().parents[2] / "dist"
if IS_PROD and DIST.is_dir():
    # index.html, the library files and /assets; /api routes above take precedence
    app.static("/", DIST, index="index.html", name="site")


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    debug = os.getenv("DEBUG", "false").lower() == "true" and not IS_PROD

    app.run(
        host=os.getenv("HOST", "127.0.0.1" if IS_PROD else "0.0.0.0"),
        port=port,
        debug=debug,
        auto_reload=debug,
        single_process=True,  # keeps the in-memory rate limiter consistent
    )
