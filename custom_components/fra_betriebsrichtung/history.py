"""Bounded local history of source-confirmed FRA operating periods."""

from __future__ import annotations

import logging
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store

from .const import DIRECTION_OPTIONS, DOMAIN
from .models import FraBetriebsrichtungData

_LOGGER = logging.getLogger(__name__)
RETENTION = timedelta(days=7)


@dataclass(frozen=True)
class Observation:
    """One observed interval. Never extrapolate across an outage."""

    start: datetime
    end: datetime
    direction: str

    def as_dict(self) -> dict[str, str]:
        """Serialize for storage and dashboard use."""
        return {
            "start": self.start.isoformat(),
            "end": self.end.isoformat(),
            "direction": self.direction,
        }


def _instant(value: str | None) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        stamp = datetime.fromisoformat(value)
    except ValueError:
        return None
    return stamp.astimezone(UTC) if stamp.tzinfo else None


class DirectionHistory:
    """Keep only dated observations from this entry, independent of noise settings."""

    def __init__(self, hass: HomeAssistant, entry_id: str) -> None:
        self.store = Store(hass, 1, f"{DOMAIN}.{entry_id}.history", atomic_writes=True)
        self.periods: list[Observation] = []

    async def async_load(self) -> None:
        """Restore validated observations without replaying events."""
        try:
            records = await self.store.async_load()
        except (HomeAssistantError, OSError):
            _LOGGER.warning("Unable to load FRA history", exc_info=True)
            return
        if not isinstance(records, list):
            return
        for record in records:
            if not isinstance(record, dict):
                continue
            start = _instant(record.get("start"))
            end = _instant(record.get("end"))
            direction = record.get("direction")
            if (
                start
                and end
                and start < end
                and direction in DIRECTION_OPTIONS
                and (not self.periods or start >= self.periods[-1].end)
            ):
                self.periods.append(Observation(start, end, direction))

    def contradicts_history(self, data: FraBetriebsrichtungData) -> bool:
        """Reject reports that would erase the start of a newer direction."""
        start = _instant(data.current_since_start)
        return bool(
            start
            and data.current_direction
            and any(
                p.start >= start and p.direction != data.current_direction
                for p in self.periods
            )
        )

    async def async_record(
        self, data: FraBetriebsrichtungData, now: datetime
    ) -> tuple[Observation, ...]:
        """Newer reports supersede overlaps, leaving unobserved holes intact."""
        end = now.astimezone(UTC)
        cutoff = end - RETENTION
        start = _instant(data.current_since_start)
        direction = data.current_direction
        current = None
        if (
            start
            and start < end
            and direction in DIRECTION_OPTIONS
            and not self.contradicts_history(data)
        ):
            current = Observation(max(start, cutoff), end, direction)
        limit = current.start if current else end
        periods = [
            replace(p, start=max(p.start, cutoff), end=min(p.end, limit))
            for p in self.periods
            if p.end > cutoff and p.start < limit
        ]
        if current:
            if (
                periods
                and periods[-1].end == current.start
                and periods[-1].direction == current.direction
            ):
                current = replace(current, start=periods.pop().start)
            periods.append(current)
        if periods != self.periods:
            self.periods = periods
            try:
                await self.store.async_save([p.as_dict() for p in periods])
            except (HomeAssistantError, OSError):
                _LOGGER.warning("Unable to save FRA history", exc_info=True)
        return tuple(periods)
