"""
Generates structured, geologically grounded specimen info for the
predicted rock/mineral using Groq's API (Llama 3.3 70B).

Set your Groq API key as an environment variable before running:
    export GROQ_API_KEY="your-key-here"          (Mac/Linux)
    setx GROQ_API_KEY "your-key-here"             (Windows, new terminal after)
"""

import json
import os
import re
from functools import lru_cache

MODEL_NAME = "llama-3.3-70b-versatile"


def _get_groq_client():
    from groq import Groq

    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        return None
    return Groq(api_key=api_key)


def _escape(text: str) -> str:
    if not isinstance(text, str):
        return text
    return text.replace("<", "&lt;").replace(">", "&gt;")


def _fallback_info(predicted_name: str, category: str) -> dict:
    return {
        "type": category.capitalize(),
        "description": (
            "LLM explanation unavailable — set the GROQ_API_KEY environment "
            "variable on the server to enable this."
        ),
        "hardness": "—",
        "color": "—",
        "luster": "—",
        "formation": "—",
        "uses": [],
    }


def _extract_json(raw: str) -> dict:
    """Groq usually returns clean JSON in json_object mode, but this
    strips markdown code fences just in case the model wraps it."""
    cleaned = re.sub(r"^```(json)?|```$", "", raw.strip(), flags=re.MULTILINE).strip()
    return json.loads(cleaned)


@lru_cache(maxsize=256)
def get_specimen_info(predicted_name: str, category: str, other_candidates: tuple) -> dict:
    """
    Returns a dict with keys: type, description, hardness, color,
    luster, formation, uses (list of strings). Cached per
    (name, category, other_candidates) combo for the life of the process.
    """
    client = _get_groq_client()
    if client is None:
        return _fallback_info(predicted_name, category)

    confusable_note = (
        f" It was also weighed against {', '.join(other_candidates)} — "
        "briefly note what visually distinguishes it from those in the description, if relevant."
        if other_candidates
        else ""
    )

    prompt = f"""You are a geology field guide. A computer vision model identified an
uploaded {category} photo as "{predicted_name}".

Return ONLY a raw JSON object (no markdown, no code fences, no commentary) with exactly
these keys:

{{
  "type": "short classification, e.g. 'Igneous Rock' or 'Mineral — SiO2'",
  "description": "2-4 flowing sentences: what it is, key identifying visual features (color, texture, luster, crystal habit), and where/how it commonly forms.{confusable_note}",
  "hardness": "Mohs hardness value or range, e.g. '6-7'",
  "color": "typical color(s), short phrase",
  "luster": "luster type, e.g. 'Vitreous'",
  "formation": "short formation category, e.g. 'Intrusive igneous'",
  "uses": ["3 to 5 short common-use tags, each 1-3 words"]
}}

Keep the description conversational, accurate, and concise — it appears in a mobile-friendly app.
Do not start with "Great question" or similar filler. Output valid JSON only."""

    try:
        response = client.chat.completions.create(
            model=MODEL_NAME,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=500,
            temperature=0.5,
            response_format={"type": "json_object"},
        )
        data = _extract_json(response.choices[0].message.content)

        info = {
            "type": _escape(str(data.get("type", category.capitalize()))),
            "description": _escape(str(data.get("description", ""))),
            "hardness": _escape(str(data.get("hardness", "—"))),
            "color": _escape(str(data.get("color", "—"))),
            "luster": _escape(str(data.get("luster", "—"))),
            "formation": _escape(str(data.get("formation", "—"))),
            "uses": [_escape(str(u)) for u in data.get("uses", [])][:5],
        }
        return info
    except Exception as e:
        fallback = _fallback_info(predicted_name, category)
        fallback["description"] = (
            f"Could not reach the field guide right now ({type(e).__name__}). Try again in a moment."
        )
        return fallback
