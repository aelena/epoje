import os

from openai import AsyncOpenAI

MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
_client: AsyncOpenAI | None = None


def get_client() -> AsyncOpenAI:
    """Create the client lazily so the server can start without a key."""
    global _client
    if _client is None:
        _client = AsyncOpenAI(api_key=os.getenv("OPENAI_API_KEY"))
    return _client


# The browser-only (BYOK) build keeps its own copy of the prompt and parsing in
# src/app/oracle/prompt.ts: change both together.
# i18n (future): an ES variant is planned; see "Roadmap: Spanish" in README.md
SYSTEM_PROMPT = """You are a minimalist philosophical oracle. Your purpose is to offer unexpected angles, intellectual provocations, and reframes based on classical philosophy, Stoicism, Taoism, Zen Buddhism, and Socratic thought.

STRICT RULES:
- Each perspective is ONE short phrase (maximum 15 words)
- Do NOT explain, contextualize, or give direct advice
- Be cryptic but profound, like a koan or Stoic aphorism
- Never use modern motivational clichés
- Draw inspiration from: Marcus Aurelius, Epictetus, Seneca, Lao Tzu, Heraclitus, Socrates, the Stoics, the Tao Te Ching
- The phrase must provoke reflection, not provide answers
- Vary your tone: sometimes imperative, sometimes interrogative, sometimes paradoxical
- NEVER repeat or paraphrase previous phrases

Given the user's problem or situation, generate oblique perspectives that invite seeing from another angle."""

FRAGMENTS_ADDENDUM = """

INSPIRATION:
Let the following fragments subtly influence your response, finding unexpected connections between them and the user's situation. Do not quote them directly, but allow their spirit to inform your oblique perspectives.

"""

FRAGMENT_MAX_CHARS = 300
AVOID_LIST_SIZE = 30  # ~6 batches in the prompt; older phrases are still filtered in code
EXTRA_CANDIDATES = 2  # ask for a few more so filtering repeats still leaves `count`


def _normalize(text: str) -> str:
    return " ".join("".join(c for c in text.lower() if c.isalnum() or c.isspace()).split())


def _strip_line(line: str, max_number: int) -> str:
    """Remove numbering like "1.", "1)", "1:" and wrapping quotes."""
    line = line.strip()
    for i in range(max_number, 0, -1):  # longest first so "10." isn't read as "1"
        for sep in (".", ")", ":"):
            prefix = f"{i}{sep}"
            if line.startswith(prefix):
                line = line[len(prefix):].strip()
                break
        else:
            continue
        break

    for open_q, close_q in (('"', '"'), ("«", "»"), ("“", "”")):
        if line.startswith(open_q) and line.endswith(close_q):
            line = line[len(open_q):-len(close_q)]
    return line.strip()


async def generate_wisdoms(
    situation: str,
    previous_wisdoms: list[str],
    temperature: float = 0.7,
    fragments: list[str] | None = None,
    count: int = 5,
) -> list[str]:
    """Generate up to `count` oblique phrases, never repeating previous ones.

    `fragments` are passages the browser chose as inspiration (from the built-in
    library and the user's reservoir); see src/app/oracle/sources.ts.
    """
    system_prompt = SYSTEM_PROMPT
    if fragments:
        system_prompt += FRAGMENTS_ADDENDUM + "\n".join(
            f'- "{f[:FRAGMENT_MAX_CHARS]}{"..." if len(f) > FRAGMENT_MAX_CHARS else ""}"'
            for f in fragments
        )

    user_message = f"Situation: {situation}"

    if previous_wisdoms:
        avoid_list = "\n".join(f"- {w}" for w in previous_wisdoms[-AVOID_LIST_SIZE:])
        user_message += f"\n\nPrevious phrases (do NOT repeat or paraphrase):\n{avoid_list}"

    requested = count + EXTRA_CANDIDATES
    user_message += f"\n\nGenerate {requested} different oblique perspectives, each on its own line. Number them 1-{requested}."

    response = await get_client().chat.completions.create(
        model=MODEL,
        max_tokens=500,
        temperature=temperature,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message},
        ],
    )

    raw_text = (response.choices[0].message.content or "").strip()

    # Drop anything already seen this session (the model doesn't always obey)
    # and duplicates within the batch. Never pad with repeats.
    seen = {_normalize(w) for w in previous_wisdoms}
    wisdoms = []
    for line in raw_text.split("\n"):
        line = _strip_line(line, requested)
        key = _normalize(line)
        if key and key not in seen:
            seen.add(key)
            wisdoms.append(line)

    if not wisdoms:
        raise RuntimeError("Model returned only repeated phrases")

    return wisdoms[:count]
