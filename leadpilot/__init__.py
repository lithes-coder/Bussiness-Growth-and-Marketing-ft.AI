"""LeadPilot: lead scoring and follow-up drafting for small businesses.

The package holds all model, data, explanation and persistence logic. The
Streamlit UI in ``app.py`` only calls these public functions.
"""

from leadpilot.config import APP_NAME

__all__ = ["APP_NAME"]
