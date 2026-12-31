"""Track FRA transitions for a single loaded configuration entry."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime
from itertools import zip_longest

from homeassistant.core import HomeAssistant

from .const import (
    EVENT_DIRECTION_CHANGED,
    EVENT_FORECAST_CHANGED,
    EVENT_NOISE_ENDED,
    EVENT_NOISE_STARTED,
    EVENT_NOISE_WARNING,
    EVENT_SOURCE_CHANGED,
)
from .entity import (
    first_forecast_slot,
    next_noise_slot,
    noise_warning,
    slot_start_datetime,
)
from .models import ForecastSlot, FraBetriebsrichtungData
from .parser import normalize_direction


def _summary_direction(data: FraBetriebsrichtungData) -> str | None:
    """Ignore publication timestamps and introductory text when comparing forecasts."""
    return None if data.forecast_slots else normalize_direction(data.forecast_summary)


def _continuous(data: FraBetriebsrichtungData) -> FraBetriebsrichtungData:
    """Compare phases independently of source sampling boundaries."""
    phases: list[ForecastSlot] = []
    for slot in data.forecast_slots:
        bounds = slot.bounds()
        if not bounds:
            continue
        if (
            phases
            and phases[-1].direction == slot.direction
            and phases[-1].bounds()[1] == bounds[0]
        ):
            phases[-1] = replace(phases[-1], end=slot.end, end_iso=slot.end_iso)
        else:
            phases.append(slot)
    return replace(data, forecast_slots=tuple(phases))


def _forecast_change(
    previous: FraBetriebsrichtungData,
    data: FraBetriebsrichtungData,
    now: datetime,
    noise: str,
) -> dict | None:
    """Compare remaining coverage at one instant, preserving original payloads."""
    instant = now.astimezone(UTC)
    old_noise = next_noise_slot(previous, noise, now)
    new_noise = next_noise_slot(data, noise, now)
    shift = {}
    if old_noise and new_noise:
        shift = {
            "old_start": old_noise.start_iso,
            "new_start": new_noise.start_iso,
            "shift_minutes": round(
                (
                    slot_start_datetime(new_noise) - slot_start_datetime(old_noise)
                ).total_seconds()
                / 60
            ),
        }

    def remaining(snapshot):
        for slot in snapshot.forecast_slots:
            if (bounds := slot.bounds()) and bounds[1] > instant:
                yield (max(instant, bounds[0]), bounds[1], slot.direction), slot

    # Collapse adjacent equal samples for comparison, but retain the first
    # changed source interval and the timestamp sensor's original semantics.
    if [key for key, _ in remaining(_continuous(previous))] == [
        key for key, _ in remaining(_continuous(data))
    ] and _summary_direction(previous) == _summary_direction(data):
        return None

    for old, new in zip_longest(remaining(previous), remaining(data)):
        if old and new and old[0] == new[0]:
            continue
        # A gap can open or close in the middle of otherwise identical slots.
        if old and new and old[1].direction != new[1].direction:
            if old[0][1] <= new[0][0]:
                new = None
            elif new[0][1] <= old[0][0]:
                old = None
        before = old[1].direction if old else None
        after = new[1].direction if new else None
        if not old:
            kind = "added"
        elif not new:
            kind = "removed"
        elif before != after:
            kind = "direction"
        else:
            kind = "timing"
        return {
            "change_type": kind,
            "first_changed_slot": (new or old)[1].as_dict(),
            "previous_direction": before,
            "new_direction": after,
            "affects_next_noise": old_noise != new_noise,
            **shift,
        }

    if _summary_direction(previous) != _summary_direction(data):
        return {
            "change_type": "summary",
            "first_changed_slot": None,
            "previous_direction": _summary_direction(previous),
            "new_direction": _summary_direction(data),
            "affects_next_noise": False,
        }
    return None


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
            if change := _forecast_change(previous, data, now, self._noise):
                self._fire(
                    EVENT_FORECAST_CHANGED,
                    {
                        **change,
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
