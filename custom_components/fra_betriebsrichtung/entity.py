"""Shared entity helpers for FRA Betriebsrichtung."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from math import ceil
from typing import Any

from homeassistant.util import dt as dt_util

from .const import (
    ATTR_ERRORS,
    ATTR_FALLBACK_OK,
    ATTR_FALLBACK_USED,
    ATTR_LAST_SUCCESS,
    ATTR_PRIMARY_OK,
    CONF_NOISE_DIRECTION,
    CONF_WARNING_MINUTES,
    DEFAULT_NOISE_DIRECTION,
    DEFAULT_WARNING_MINUTES,
    DOMAIN,
    UMWELTHAUS_URL,
)
from .models import ForecastSlot, FraBetriebsrichtungData


def configured_noise_direction(entry: Any) -> str:
    """Return the configured local noise direction."""
    return entry.options.get(CONF_NOISE_DIRECTION, DEFAULT_NOISE_DIRECTION)


def configured_warning_minutes(entry: Any) -> int:
    """Return the configured warning window in minutes."""
    return int(entry.options.get(CONF_WARNING_MINUTES, DEFAULT_WARNING_MINUTES))


def device_info() -> dict[str, Any]:
    """Return shared device info."""
    return {
        "configuration_url": UMWELTHAUS_URL,
        "identifiers": {(DOMAIN, "frankfurt_airport")},
        "manufacturer": "FRA Betriebsrichtung",
        "name": "FRA",
    }


def health_attributes(
    data: FraBetriebsrichtungData,
    *,
    include_empty_errors: bool = False,
) -> dict[str, Any]:
    """Return source health attributes."""
    errors = list(data.errors)
    return {
        ATTR_PRIMARY_OK: data.primary_ok,
        ATTR_FALLBACK_OK: data.fallback_ok,
        ATTR_FALLBACK_USED: data.fallback_used,
        ATTR_LAST_SUCCESS: data.last_success,
        ATTR_ERRORS: errors if include_empty_errors or errors else None,
    }


def suggested_object_id(key: str) -> str:
    """Return a stable, language-independent entity object id."""
    return f"betriebsrichtung_{key}"


def first_forecast_slot(
    data: FraBetriebsrichtungData | None,
    now: datetime | None = None,
) -> ForecastSlot | None:
    """Return the first upcoming forecast slot."""
    if data is None or not data.forecast_slots:
        return None
    return _first_matching_slot(data.forecast_slots, now or dt_util.now())


def display_forecast_slot(
    data: FraBetriebsrichtungData, now: datetime
) -> ForecastSlot | None:
    """Prefer the next start, retaining the final active interval until its end."""
    if upcoming := first_forecast_slot(data, now):
        return upcoming
    instant = now.astimezone(UTC)
    for slot in data.forecast_slots:
        if (bounds := slot.bounds()) and bounds[0] <= instant < bounds[1]:
            return slot
    return None


def next_noise_slot(
    data: FraBetriebsrichtungData | None,
    noise_direction: str,
    now: datetime | None = None,
) -> ForecastSlot | None:
    """Return the next forecast slot matching the local noise direction."""
    if data is None:
        return None
    return _first_matching_slot(
        data.forecast_slots,
        now or dt_util.now(),
        lambda slot: slot_matches_direction(slot, noise_direction),
    )


def slot_start_datetime(slot: ForecastSlot) -> datetime | None:
    """Return the slot start as datetime."""
    if slot.start_iso is None:
        return None
    try:
        return datetime.fromisoformat(slot.start_iso)
    except ValueError:
        return None


def slot_matches_direction(slot: ForecastSlot, direction: str) -> bool:
    """Return whether a slot includes a direction."""
    return direction in {part.strip() for part in slot.direction.split("/")}


def starts_in_minutes(slot: ForecastSlot, now: datetime) -> int | None:
    """Return minutes until a slot starts."""
    start = slot_start_datetime(slot)
    if start is None:
        return None
    return ceil((start - now).total_seconds() / 60)


def noise_warning(
    data: FraBetriebsrichtungData,
    direction: str,
    warning_minutes: int,
    now: datetime,
) -> tuple[ForecastSlot, int] | None:
    """Use one warning window for the binary sensor and the event bus."""
    if data.current_direction is None or data.current_direction == direction:
        return None
    slot = next_noise_slot(data, direction, now)
    if slot is None:
        return None
    minutes = starts_in_minutes(slot, now)
    if minutes is None or minutes > warning_minutes:
        return None
    return slot, minutes


def _first_matching_slot(
    slots: tuple[ForecastSlot, ...],
    now: datetime,
    predicate: Callable[[ForecastSlot], bool] | None = None,
) -> ForecastSlot | None:
    matching_slots = [slot for slot in slots if predicate is None or predicate(slot)]
    for slot in matching_slots:
        if _is_upcoming(slot, now):
            return slot
    return next(
        (slot for slot in matching_slots if slot_start_datetime(slot) is None),
        None,
    )


def _is_upcoming(slot: ForecastSlot, now: datetime) -> bool:
    start = slot_start_datetime(slot)
    return start is not None and start >= now


def without_none(values: dict[str, Any]) -> dict[str, Any]:
    """Return a copy without None values."""
    return {key: value for key, value in values.items() if value is not None}
