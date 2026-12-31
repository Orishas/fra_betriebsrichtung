"""Coordinator for FRA Betriebsrichtung."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import replace

from aiohttp import ClientSession
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util

from .const import (
    CONF_EXTRA_WARNINGS,
    DOMAIN,
    FALLBACK_URL,
    UMWELTHAUS_URL,
    UPDATE_INTERVAL,
)
from .entity import configured_noise_direction, configured_warning_minutes
from .events import FraEvents
from .history import DirectionHistory
from .models import FraBetriebsrichtungData, SourceHealth
from .parser import (
    merge_data,
    parse_fallback,
    parse_umwelthaus,
)
from .verification import ForecastVerification

_LOGGER = logging.getLogger(__name__)

REQUEST_TIMEOUT = 15
REQUEST_HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "User-Agent": "HomeAssistant/fra_betriebsrichtung",
}


class FraBetriebsrichtungCoordinator(DataUpdateCoordinator[FraBetriebsrichtungData]):
    """Fetch and normalize FRA operating direction data."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: ConfigEntry,
        session: ClientSession,
    ) -> None:
        """Initialize the coordinator."""
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=UPDATE_INTERVAL,
            always_update=False,
        )
        self._session = session
        self.history = DirectionHistory(hass, entry.entry_id)
        self.verification = ForecastVerification(hass, entry.entry_id)
        self.events = FraEvents(
            hass,
            configured_noise_direction(entry),
            configured_warning_minutes(entry),
            tuple(int(i) for i in entry.options.get(CONF_EXTRA_WARNINGS, [])),
        )

    async def _async_update_data(self) -> FraBetriebsrichtungData:
        """Fetch data from the configured HTML sources."""
        primary: FraBetriebsrichtungData | None = None
        fallback: FraBetriebsrichtungData | None = None
        errors: list[str] = []
        fallback_attempted = False

        try:
            html = await self._fetch_text(UMWELTHAUS_URL)
            primary = await self.hass.async_add_executor_job(parse_umwelthaus, html)
        except Exception as err:
            errors.append(f"Umwelthaus: {err}")
            _LOGGER.debug("Failed to parse primary source", exc_info=err)

        if primary is not None:
            errors.extend(primary.errors)
            if self.history.contradicts_history(primary):
                errors.append("Umwelthaus: conflicting backdated observation")
                primary = replace(
                    primary,
                    current_direction=None,
                    current_label=None,
                    current_since_start=None,
                    current_duration_minutes=None,
                )
                if not primary.has_forecast:
                    primary = None
            if primary is not None:
                primary = primary.usable_at(dt_util.now())
        if primary is None or not (primary.has_current and primary.forecast_slots):
            fallback_attempted = True
            try:
                html = await self._fetch_text(FALLBACK_URL)
                fallback = await self.hass.async_add_executor_job(parse_fallback, html)
            except Exception as err:
                errors.append(f"betriebsrichtungsprognose.de: {err}")
                _LOGGER.debug("Failed to parse fallback source", exc_info=err)

        if fallback is not None:
            fallback = fallback.usable_at(dt_util.now())
        data = merge_data(primary, fallback)
        if data is not None and data.has_any_data:
            now = dt_util.now()
            periods = await self.history.async_record(data, now)
            data = replace(
                data,
                observed_periods=periods,
                verification=await self.verification.async_score(data, periods, now),
                health=SourceHealth(
                    primary_ok=primary is not None and primary.has_any_data,
                    fallback_ok=(
                        fallback is not None and fallback.has_any_data
                        if fallback_attempted
                        else None
                    ),
                    fallback_used=(primary is None and fallback is not None)
                    or data.fallback_used,
                    last_success=now.isoformat(),
                    errors=tuple(errors),
                ),
            )
            self.events.update(self.data, data, now)
            return data

        message = "; ".join(errors) if errors else "No usable operating direction data"
        if self.data is not None:
            self.events.failed()
        raise UpdateFailed(message)

    async def _fetch_text(self, url: str) -> str:
        """Fetch a source page as text."""
        async with asyncio.timeout(REQUEST_TIMEOUT):
            async with self._session.get(url, headers=REQUEST_HEADERS) as response:
                response.raise_for_status()
                return await response.text()
