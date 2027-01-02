"""Data models for FRA Betriebsrichtung."""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from functools import cached_property
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .history import Observation


@dataclass(frozen=True)
class ForecastSlot:
    """A normalized forecast period."""

    start: str
    end: str
    direction: str
    date: str | None = None
    start_iso: str | None = None
    end_iso: str | None = None

    def bounds(self) -> tuple[datetime, datetime] | None:
        """Return a positive interval in UTC, including across clock changes."""
        if not self.start_iso or not self.end_iso:
            return None
        try:
            start = datetime.fromisoformat(self.start_iso)
            end = datetime.fromisoformat(self.end_iso)
        except ValueError:
            return None
        if start.tzinfo is None or end.tzinfo is None or end <= start:
            return None
        return start.astimezone(UTC), end.astimezone(UTC)

    def as_dict(self) -> dict[str, str]:
        """Return the Home Assistant attribute representation."""
        values = {"from": self.start, "to": self.end, "direction": self.direction}
        if self.date:
            values["date"] = self.date
        if self.start_iso:
            values["start"] = self.start_iso
        if self.end_iso:
            values["end"] = self.end_iso
        return values


@dataclass(frozen=True)
class SourceHealth:
    """Source status from the latest successful update."""

    primary_ok: bool | None = None
    fallback_ok: bool | None = None
    fallback_used: bool = False
    last_success: str | None = field(default=None, compare=False)
    errors: tuple[str, ...] = ()


@dataclass(frozen=True)
class FraBetriebsrichtungData:
    """Normalized operating direction data."""

    current_direction: str | None = None
    current_label: str | None = None
    current_since_start: str | None = None
    current_duration_minutes: int | None = None
    forecast_summary: str | None = None
    forecast_slots: tuple[ForecastSlot, ...] = ()
    source: str | None = None
    last_update: str | None = None
    health: SourceHealth = field(default_factory=SourceHealth)
    observed_periods: tuple[Observation, ...] = ()
    verification: tuple[int, int] = (0, 0)

    current_source: str | None = None
    forecast_source: str | None = None
    current_last_update: str | None = None
    forecast_last_update: str | None = None

    @property
    def provenance(self) -> dict[str, str | None]:
        return {
            "current_source": self.current_source,
            "forecast_source": self.forecast_source,
            "current_last_update": self.current_last_update,
            "forecast_last_update": self.forecast_last_update,
        }

    @cached_property
    def phases(self) -> tuple[ForecastSlot, ...]:
        """Coalesce adjacent samples of one direction without bridging gaps."""
        phases: list[ForecastSlot] = []
        previous_end = None
        for slot in self.forecast_slots:
            bounds = slot.bounds()
            if (
                bounds
                and bounds[0] == previous_end
                and phases[-1].direction == slot.direction
            ):
                phases[-1] = replace(phases[-1], end=slot.end, end_iso=slot.end_iso)
            else:
                phases.append(slot)
            previous_end = bounds[1] if bounds else None
        return tuple(phases)

    @property
    def primary_ok(self) -> bool | None:
        """Return whether the primary source was usable."""
        return self.health.primary_ok

    @property
    def fallback_ok(self) -> bool | None:
        """Return whether the fallback source was usable."""
        return self.health.fallback_ok

    @property
    def fallback_used(self) -> bool:
        """Return whether fallback data is part of the normalized result."""
        return self.health.fallback_used

    @property
    def last_success(self) -> str | None:
        """Return the last successful coordinator update time."""
        return self.health.last_success

    @property
    def errors(self) -> tuple[str, ...]:
        """Return recoverable source errors from the last successful update."""
        return self.health.errors

    @property
    def has_current(self) -> bool:
        """Return whether current direction data is available."""
        return self.current_direction is not None

    @property
    def has_forecast(self) -> bool:
        """Return whether forecast data is available."""
        return self.forecast_summary is not None or bool(self.forecast_slots)

    @property
    def has_any_data(self) -> bool:
        """Return whether this object contains any useful data."""
        return self.has_current or self.has_forecast

    def usable_at(self, now: datetime) -> FraBetriebsrichtungData | None:
        """Retain history for totals only while a valid forecast remains."""
        if not self.forecast_slots:
            return self
        valid = sorted(
            (
                (bounds, slot)
                for slot in set(self.forecast_slots)
                if (bounds := slot.bounds())
            ),
            key=lambda item: item[0],
        )
        if any(end > now.astimezone(UTC) for (_, end), _ in valid):
            return replace(self, forecast_slots=tuple(slot for _, slot in valid))
        if self.has_current:
            return replace(self, forecast_slots=(), forecast_summary=None)
        return None
