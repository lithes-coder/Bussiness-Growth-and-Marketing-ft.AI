"""Template-based follow-up drafts, with no external language model.

Templates are selected by score band, channel and (where useful) status. Slots
are filled safely so a draft never contains a raw ``{placeholder}``.
"""

from __future__ import annotations

from leadpilot.config import HOT_THRESHOLD, WARM_THRESHOLD

_SOURCE_PHRASES: dict[str, str] = {
    "referral": "you came in through a referral",
    "whatsapp": "you reached out on WhatsApp",
    "indiamart": "you found us on IndiaMART",
    "instagram": "you found us on Instagram",
    "cold_call": "we connected on a cold call",
}

# 8 templates: WhatsApp and email for each band, plus status-specific variants.
TEMPLATES: tuple[dict[str, str], ...] = (
    {
        "band": "hot",
        "channel": "whatsapp",
        "status": "interested",
        "text": (
            "Hi {first_name}, great to hear you are interested. Since {source_phrase}, "
            "I have kept a slot free for you. Can we do a 20 minute call this week to "
            "lock the plan and pricing? Tell me a time that suits you."
        ),
    },
    {
        "band": "hot",
        "channel": "whatsapp",
        "status": "any",
        "text": (
            "Hi {first_name}, thank you for the interest you showed when {source_phrase}. "
            "You are a strong fit for what we do. Can we speak for 20 minutes this week? "
            "I will keep the slot ready for you."
        ),
    },
    {
        "band": "hot",
        "channel": "email",
        "status": "interested",
        "text": (
            "Dear {first_name},\n\nThank you for your interest. Since {source_phrase}, "
            "I have reviewed what your team needs. I would like to propose a 30 minute "
            "call this week to confirm the plan, the timeline and the pricing.\n\n"
            "Please share two times that work for you.\n\nBest regards,"
        ),
    },
    {
        "band": "hot",
        "channel": "email",
        "status": "any",
        "text": (
            "Dear {first_name},\n\nThank you for your interest when {source_phrase}. "
            "Based on what we know so far, we can help your team. I would like to "
            "schedule a 30 minute call this week to walk you through the next steps "
            "and the pricing.\n\nKindly share a convenient time.\n\nBest regards,"
        ),
    },
    {
        "band": "warm",
        "channel": "whatsapp",
        "status": "any",
        "text": (
            "Hi {first_name}, it has been {days} since we last spoke. Would a short "
            "15 minute call or a quick demo help you decide? I can work around your "
            "schedule, including evenings."
        ),
    },
    {
        "band": "warm",
        "channel": "whatsapp",
        "status": "contacted",
        "text": (
            "Hi {first_name}, following up on our last chat. It has been {days} since "
            "we spoke. I can show you a 10 minute demo this week so you can see if it "
            "fits your team. Would that be useful?"
        ),
    },
    {
        "band": "warm",
        "channel": "email",
        "status": "any",
        "text": (
            "Dear {first_name},\n\nIt has been {days} since we last spoke about your "
            "requirements. If it is helpful, I can arrange a short call or a demo this "
            "week. There is no obligation, and we can keep it to 15 minutes.\n\n"
            "Please let me know what time suits you.\n\nBest regards,"
        ),
    },
    {
        "band": "cold",
        "channel": "whatsapp",
        "status": "any",
        "text": (
            "Hi {first_name}, no pressure at all. Just checking if this is still on "
            "your list. If the timing is better later, tell me and I will follow up "
            "then. Happy to share a short overview whenever you want it."
        ),
    },
    {
        "band": "cold",
        "channel": "email",
        "status": "any",
        "text": (
            "Dear {first_name},\n\nI am writing a short note in case your plans change. "
            "If the timing is better in the coming months, I would be glad to share a "
            "brief overview. There is no pressure to reply.\n\nBest regards,"
        ),
    },
)


def band_for_score(score: int) -> str:
    """Return the score band name for a 0 to 100 score."""
    if score >= HOT_THRESHOLD:
        return "hot"
    if score >= WARM_THRESHOLD:
        return "warm"
    return "cold"


def draft_message(lead: dict, score: int, channel: str = "whatsapp") -> str:
    """Draft a follow-up message from templates.

    Args:
        lead: Raw lead dict. Only ``name``, ``source``, ``status`` and
            ``days_since_contact`` are used.
        score: Lead score from 0 to 100.
        channel: ``whatsapp`` or ``email``.

    Returns:
        A filled message string with no unfilled placeholders.

    Raises:
        ValueError: If the channel is unknown.
    """
    channel_key = str(channel or "whatsapp").strip().lower()
    if channel_key not in {"whatsapp", "email"}:
        raise ValueError("channel must be 'whatsapp' or 'email'")

    band = band_for_score(int(score))
    status = str(lead.get("status") or "new").strip().lower()
    template = _pick_template(band, channel_key, status)

    values = {
        "first_name": _first_name(lead.get("name")),
        "source_phrase": _source_phrase(lead.get("source")),
        "days": _days_slot(lead.get("days_since_contact")),
    }
    return template.format(**values)


def _pick_template(band: str, channel: str, status: str) -> str:
    """Choose the most specific template for the band, channel and status."""
    candidates = [t for t in TEMPLATES if t["band"] == band and t["channel"] == channel]
    for template in candidates:
        if template["status"] == status:
            return template["text"]
    for template in candidates:
        if template["status"] == "any":
            return template["text"]
    return candidates[0]["text"] if candidates else TEMPLATES[0]["text"]


def _first_name(name: object) -> str:
    """Return the first word of the name, or ``there`` when empty."""
    text = str(name or "").strip()
    return text.split()[0] if text else "there"


def _source_phrase(source: object) -> str:
    """Return a clause about how the lead arrived."""
    return _SOURCE_PHRASES.get(str(source or "").strip().lower(), "you contacted us")


def _days_slot(days: object) -> str:
    """Return a readable time phrase for the ``{days}`` slot."""
    try:
        number = abs(int(float(days)))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        number = 0
    if number == 0:
        return "less than a day"
    if number == 1:
        return "1 day"
    return f"{number} days"
