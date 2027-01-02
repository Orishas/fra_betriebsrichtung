"""Integration checks with real HA Core, isolated from tests/conftest.py."""

import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import MappingProxyType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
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
    received = []

    @callback
    def capture(event):
        received.append((event.event_type, dict(event.data)))

    for suffix in (
        "direction_changed",
        "noise_started",
        "noise_ended",
        "data_unavailable",
        "data_restored",
        "noise_warning",
        "forecast_changed",
        "source_changed",
    ):
        hass.bus.async_listen(f"{DOMAIN}_{suffix}", capture)

    async def expect(*suffixes):
        await hass.async_block_till_done()
        assert [name for name, _ in received] == [f"{DOMAIN}_{s}" for s in suffixes]
        payloads = [payload for _, payload in received]
        received.clear()
        return payloads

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
    # The archived fallback labels have no year. Anchor both clocks to the capture.
    now = datetime(2026, 8, 20, 10, tzinfo=UTC)

    class CaptureDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz)

    start = int((now + timedelta(minutes=61)).timestamp())
    html = f"""<figure class="br-display-br"><h4>BR 25</h4></figure>
        <div class="brp-graph" data-graph='{{"periods":[{{"date":{start},"state":3}}]}}'></div>"""
    fetch = AsyncMock(return_value=html)
    with (
        patch(
            "custom_components.fra_betriebsrichtung.parser.datetime", CaptureDateTime
        ),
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
        assert len(entities) == 15
        assert len({entity.unique_id for entity in entities}) == 15
        assert entities[3].native_value is None
        assert entities[6].native_value == 8
        await expect()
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
        [notice] = await expect("noise_warning")
        assert warning.extra_state_attributes["warning_starts_in_minutes"] == 60
        assert warning.extra_state_attributes["warning_id"] == notice["warning_id"]
        assert notice["starts_in_minutes"] == notice["warning_minutes"] == 60
        tick(clock.return_value)
        await coordinator.async_refresh()
        await expect()

        east = html.replace("BR 25", "BR 07")
        fetch.side_effect = [east, TimeoutError(), fallback, html, html]
        await coordinator.async_refresh()
        change, noise = await expect("direction_changed", "noise_started")
        assert change == noise
        assert change["noise_active"] is True
        assert set(change) == {
            "old_direction",
            "new_direction",
            "noise_direction",
            "noise_active",
            "source",
            "last_update",
            "next_slot",
        }
        await coordinator.async_refresh()
        source, forecast = await expect("source_changed", "forecast_changed")
        assert source["fallback_used"] is True
        assert forecast["new_slots"] == [
            s.as_dict() for s in coordinator.data.forecast_slots
        ]
        assert coordinator.data.current_direction is None
        assert entities[1].extra_state_attributes["noise_direction"] == "BR 07"
        assert not warning.available
        tick(clock.return_value)
        await expect()
        await coordinator.async_refresh()
        change, noise, source, _ = await expect(
            "direction_changed", "noise_ended", "source_changed", "forecast_changed"
        )
        assert (change["old_direction"], change["new_direction"]) == ("BR 07", "BR 25")
        assert noise == change and noise["noise_active"] is False
        assert source["fallback_used"] is False
        await coordinator.async_refresh()
        await expect()

        summary_only = """<figure class="br-display-br"><h4>BR 25</h4></figure>
            <div id="brp"><p class="introtext">Prognose</p></div>"""
        fetch.side_effect = [summary_only, fallback]
        await coordinator.async_refresh()
        assert coordinator.last_update_success
        assert coordinator.data.current_direction == "BR 25"
        assert coordinator.data.forecast_slots
        assert coordinator.data.fallback_used
        assert coordinator.data.fallback_ok
        await expect("source_changed", "forecast_changed")

        fetch.side_effect = TimeoutError
        with pytest.raises(HomeAssistantError, match="Failed to refresh"):
            await fra._async_handle_refresh(hass, SimpleNamespace(return_response=True))
        assert not warning.available
        tick(clock.return_value)
        await expect("data_unavailable")
        fetch.side_effect = [east]
        await coordinator.async_refresh()
        await expect(
            "data_restored",
            "direction_changed",
            "noise_started",
            "source_changed",
            "forecast_changed",
        )
        # An expired primary slot must not hide a valid fallback.
        expired = east.replace(str(start), str(start - 86400))
        fetch.side_effect = [expired, fallback]
        await coordinator.async_refresh()
        assert coordinator.data.current_direction == "BR 07"
        assert coordinator.data.fallback_used
        assert (
            coordinator.data.forecast_slots[0].start_iso == "2026-08-20T12:11:00+02:00"
        )
        await expect("source_changed", "forecast_changed")

        # An expired fallback must not become a current forecast either.
        stale_fallback = """window.BRP_CHARTS.push({"labels":["Wed 19.08 02:00"],
        "direction":[100],"wind":[10],"positiveLabel":"Ostbetrieb","negativeLabel":"Westbetrieb"});"""
        fetch.side_effect = [expired, stale_fallback]
        await coordinator.async_refresh()
        assert coordinator.data.current_direction == "BR 07"
        assert not coordinator.data.forecast_slots
        assert not coordinator.data.fallback_used
        assert coordinator.data.fallback_ok is False
        await expect("source_changed", "forecast_changed")
        # Broken graph data must not lose BR 07 or generate a noise transition.
        broken = """<figure class="br-display-br"><h4>BR 07</h4>
        <figcaption><p>Betriebsrichtung seit 19. Aug., 18.07 Uhr</p></figcaption>
        </figure><div class="brp-graph" data-graph='{'></div>"""
        fetch.side_effect = [broken, fallback]
        await coordinator.async_refresh()
        assert coordinator.data.current_direction == "BR 07"
        assert coordinator.data.current_since_start == "2026-08-19T18:07:00+02:00"
        assert (
            entities[0].extra_state_attributes["observed_periods"][0]["direction"]
            == "BR 07"
        )
        assert coordinator.data.fallback_used and coordinator.data.forecast_slots
        assert "forecast graph" in coordinator.data.errors[0]
        await expect("source_changed", "forecast_changed")
        unsubscribe()
        await coordinator.async_shutdown()


def test_persistent_history(tmp_path):
    """Use actual HA storage and sensor serialization across reloads."""
    asyncio.run(_history(str(tmp_path)))


async def _history(config_dir):
    from custom_components.fra_betriebsrichtung.history import DirectionHistory
    from custom_components.fra_betriebsrichtung.models import FraBetriebsrichtungData

    hass = HomeAssistant(config_dir)
    key = "test_entry"
    start = datetime(2026, 7, 12, 6, tzinfo=UTC)
    noon = start + timedelta(hours=4)
    west = FraBetriebsrichtungData(
        current_direction="BR 25", current_since_start=start.isoformat()
    )
    history = DirectionHistory(hass, key)
    await history.async_record(west, noon)
    restored = DirectionHistory(hass, key)
    await restored.async_load()
    assert restored.periods == history.periods
    await restored.async_record(FraBetriebsrichtungData(), noon + timedelta(minutes=30))
    assert restored.periods[-1].end == noon
    east = FraBetriebsrichtungData(
        current_direction="BR 07", current_since_start=noon.isoformat()
    )
    periods = await restored.async_record(east, noon + timedelta(hours=1))
    assert len(periods) == 2
    # A cached pre-switch report must not erase the newer observation.
    assert await restored.async_record(west, noon + timedelta(hours=2)) == periods
    attrs = sensor._current_attrs(replace(east, observed_periods=periods))
    assert attrs["observed_periods"][0] == {
        "start": start.isoformat(),
        "end": noon.isoformat(),
        "direction": "BR 25",
    }
    assert attrs["observed_periods"][1]["direction"] == "BR 07"
    # No interpolation across an unobserved interruption.
    later = replace(west, current_since_start=(noon + timedelta(hours=3)).isoformat())
    periods = await restored.async_record(later, noon + timedelta(hours=4))
    assert periods[-2].end < periods[-1].start
    assert not await restored.async_record(
        FraBetriebsrichtungData(), noon + timedelta(days=8)
    )
    await fra.async_remove_entry(hass, SimpleNamespace(entry_id=key))
    assert await restored.store.async_load() is None


def test_verification_freezes_prior_prediction(tmp_path):
    asyncio.run(_verification(str(tmp_path)))


async def _verification(folder):
    from custom_components.fra_betriebsrichtung.history import Observation
    from custom_components.fra_betriebsrichtung.models import (
        ForecastSlot,
        FraBetriebsrichtungData,
    )
    from custom_components.fra_betriebsrichtung.verification import ForecastVerification

    hass = HomeAssistant(folder)
    now = datetime(2026, 1, 1, 8, 15, tzinfo=UTC)
    future = now + timedelta(hours=3)
    sample = ForecastSlot(
        "08:15", "11:15", "BR 07", start_iso=now.isoformat(), end_iso=future.isoformat()
    )
    data = FraBetriebsrichtungData(forecast_slots=(sample,))
    score = ForecastVerification(hass, "review")
    assert await score.async_score(data, [], now) == (0, 0)
    await score.async_score(
        replace(data, forecast_slots=(replace(sample, direction="BR 25"),)),
        [],
        now + timedelta(minutes=10),
    )
    restored = ForecastVerification(hass, "review")
    await restored.async_load()
    assert await restored.async_score(
        data, [Observation(now, future, "BR 07")], future
    ) == (1, 1)
    assert await restored.async_score(
        data, [Observation(now, future, "BR 25")], future
    ) == (0, 1)
    assert await restored.async_score(data, [], future + timedelta(days=8)) == (0, 0)


@pytest.mark.parametrize("quiet", [False, True])
def test_warning_templates_and_reload(tmp_path, quiet):
    """Render each documented notification branch with emitted HA event data."""
    asyncio.run(_notifications(str(tmp_path), quiet))


async def _notifications(folder, quiet):
    import re

    import yaml
    from homeassistant.helpers.template import Template

    from custom_components.fra_betriebsrichtung.events import FraEvents, warning_store
    from custom_components.fra_betriebsrichtung.models import (
        ForecastSlot,
        FraBetriebsrichtungData,
    )

    hass = HomeAssistant(folder)
    noise = "BR 25" if quiet else "BR 07"
    events = FraEvents(hass, noise, 60)
    await events.async_load(hass, "example")
    now = datetime(2026, 1, 1, 13, tzinfo=UTC)

    def forecast(minutes):
        start = now + timedelta(minutes=minutes)
        return FraBetriebsrichtungData(
            current_direction="BR 25",
            forecast_slots=(
                ForecastSlot(
                    "",
                    "",
                    "BR 25",
                    start_iso=now.isoformat(),
                    end_iso=start.isoformat(),
                ),
                ForecastSlot(
                    "",
                    "",
                    "BR 07",
                    start_iso=start.isoformat(),
                    end_iso=(start + timedelta(hours=1)).isoformat(),
                ),
            ),
        )

    observed = []

    @callback
    def capture(event):
        observed.append(event)

    for name in (
        "noise_warning",
        "noise_rescheduled",
        "noise_warning_cancelled",
        "noise_warning_restored",
    ):
        if quiet:
            name = name.replace("noise", "quiet")
        hass.bus.async_listen(f"{DOMAIN}_{name}", capture)
    for minutes in (45, 55):
        events.check_warning(forecast(minutes), now)
    await events.async_flush()
    other = FraEvents(hass, noise, 60)
    await other.async_load(hass, "example")
    assert other.warning_attributes == events.warning_attributes
    other.update(None, forecast(55), now)
    other.check_warning(
        replace(forecast(120), forecast_slots=forecast(120).forecast_slots[:1]), now
    )
    await other.async_flush()
    other = FraEvents(hass, noise, 60)
    await other.async_load(hass, "example")
    other.update(None, forecast(45), now)
    other.check_warning(forecast(45), now)
    await other.async_flush()
    await hass.async_block_till_done()
    assert [e.data["revision"] for e in observed] == [1, 2, 3, 4, 5]
    assert observed[-1].event_type.endswith("_warning_restored")
    assert observed[-1].data["start"] == observed[0].data["start"]
    for name in ("Events", "Ereignisse"):
        doc = Path(f"docs/{name}.md").read_text()
        cfg = yaml.safe_load(
            re.findall(r"```yaml\n(.*?)```", doc, re.DOTALL)[int(quiet)]
        )
        assert {t["event_type"] for t in cfg["triggers"]} == {
            e.event_type for e in observed
        }
        variables, branch = cfg["actions"]
        for event in observed:
            context = {"trigger": {"event": event}}

            def render(value, context=context):
                return Template(value, hass).async_render(context)

            context["notice"] = render(variables["variables"]["notice"])
            cancel = render(branch["if"][0]["value_template"])
            assert cancel == event.event_type.endswith("_cancelled")
            payload = branch["then" if cancel else "else"][0]["data"]
            assert (
                render(payload["notification_id"])
                == "fra_" + observed[0].data["warning_id"]
            )
            if not cancel:
                assert str(event.data["revision"]) in render(payload["message"])
    await fra.async_remove_entry(hass, SimpleNamespace(entry_id="example"))
    assert await warning_store(hass, "example").async_load() is None


def test_notification_clock_changes(tmp_path):
    asyncio.run(_notification_clock_changes(str(tmp_path)))


async def _notification_clock_changes(folder):
    import re
    from zoneinfo import ZoneInfo

    import yaml
    from homeassistant.helpers.template import Template
    from homeassistant.util import dt as dt_util

    hass = HomeAssistant(folder)
    original = dt_util.DEFAULT_TIME_ZONE
    try:
        dt_util.set_default_time_zone(ZoneInfo("Europe/Berlin"))
        for name in ("Events", "Ereignisse"):
            doc = (Path(__file__).parents[1] / "docs" / f"{name}.md").read_text()
            blocks = re.findall(r"```yaml\n(.*?)```", doc, re.DOTALL)
            assert len(blocks) == 2
            for block in blocks:
                msg = yaml.safe_load(block)["actions"][1]["else"][0]["data"]["message"]
                for stamp, expected in [
                    ("2026-03-29T00:30:00+00:00", "29.03. 01:30 CET"),
                    ("2026-03-29T01:30:00+00:00", "29.03. 03:30 CEST"),
                    ("2026-10-25T00:30:00+00:00", "25.10. 02:30 CEST"),
                    ("2026-10-25T01:30:00+00:00", "25.10. 02:30 CET"),
                ]:
                    for key in ("start", "new_start"):
                        data = {key: stamp, "revision": 1}
                        res = Template(msg, hass).async_render(
                            {"trigger": {"event": {"data": data}}}
                        )
                        assert expected in res
    finally:
        dt_util.set_default_time_zone(original)


def test_parallel_store(tmp_path):
    asyncio.run(_parallel_store(str(tmp_path)))


async def _parallel_store(folder):
    from custom_components.fra_betriebsrichtung.events import FraEvents
    from custom_components.fra_betriebsrichtung.models import (
        ForecastSlot,
        FraBetriebsrichtungData,
    )

    hass = HomeAssistant(folder)
    t = datetime(2026, 1, 1, 14, tzinfo=UTC)
    minute = timedelta(minutes=1)

    def slot(left, right, direction):
        return ForecastSlot(
            "",
            "",
            direction,
            start_iso=(t + left * minute).isoformat(),
            end_iso=(t + right * minute).isoformat(),
        )

    data = FraBetriebsrichtungData(
        current_direction="BR 25",
        forecast_slots=(slot(-60, 0, "BR 25"), slot(0, 60, "BR 07")),
    )
    events = FraEvents(hass, "BR 07", 60, (15,))
    await events.async_load(hass, "parallel")
    events.check_warning(data, t - 45 * minute)
    data = replace(
        data,
        forecast_slots=(
            slot(-60, -15, "BR 25"),
            slot(-15, -5, "BR 07"),
            slot(-5, 30, "BR 25"),
            slot(30, 60, "BR 07"),
        ),
    )
    for m in (-35, -14):
        events.check_warning(data, t + m * minute)
    await events.async_flush()
    restored = FraEvents(hass, "BR 07", 60, (15,))
    await restored.async_load(hass, "parallel")
    assert len(restored.all_warning_diagnostics) == 2
    assert restored.snapshot() == events.snapshot()
    restored.update(None, data, t - 13 * minute)
    assert restored.snapshot() == events.snapshot()
    restored.check_warning(data, t + 15 * minute)
    assert len(restored.all_warning_diagnostics) == 1
    assert restored.warning_attributes["warning_revision"] == 2
    assert (
        restored.warning_attributes["warning_id"]
        == events.warning_attributes["warning_id"]
    )
    await restored.async_flush()
