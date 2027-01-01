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

    _anchor: tuple[str, datetime, datetime] | None = None
    _saved_anchor = None

    def __init__(self, hass: HomeAssistant, entry_id: str) -> None:
        self.store = Store(hass, 1, f"{DOMAIN}.{entry_id}.history", atomic_writes=True)
        self.periods: list[Observation] = []
        self._pending: tuple[str, datetime, datetime] | None = None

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
            if record.get("protected") is True:
                original = _instant(record.get("since"))
                safe = _instant(record.get("safe"))
                if (
                    original
                    and safe
                    and original < safe
                    and record.get("direction") in DIRECTION_OPTIONS
                ):
                    self._anchor = self._saved_anchor = (
                        record["direction"],
                        original,
                        safe,
                    )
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
        """Reject even partial overlaps with confirmed opposing observations."""
        start = _instant(data.current_since_start)
        return bool(
            start
            and data.current_direction
            and any(
                p.end > start and p.direction != data.current_direction
                for p in self.periods
            )
        )

    def clear_pending(self) -> None:
        """Never corroborate a disputed observation across a source outage."""
        self._pending = None

    def reconcile(
        self, data: FraBetriebsrichtungData, now: datetime
    ) -> FraBetriebsrichtungData:
        """Quarantine conflicts, accepting only newly observed time after corroboration."""
        direction = data.current_direction
        start = _instant(data.current_since_start)
        if (
            self._anchor
            and self._anchor[0] == direction
            and start
            and start <= self._anchor[2]
        ):
            # A correction before the first safe observation is still the
            # protected phase, even once the opposing period has expired.
            self._pending = None
            safe = self._anchor[2]
            return replace(
                data,
                current_since_start=safe.isoformat(),
                current_duration_minutes=max(
                    0, int((now.astimezone(UTC) - safe).total_seconds() / 60)
                ),
            )
        if not self.contradicts_history(data):
            # A later timestamp within the same observed period can itself
            # be corrected again. Only release the floor for a new phase.
            if (
                start
                and direction
                and self._anchor
                and (
                    direction != self._anchor[0]
                    or not self.periods
                    or start > self.periods[-1].end
                )
            ):
                self._anchor = None
            self._pending = None
            return data
        assert start and direction
        latest = self.periods[-1]
        stamp = now.astimezone(UTC)
        if latest.direction == direction:
            # A previously corroborated direction can extend its safe interval.
            safe = latest.start
        elif (
            self._pending
            and self._pending[:2] == (direction, start)
            and self._pending[2] < stamp
            and start > latest.start
        ):
            safe = self._pending[2]
        else:
            self._pending = (direction, start, stamp)
            return replace(
                data,
                current_direction=None,
                current_label=None,
                current_since_start=None,
                current_duration_minutes=None,
            )
        self._pending = None
        self._anchor = (direction, start, safe)
        return replace(
            data,
            current_since_start=safe.isoformat(),
            current_duration_minutes=max(0, int((stamp - safe).total_seconds() / 60)),
        )

    async def async_record(
        self, data: FraBetriebsrichtungData, now: datetime
    ) -> tuple[Observation, ...]:
        """Merge compatible observations without filling unobserved gaps."""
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
        if periods != self.periods or self._anchor != self._saved_anchor:
            self.periods = periods
            try:
                rows = [p.as_dict() for p in periods]
                if self._anchor:
                    direction, original, safe = self._anchor
                    rows.append(
                        {
                            "protected": True,
                            "direction": direction,
                            "since": original.isoformat(),
                            "safe": safe.isoformat(),
                        }
                    )
                await self.store.async_save(rows)
                self._saved_anchor = self._anchor
            except (HomeAssistantError, OSError):
                _LOGGER.warning("Unable to save FRA history", exc_info=True)
        return tuple(periods)
