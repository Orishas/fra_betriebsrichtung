"""Integration checks with real HA Core, isolated from tests/conftest.py."""

import asyncio
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import MappingProxyType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

import custom_components.fra_betriebsrichtung as fra
from custom_components.fra_betriebsrichtung import binary_sensor, config_flow, sensor
from custom_components.fra_betriebsrichtung.const import DOMAIN
from custom_components.fra_betriebsrichtung.coordinator import (
    FraBetriebsrichtungCoordinator,
)


def test_core(tmp_path):
    """Run setup, warning transitions and a failed refresh without network access."""
    asyncio.run(_exercise_core(str(tmp_path)))


async def _exercise_core(config_dir):
    fallback = (
        Path(__file__).parents[1] / "tests/fixtures/brp_frankfurt.html"
    ).read_text()
    hass = HomeAssistant(config_dir)
    entry = ConfigEntry(
        domain=DOMAIN,
        title="FRA",
        data={},
        options=config_flow._options_schema()({}) | {"noise_direction": "BR 07"},
        discovery_keys=MappingProxyType({}),
        version=1,
        minor_version=1,
        unique_id=DOMAIN,
        source="user",
        subentries_data=[],
    )
    hass.config_entries = SimpleNamespace(
        async_forward_entry_setups=AsyncMock(),
        async_loaded_entries=lambda domain: [entry],
    )
    now = datetime(2026, 12, 31, 10, tzinfo=UTC)
    start = int((now + timedelta(minutes=61)).timestamp())
    html = f"""<figure class="br-display-br"><h4>BR 25</h4></figure>
        <div class="brp-graph" data-graph='{{"periods":[{{"date":{start},"state":3}}]}}'></div>"""
    fetch = AsyncMock(return_value=html)
    with (
        patch.object(fra, "async_get_clientsession"),
        patch.object(fra, "async_track_time_interval") as timer,
        patch.object(FraBetriebsrichtungCoordinator, "_fetch_text", fetch),
        patch.object(binary_sensor.dt_util, "now", return_value=now) as clock,
    ):
        assert await fra.async_setup_entry(hass, entry)
        coordinator = entry.runtime_data.coordinator
        entities = []
        for platform in (sensor, binary_sensor):
            await platform.async_setup_entry(hass, entry, entities.extend)
        assert len(entities) == 5
        warning = entities[-1]
        assert warning.is_on is False
        listener = Mock(side_effect=lambda: warning.is_on)
        unsubscribe = coordinator.async_add_listener(listener)
        _, tick, interval = timer.call_args.args
        assert interval == timedelta(minutes=1)
        clock.return_value += interval
        tick(clock.return_value)
        listener.assert_called_once_with()
        assert warning.is_on is True
        fetch.assert_awaited_once()
        summary_only = """<figure class="br-display-br"><h4>BR 25</h4></figure>
            <div id="brp"><p class="introtext">Prognose</p></div>"""
        fetch.side_effect = [summary_only, fallback]
        await coordinator.async_refresh()
        assert coordinator.last_update_success
        assert coordinator.data.current_direction == "BR 25"
        assert coordinator.data.forecast_slots
        assert coordinator.data.fallback_used
        assert coordinator.data.fallback_ok

        fetch.side_effect = TimeoutError
        with pytest.raises(HomeAssistantError, match="Failed to refresh"):
            await fra._async_handle_refresh(hass, SimpleNamespace(return_response=True))
        assert not warning.available
        unsubscribe()
        await coordinator.async_shutdown()
