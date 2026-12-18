"""Optional language-model step. Provider-neutral: Anthropic, OpenAI-compatible or a local Ollama,
all over plain HTTP. With LLM_PROVIDER=none (the default) the service answers with the composer only."""
import json
import time
from dataclasses import dataclass
from html import escape
from pathlib import Path

import httpx

PROMPT_VERSION = "assistant_v1"
PROMPT = (Path(__file__).resolve().parent.parent / "prompts" / f"{PROMPT_VERSION}.md").read_text(encoding="utf-8")


@dataclass
class LlmResult:
    text: str
    tokens_in: int | None
    tokens_out: int | None
    latency_ms: int


class LlmError(RuntimeError):
    pass


def build_user_message(question: str, passages: list[dict], fund_data: dict | None, portfolio: dict | None, history: list[dict]) -> str:
    """Untrusted material goes inside delimited tags, never into the instructions."""
    parts = ["<documents>"]
    for p in passages:
        parts.append(
            f'<passage id="S{p["n"]}" title="{escape(p["title"])}" page="{p["page"]}" published="{escape(p.get("published") or "not stated")}">\n'
            f"{escape(p['text'])}\n</passage>"
        )
    parts.append("</documents>")
    if fund_data:
        parts.append(f'<fund_data id="D1" as_of="{escape(str(fund_data.get("asOf")))}">\n{escape(json.dumps(fund_data, ensure_ascii=False))}\n</fund_data>')
    if portfolio:
        parts.append(f'<portfolio id="P1" as_of="{escape(str(portfolio.get("asOf")))}">\n{escape(json.dumps(portfolio, ensure_ascii=False))}\n</portfolio>')
    if history:
        turns = "\n".join(f"{h['role']}: {escape(h['text'][:600])}" for h in history[-4:])
        parts.append(f"<conversation_so_far>\n{turns}\n</conversation_so_far>")
    parts.append(f"<question>\n{escape(question)}\n</question>")
    return "\n".join(parts)


class LlmClient:
    def __init__(self, provider: str, model: str, api_key: str, base_url: str, timeout_s: float, transport: httpx.BaseTransport | None = None):
        if provider != "none" and not model:
            raise RuntimeError("Set LLM_MODEL to the model name your provider offers.")
        if provider in ("anthropic", "openai") and not api_key:
            raise RuntimeError(f"Set LLM_API_KEY for the {provider} provider.")
        self.provider, self.model, self.api_key, self.base_url = provider, model, api_key, base_url
        self.http = httpx.Client(timeout=timeout_s, transport=transport)

    @property
    def enabled(self) -> bool:
        return self.provider != "none"

    def complete(self, user_message: str, max_tokens: int = 800) -> LlmResult:
        started = time.monotonic()
        try:
            if self.provider == "anthropic":
                r = self.http.post(
                    f"{self.base_url}/v1/messages",
                    headers={"x-api-key": self.api_key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
                    json={"model": self.model, "max_tokens": max_tokens, "temperature": 0.2, "system": PROMPT, "messages": [{"role": "user", "content": user_message}]},
                )
                r.raise_for_status()
                body = r.json()
                text = "".join(b.get("text", "") for b in body.get("content", []) if b.get("type") == "text")
                usage = body.get("usage", {})
                tin, tout = usage.get("input_tokens"), usage.get("output_tokens")
            elif self.provider == "openai":
                r = self.http.post(
                    f"{self.base_url}/v1/chat/completions",
                    headers={"authorization": f"Bearer {self.api_key}"},
                    json={"model": self.model, "max_tokens": max_tokens, "temperature": 0.2, "messages": [{"role": "system", "content": PROMPT}, {"role": "user", "content": user_message}]},
                )
                r.raise_for_status()
                body = r.json()
                text = body["choices"][0]["message"]["content"] or ""
                usage = body.get("usage", {})
                tin, tout = usage.get("prompt_tokens"), usage.get("completion_tokens")
            elif self.provider == "ollama":
                r = self.http.post(
                    f"{self.base_url}/api/chat",
                    json={"model": self.model, "stream": False, "options": {"temperature": 0.2}, "messages": [{"role": "system", "content": PROMPT}, {"role": "user", "content": user_message}]},
                )
                r.raise_for_status()
                body = r.json()
                text = body.get("message", {}).get("content", "")
                tin, tout = body.get("prompt_eval_count"), body.get("eval_count")
            else:
                raise LlmError("No language model is configured.")
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise LlmError(f"{self.provider} call failed: {type(exc).__name__}") from exc
        if not text.strip():
            raise LlmError(f"{self.provider} returned an empty answer")
        return LlmResult(text=text.strip(), tokens_in=tin, tokens_out=tout, latency_ms=int((time.monotonic() - started) * 1000))
