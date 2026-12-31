"""Track FRA transitions for a single loaded configuration entry."""

from __future__ import annotations

from datetime import datetime

from homeassistant.core import HomeAssistant

from .const import (
    EVENT_DIRECTION_CHANGED,
    EVENT_FORECAST_CHANGED,
    EVENT_NOISE_ENDED,
    EVENT_NOISE_STARTED,
    EVENT_NOISE_WARNING,
    EVENT_SOURCE_CHANGED,
)
from .entity import first_forecast_slot, noise_warning, slot_start_datetime
from .models import FraBetriebsrichtungData
from .parser import normalize_direction


def _summary_direction(data: FraBetriebsrichtungData) -> str | None:
    """Ignore publication timestamps and introductory text when comparing forecasts."""
    return None if data.forecast_slots else normalize_direction(data.forecast_summary)


class FraEvents:
    """Keep confirmed observations separate from forecast-only updates."""

    def __init__(
        self, hass: HomeAssistant, noise_direction: str, warning_minutes: int
    ) -> None:
        self._fire = hass.bus.async_fire
        self._noise = noise_direction
        self._minutes = warning_minutes
        self._confirmed: str | None = None
        self._warned: set[datetime] = set()

    def update(
        self,
        previous: FraBetriebsrichtungData | None,
        data: FraBetriebsrichtungData,
        now: datetime,
    ) -> None:
        """Compare successful polls, keeping the old direction across gaps."""
        old = self._confirmed
        current = data.current_direction
        if current is not None:
            self._confirmed = current
            if old is not None and old != current:
                slot = first_forecast_slot(data, now)
                active = current == self._noise
                payload = {
                    "old_direction": old,
                    "new_direction": current,
                    "noise_direction": self._noise,
                    "noise_active": active,
                    "source": data.source,
                    "last_update": data.last_update,
                    "next_slot": slot.as_dict() if slot else None,
                }
                self._fire(EVENT_DIRECTION_CHANGED, payload)
                self._fire(
                    EVENT_NOISE_STARTED if active else EVENT_NOISE_ENDED, dict(payload)
                )

        if previous is not None:
            if previous.source != data.source:
                self._fire(
                    EVENT_SOURCE_CHANGED,
                    {
                        "old_source": previous.source,
                        "new_source": data.source,
                        "fallback_used": data.fallback_used,
                        "last_update": data.last_update,
                    },
                )
            if previous.forecast_slots != data.forecast_slots or _summary_direction(
                previous
            ) != _summary_direction(data):
                self._fire(
                    EVENT_FORECAST_CHANGED,
                    {
                        "old_slots": [
                            slot.as_dict() for slot in previous.forecast_slots
                        ],
                        "new_slots": [slot.as_dict() for slot in data.forecast_slots],
                        "old_summary_direction": _summary_direction(previous),
                        "new_summary_direction": _summary_direction(data),
                        "source": data.source,
                        "last_update": data.last_update,
                    },
                )

        self.check_warning(data, now, initial=previous is None)

    def check_warning(
        self, data: FraBetriebsrichtungData, now: datetime, *, initial: bool = False
    ) -> None:
        """Warn once per start, even if a forecast disappears and returns."""
        self._warned = {start for start in self._warned if start >= now}
        warning = noise_warning(data, self._noise, self._minutes, now)
        if warning is None:
            return
        slot, minutes = warning
        start = slot_start_datetime(slot)
        if start is None or start in self._warned:
            return
        self._warned.add(start)
        if initial:
            return
        self._fire(
            EVENT_NOISE_WARNING,
            {
                "current_direction": data.current_direction,
                "noise_direction": self._noise,
                "warning_minutes": self._minutes,
                "starts_in_minutes": minutes,
                "next_slot": slot.as_dict(),
                "source": data.source,
                "last_update": data.last_update,
            },
        )
