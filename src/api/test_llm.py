"""Run with: python -m pytest src/api"""
import asyncio
from types import SimpleNamespace

import llm


def fake_client(text: str, calls: list):
    async def create(**kwargs):
        calls.append(kwargs)
        message = SimpleNamespace(content=text)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))


def test_strip_line_removes_numbering_and_quotes():
    assert llm._strip_line("1. The river does not push.", 7) == "The river does not push."
    assert llm._strip_line('10) "Who is asking?"', 10) == "Who is asking?"
    assert llm._strip_line("  Sit with the knot.  ", 7) == "Sit with the knot."


def test_normalize_ignores_case_and_punctuation():
    assert llm._normalize("  The Obstacle,  is the way! ") == "the obstacle is the way"


def test_generate_filters_repeats_and_caps_at_count(monkeypatch):
    calls = []
    raw = "\n".join(f"{i}. Phrase {'x' * i}" for i in range(1, 8)) + "\n8. Empty the cup."
    monkeypatch.setattr(llm, "get_client", lambda: fake_client(raw, calls))

    wisdoms = asyncio.run(llm.generate_wisdoms("stuck", ["empty the cup", "Phrase x"], fragments=["Be like water."]))

    assert wisdoms == [f"Phrase {'x' * i}" for i in range(2, 7)]
    system, user = calls[0]["messages"]
    assert '- "Be like water."' in system["content"]
    assert "- empty the cup" in user["content"]


def test_generate_without_fragments_leaves_prompt_plain(monkeypatch):
    calls = []
    monkeypatch.setattr(llm, "get_client", lambda: fake_client("1. Be water.", calls))
    asyncio.run(llm.generate_wisdoms("stuck", []))
    assert "INSPIRATION" not in calls[0]["messages"][0]["content"]
