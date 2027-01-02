"""Diagnostics support for FRA Betriebsrichtung."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant

from . import FraBetriebsrichtungConfigEntry
from .const import (
    CONF_EXTRA_WARNINGS,
    CONF_NOISE_DIRECTION,
    CONF_WARNING_MINUTES,
    DEFAULT_NOISE_DIRECTION,
    DEFAULT_WARNING_MINUTES,
    DOMAIN,
)
from .entity import health_attributes


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant,
    entry: FraBetriebsrichtungConfigEntry,
) -> dict[str, Any]:
    """Return diagnostics for a config entry."""
    coordinator = entry.runtime_data.coordinator
    data = coordinator.data
    warnings = (
        coordinator.events.all_warning_diagnostics
        if hasattr(coordinator, "events")
        else []
    )
    return {
        "domain": DOMAIN,
        "active_warning": warnings[0] if warnings else None,
        "active_warning_count": len(warnings),
        "active_warnings": warnings,
        "last_update_success": getattr(coordinator, "last_update_success", None),
        "options": {
            CONF_EXTRA_WARNINGS: entry.options.get(CONF_EXTRA_WARNINGS, []),
            CONF_NOISE_DIRECTION: entry.options.get(
                CONF_NOISE_DIRECTION,
                DEFAULT_NOISE_DIRECTION,
            ),
            CONF_WARNING_MINUTES: entry.options.get(
                CONF_WARNING_MINUTES,
                DEFAULT_WARNING_MINUTES,
            ),
        },
        "data": None
        if data is None
        else {
            **data.provenance,
            "matching_samples": data.verification[0],
            "verified_samples": data.verification[1],
            "current_direction": data.current_direction,
            "current_since_start": data.current_since_start,
            "current_duration_minutes": data.current_duration_minutes,
            "forecast_summary": data.forecast_summary,
            "forecast_slots": [slot.as_dict() for slot in data.forecast_slots],
            "source": data.source,
            "last_update": data.last_update,
            **health_attributes(data, include_empty_errors=True),
        },
    }
