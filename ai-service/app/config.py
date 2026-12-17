"""Settings from environment variables (see .env.example). Nothing here is secret by default."""
import os
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Reads KEY=VALUE lines from ai-service/.env if it exists (no extra package needed)."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv(ROOT / ".env")


@dataclass(frozen=True)
class Settings:
    service_token: str
    data_dir: Path
    llm_provider: str  # none | anthropic | openai | ollama
    llm_model: str
    llm_api_key: str
    llm_base_url: str
    llm_timeout_s: float
    min_score: float  # retrieval scores below this abstain
    top_k: int
    env: str


def load_settings() -> Settings:
    env = os.getenv("APP_ENV", "development")
    token = os.getenv("AI_SERVICE_TOKEN", "")
    if not token:
        if env == "production":
            raise RuntimeError("AI_SERVICE_TOKEN must be set in production.")
        token = "dev-only-ai-token-change-me"
    if env == "production" and len(token) < 32:
        raise RuntimeError("AI_SERVICE_TOKEN must be at least 32 characters in production.")
    data_dir = Path(os.getenv("AI_DATA_DIR", str(ROOT / "data"))).resolve()
    data_dir.mkdir(parents=True, exist_ok=True)
    provider = os.getenv("LLM_PROVIDER", "none").strip().lower()
    if provider not in {"none", "anthropic", "openai", "ollama"}:
        raise RuntimeError(f"Unknown LLM_PROVIDER '{provider}'. Use none, anthropic, openai or ollama.")
    defaults = {"anthropic": "https://api.anthropic.com", "openai": "https://api.openai.com", "ollama": "http://127.0.0.1:11434", "none": ""}
    return Settings(
        service_token=token,
        data_dir=data_dir,
        llm_provider=provider,
        llm_model=os.getenv("LLM_MODEL", "").strip(),
        llm_api_key=os.getenv("LLM_API_KEY", "").strip(),
        llm_base_url=os.getenv("LLM_BASE_URL", defaults[provider]).rstrip("/"),
        llm_timeout_s=float(os.getenv("LLM_TIMEOUT_S", "18")),
        min_score=float(os.getenv("RETRIEVAL_MIN_SCORE", "1.2")),
        top_k=int(os.getenv("RETRIEVAL_TOP_K", "6")),
        env=env,
    )
