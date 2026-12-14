"""OpenRouter chat models with retry + fallback, plus a hook to swap in fakes for tests."""

from __future__ import annotations

from typing import Any, Callable, Optional, Sequence, TypeVar

from langchain_core.language_models import BaseChatModel
from langchain_core.runnables import Runnable
from langchain_openai import ChatOpenAI
from pydantic import BaseModel

from .config import get_settings

T = TypeVar("T", bound=BaseModel)

# Tests replace this with a callable (role) -> BaseChatModel. role is "primary" or "fallback".
_model_factory: Optional[Callable[[str], BaseChatModel]] = None


def set_model_factory(factory: Optional[Callable[[str], BaseChatModel]]) -> None:
    global _model_factory
    _model_factory = factory


class LLMNotConfigured(RuntimeError):
    pass


def _build(role: str, temperature: float) -> BaseChatModel:
    if _model_factory is not None:
        return _model_factory(role)
    s = get_settings()
    if not s.openrouter_api_key:
        raise LLMNotConfigured("OPENROUTER_API_KEY is not set")
    return ChatOpenAI(
        model=s.llm_model if role == "primary" else s.llm_fallback_model,
        api_key=s.openrouter_api_key,
        base_url=s.openrouter_base_url,
        temperature=temperature,
        timeout=s.llm_timeout_s,
        max_retries=1,
        default_headers={"X-Title": "Talent Market Scout"},
    )


def models_in_use() -> list[str]:
    if _model_factory is not None:
        return ["fake-primary", "fake-fallback"]
    s = get_settings()
    return [s.llm_model, s.llm_fallback_model]


def structured(schema: type[T], temperature: float = 0.0) -> Runnable[Any, T]:
    """Pydantic-validated output. Malformed output -> retry primary -> fall back to the second model."""

    def make(role: str) -> Runnable:
        return (
            _build(role, temperature)
            .with_structured_output(schema, method="function_calling")
            .with_retry(stop_after_attempt=2, wait_exponential_jitter=True)
        )

    return make("primary").with_fallbacks([make("fallback")])


def with_tools(tools: Sequence[Any], temperature: float = 0.0) -> Runnable:
    """Chat model with LangChain tools bound, with the same fallback strategy."""
    primary = _build("primary", temperature).bind_tools(tools)
    fallback = _build("fallback", temperature).bind_tools(tools)
    return primary.with_retry(stop_after_attempt=2).with_fallbacks([fallback])


def plain(temperature: float = 0.2) -> Runnable:
    return _build("primary", temperature).with_retry(stop_after_attempt=2).with_fallbacks(
        [_build("fallback", temperature)]
    )
