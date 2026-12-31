"""Time windows for FRA exposure estimates. Durations use elapsed UTC time."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from .const import DIRECTION_OPTIONS
from .models import FraBetriebsrichtungData
from .parser import AIRPORT_TZ


def upcoming(
    data: FraBetriebsrichtungData, now: datetime, noise: str, *, quiet: bool
) -> datetime | None:
    """Find a future quiet phase or the first continuously covered change."""
    instant = now.astimezone(UTC)
    covered = instant
    previous = None
    if not quiet and not data.current_direction:
        return None
    for slot in data.forecast_slots:
        bounds = slot.bounds()
        if not bounds or bounds[1] <= instant:
            continue
        start, end = bounds
        if not quiet and start > covered:
            return None
        if start >= instant:
            if quiet:
                if (
                    slot.direction in DIRECTION_OPTIONS
                    and slot.direction != noise
                    and (previous != slot.direction or start > covered)
                ):
                    return start
            elif slot.direction != data.current_direction:
                return start
        elif not quiet and slot.direction != data.current_direction:
            return None
        previous = slot.direction
        covered = end
    return None


def exposure(
    data: FraBetriebsrichtungData, now: datetime, noise: str, key: str
) -> tuple[float | None, dict]:
    """Report partial hours with coverage. No observations means unknown."""
    local = now.astimezone(AIRPORT_TZ)
    midnight = local.replace(hour=0, minute=0, second=0, microsecond=0)
    end = now.astimezone(UTC)
    start = midnight.astimezone(UTC)
    forecast = key == "noise_forecast_today"
    if key == "noise_yesterday":
        start, end = (midnight - timedelta(days=1)).astimezone(UTC), start
    elif key == "noise_last_7_days":
        start = end - timedelta(days=7)
    elif forecast:
        start, end = end, (midnight + timedelta(days=1)).astimezone(UTC)
    duration = covered = 0.0
    if forecast:
        periods = [
            (*bounds, s.direction)
            for s in data.forecast_slots
            if (bounds := s.bounds())
        ]
    else:
        periods = [(p.start, p.end, p.direction) for p in data.observed_periods]
    for left, right, direction in periods:
        if direction not in DIRECTION_OPTIONS:
            continue
        seconds = max(0, (min(right, end) - max(start, left)).total_seconds())
        covered += seconds
        if direction == noise:
            duration += seconds
    span = (end - start).total_seconds()
    return (round(duration / 3600, 3) if covered else None), {
        "noise_direction": noise,
        "covered_minutes": int(covered / 60),
        "coverage_percent": round(100 * covered / span, 2) if span else 0,
        "complete": covered >= span > 0,
    }
