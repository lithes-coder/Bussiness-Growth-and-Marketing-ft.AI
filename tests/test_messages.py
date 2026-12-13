"""Tests for template-based follow-up messages."""

from __future__ import annotations

import re

import pytest

from leadpilot.messages import TEMPLATES, draft_message


def _lead(**overrides) -> dict:
    """Return a raw lead dict for drafting."""
    lead = {
        "name": "Ananya Patel",
        "source": "whatsapp",
        "company_size": 30,
        "days_since_contact": 4,
        "touchpoints": 2,
        "asked_pricing": True,
        "budget_mentioned": False,
        "status": "new",
    }
    lead.update(overrides)
    return lead


def test_at_least_six_templates() -> None:
    """The module ships at least six templates."""
    assert len(TEMPLATES) >= 6


def test_bands_choose_different_templates() -> None:
    """Hot, warm and cold bands pick different text."""
    hot = draft_message(_lead(), 85, "whatsapp")
    warm = draft_message(_lead(), 55, "whatsapp")
    cold = draft_message(_lead(), 20, "whatsapp")
    assert len({hot, warm, cold}) == 3
    assert "Ananya" in hot
    assert "Ananya" in warm
    assert "Ananya" in cold


def test_channels_choose_different_templates() -> None:
    """WhatsApp and email drafts differ for the same lead and band."""
    whatsapp = draft_message(_lead(), 80, "whatsapp")
    email = draft_message(_lead(), 80, "email")
    assert whatsapp != email
    assert "Dear" in email


def test_empty_name_falls_back_to_there() -> None:
    """A missing name becomes 'there'."""
    message = draft_message(_lead(name=""), 50)
    assert "there" in message
    assert "{" not in message


def test_no_placeholder_left_in_any_template() -> None:
    """Every template renders fully with no brace placeholders left."""
    pattern = re.compile(r"\{[a-z_]+\}")
    for score in (90, 50, 10):
        for channel in ("whatsapp", "email"):
            message = draft_message(_lead(), score, channel)
            assert not pattern.search(message), message


def test_unknown_channel_raises() -> None:
    """An unsupported channel is rejected clearly."""
    with pytest.raises(ValueError):
        draft_message(_lead(), 50, "sms")
