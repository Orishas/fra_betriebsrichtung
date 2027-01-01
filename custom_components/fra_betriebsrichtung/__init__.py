"""The FRA Betriebsrichtung integration."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.typing import ConfigType
from homeassistant.util import dt as dt_util

from .const import DOMAIN, SERVICE_REFRESH
from .coordinator import FraBetriebsrichtungCoordinator
from .entity import (
    configured_noise_direction,
    display_forecast_slot,
    next_noise_slot,
)
from .events import warning_store
from .frontend import async_register_card
from .history import DirectionHistory
from .models import FraBetriebsrichtungData
from .verification import ForecastVerification

PLATFORMS: list[Platform] = [Platform.SENSOR, Platform.BINARY_SENSOR]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


@dataclass
class FraBetriebsrichtungRuntimeData:
    """Runtime data for FRA Betriebsrichtung."""

    coordinator: FraBetriebsrichtungCoordinator


FraBetriebsrichtungConfigEntry = ConfigEntry[FraBetriebsrichtungRuntimeData]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up FRA Betriebsrichtung services and the dashboard card."""
    await async_register_card(hass)

    async def handle_refresh(call: ServiceCall) -> dict[str, Any] | None:
        """Handle manual refresh action."""
        return await _async_handle_refresh(hass, call)

    hass.services.async_register(
        DOMAIN,
        SERVICE_REFRESH,
        handle_refresh,
        supports_response=SupportsResponse.OPTIONAL,
    )
    return True


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FraBetriebsrichtungConfigEntry,
) -> bool:
    """Set up FRA Betriebsrichtung from a config entry."""
    coordinator = FraBetriebsrichtungCoordinator(
        hass,
        entry,
        async_get_clientsession(hass),
    )
    await coordinator.events.async_load(hass, entry.entry_id)
    await coordinator.history.async_load()
    await coordinator.verification.async_load()
    # Keep async_refresh here so entities are created as unavailable when
    # both public sources are temporarily unreachable during setup.
    await coordinator.async_refresh()

    entry.runtime_data = FraBetriebsrichtungRuntimeData(coordinator=coordinator)
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))

    @callback
    def update_forecast_clock(now: datetime) -> None:
        """Advance warning windows even when the source has not changed."""
        if coordinator.last_update_success:
            coordinator.events.check_warning(coordinator.data, now)
            coordinator.async_update_listeners()

    entry.async_on_unload(
        async_track_time_interval(hass, update_forecast_clock, timedelta(minutes=1))
    )

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(
    hass: HomeAssistant,
    entry: FraBetriebsrichtungConfigEntry,
) -> bool:
    """Unload a config entry."""
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    await entry.runtime_data.coordinator.events.async_flush()
    return True


async def async_remove_entry(
    hass: HomeAssistant, entry: FraBetriebsrichtungConfigEntry
) -> None:
    """Remove local observations when the config entry is deleted."""
    await warning_store(hass, entry.entry_id).async_remove()
    await DirectionHistory(hass, entry.entry_id).store.async_remove()
    await ForecastVerification(hass, entry.entry_id).store.async_remove()


async def _async_update_listener(
    hass: HomeAssistant,
    entry: FraBetriebsrichtungConfigEntry,
) -> None:
    """Reload the integration when options change."""
    await hass.config_entries.async_reload(entry.entry_id)


async def _async_handle_refresh(
    hass: HomeAssistant,
    call: ServiceCall,
) -> dict[str, Any] | None:
    """Refresh the single FRA Betriebsrichtung config entry."""
    entry = next(iter(hass.config_entries.async_loaded_entries(DOMAIN)), None)
    if entry is None:
        raise HomeAssistantError("FRA Betriebsrichtung has no loaded config entry")

    coordinator = entry.runtime_data.coordinator
    # A debounced request may return before the actual fetch has run.
    await coordinator.async_refresh()
    if not coordinator.last_update_success:
        raise HomeAssistantError(
            "Failed to refresh FRA Betriebsrichtung"
        ) from coordinator.last_exception

    if call.return_response:
        return _refresh_response(coordinator.data, configured_noise_direction(entry))
    return None


def _refresh_response(
    data: FraBetriebsrichtungData | None,
    noise_direction: str | None,
) -> dict[str, Any]:
    now = dt_util.now()
    displayed = display_forecast_slot(data, now) if data else None
    next_noise = (
        next_noise_slot(data, noise_direction, now)
        if data and noise_direction
        else None
    )
    return {
        "current_direction": data.current_direction if data else None,
        "forecast_direction": displayed.direction if displayed else None,
        "noise_active": (
            data.current_direction == noise_direction
            if data and data.current_direction and noise_direction
            else None
        ),
        "next_noise_slot": next_noise.as_dict() if next_noise else None,
        "source": data.source if data else None,
        "last_update": data.last_update if data else None,
    }
