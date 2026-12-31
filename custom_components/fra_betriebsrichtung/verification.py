"""Verify predictions fixed in advance against dated operating periods."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store

from .const import DIRECTION_OPTIONS, DOMAIN
from .history import RETENTION, _instant

_LOGGER = logging.getLogger(__name__)


class ForecastVerification:
    """One prospective sample per UTC hour, frozen 60 to 120 minutes ahead."""

    def __init__(self, hass, entry_id):
        self.store = Store(
            hass, 1, f"{DOMAIN}.{entry_id}.predictions", atomic_writes=True
        )
        self.samples: dict[datetime, str] = {}

    async def async_load(self):
        try:
            rows = await self.store.async_load()
        except (HomeAssistantError, OSError):
            _LOGGER.warning("Unable to read forecast samples", exc_info=True)
            return
        if isinstance(rows, dict):
            self.samples = {
                instant: direction
                for key, direction in rows.items()
                if (instant := _instant(key)) and direction in DIRECTION_OPTIONS
            }

    async def async_score(self, data, periods, now):
        instant = now.astimezone(UTC)
        target = instant.replace(minute=0, second=0, microsecond=0) + timedelta(hours=2)
        samples = {
            t: d for t, d in self.samples.items() if instant - RETENTION <= t <= target
        }
        for slot in data.forecast_slots:
            bounds = slot.bounds()
            if (
                bounds
                and bounds[0] <= target < bounds[1]
                and slot.direction in DIRECTION_OPTIONS
            ):
                samples.setdefault(target, slot.direction)
                break
        if samples != self.samples:
            self.samples = samples
            try:
                await self.store.async_save(
                    {t.isoformat(): d for t, d in samples.items()}
                )
            except (HomeAssistantError, OSError):
                _LOGGER.warning("Unable to save forecast samples", exc_info=True)
        matches = [
            p.direction == direction
            for t, direction in samples.items()
            for p in periods
            if p.start <= t < p.end and t < instant
        ]
        return sum(matches), len(matches)
