"""Anonymous usage log: one row per generation, to tune the prompt over time.

No accounts, no IPs, no session ids. It does keep the situation text, so tell
your users, or set DATABASE_PATH to an empty value to switch the log off.
"""
import json
import os
from datetime import datetime, timezone

import aiosqlite

DATABASE_PATH = os.getenv("DATABASE_PATH", "./oblique.db")


async def init_db() -> None:
    if not DATABASE_PATH:
        return
    async with aiosqlite.connect(DATABASE_PATH) as db:
        await db.execute("""
            CREATE TABLE IF NOT EXISTS generations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                situation TEXT NOT NULL,
                temperature REAL NOT NULL,
                fragments JSON NOT NULL,
                wisdoms JSON NOT NULL
            )
        """)
        await db.commit()


async def log_generation(
    situation: str, temperature: float, fragments: list[str], wisdoms: list[str]
) -> None:
    if not DATABASE_PATH:
        return
    async with aiosqlite.connect(DATABASE_PATH) as db:
        await db.execute(
            "INSERT INTO generations (timestamp, situation, temperature, fragments, wisdoms) VALUES (?, ?, ?, ?, ?)",
            (
                datetime.now(timezone.utc).isoformat(),
                situation,
                temperature,
                json.dumps(fragments),
                json.dumps(wisdoms),
            ),
        )
        await db.commit()
