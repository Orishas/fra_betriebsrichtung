"""Entity and diagnostics tests for FRA Betriebsrichtung."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from datetime import datetime
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from homeassistant.exceptions import HomeAssistantError

from custom_components.fra_betriebsrichtung import (
    _async_handle_refresh,
    _refresh_response,
    async_setup,
)
from custom_components.fra_betriebsrichtung.binary_sensor import (
    BINARY_SENSORS,
    BinarySensorRenderConfig,
    FraBinarySensor,
)
from custom_components.fra_betriebsrichtung.const import (
    CONF_NOISE_DIRECTION,
    CONF_WARNING_MINUTES,
    DIRECTION_BR07,
    DIRECTION_BR25,
    DOMAIN,
    EVENT_DIRECTION_CHANGED,
    EVENT_FORECAST_CHANGED,
    EVENT_NOISE_STARTED,
    EVENT_NOISE_WARNING,
    EVENT_SOURCE_CHANGED,
)
from custom_components.fra_betriebsrichtung.diagnostics import (
    async_get_config_entry_diagnostics,
)
from custom_components.fra_betriebsrichtung.entity import (
    configured_warning_minutes,
    first_forecast_slot,
    next_noise_slot,
    slot_matches_direction,
    suggested_object_id,
)
from custom_components.fra_betriebsrichtung.events import FraEvents
from custom_components.fra_betriebsrichtung.models import (
    ForecastSlot,
    FraBetriebsrichtungData,
    SourceHealth,
)
from custom_components.fra_betriebsrichtung.sensor import (
    SENSORS,
    FraBetriebsrichtungSensor,
    FraNextAircraftNoiseSensor,
)

BERLIN = ZoneInfo("Europe/Berlin")
EARLY_NOW = datetime(2026, 4, 22, 5, 15, tzinfo=BERLIN)
MIDDAY_NOW = datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN)
AFTERNOON_NOW = datetime(2026, 4, 22, 13, 30, tzinfo=BERLIN)


def _patch_entity_now(monkeypatch, value: datetime) -> None:
    from custom_components.fra_betriebsrichtung import binary_sensor, entity, sensor

    monkeypatch.setattr(binary_sensor.dt_util, "now", lambda: value)
    monkeypatch.setattr(sensor.dt_util, "now", lambda: value)
    monkeypatch.setattr(entity.dt_util, "now", lambda: value)


def _slots() -> tuple[ForecastSlot, ...]:
    return (
        ForecastSlot(
            start="06:00",
            end="14:00",
            direction=DIRECTION_BR07,
            date="2026-04-22",
            start_iso="2026-04-22T06:00:00+02:00",
            end_iso="2026-04-22T14:00:00+02:00",
        ),
        ForecastSlot(
            start="14:00",
            end="22:00",
            direction=DIRECTION_BR25,
            date="2026-04-22",
            start_iso="2026-04-22T14:00:00+02:00",
            end_iso="2026-04-22T22:00:00+02:00",
        ),
    )


def _data() -> FraBetriebsrichtungData:
    return FraBetriebsrichtungData(
        current_direction=DIRECTION_BR25,
        current_since_start="2026-04-22T06:00:00+02:00",
        current_duration_minutes=360,
        forecast_summary="BR 07 ab 06:00",
        forecast_slots=_slots(),
        source="test",
        last_update="2026-04-22T06:05:00+02:00",
        health=SourceHealth(
            primary_ok=True,
            fallback_ok=None,
            fallback_used=False,
            last_success="2026-04-22T06:05:00+02:00",
            errors=(),
        ),
    )


def _entry(
    data: FraBetriebsrichtungData,
    noise_direction: str,
    warning_minutes: int = 60,
):
    return SimpleNamespace(
        options={
            CONF_NOISE_DIRECTION: noise_direction,
            CONF_WARNING_MINUTES: warning_minutes,
        },
        runtime_data=SimpleNamespace(coordinator=SimpleNamespace(data=data)),
    )


def _binary_sensor(entry, key: str) -> FraBinarySensor:
    description = next(desc for desc in BINARY_SENSORS if desc.key == key)
    return FraBinarySensor(entry, entry.runtime_data.coordinator, description)


def test_aircraft_noise_binary_sensor_matches_current_direction(monkeypatch) -> None:
    """Aircraft noise sensor is on when current direction matches the noise direction."""
    _patch_entity_now(monkeypatch, EARLY_NOW)
    data = _data()
    entry = _entry(data, DIRECTION_BR25)
    sensor = _binary_sensor(entry, "aircraft_noise")

    assert sensor.available is True
    assert sensor.is_on is True
    assert sensor.extra_state_attributes["current_direction"] == DIRECTION_BR25


def test_next_aircraft_noise_sensor_finds_next_matching_slot(monkeypatch) -> None:
    """Next aircraft noise sensor returns the next forecast slot matching local noise."""
    _patch_entity_now(monkeypatch, MIDDAY_NOW)
    data = _data()
    entry = _entry(data, DIRECTION_BR25)
    sensor = FraNextAircraftNoiseSensor(entry, entry.runtime_data.coordinator)

    assert next_noise_slot(data, DIRECTION_BR25, MIDDAY_NOW) == data.forecast_slots[1]
    assert sensor.native_value.isoformat() == "2026-04-22T14:00:00+02:00"
    assert sensor.extra_state_attributes["direction"] == DIRECTION_BR25
    assert sensor.extra_state_attributes["date"] == "2026-04-22"


def test_aircraft_noise_warning_sensor_uses_warning_window(monkeypatch) -> None:
    """Aircraft noise warning sensor is on inside the configured warning window."""
    _patch_entity_now(monkeypatch, EARLY_NOW)
    data = _data()
    entry = _entry(data, DIRECTION_BR07, warning_minutes=60)
    sensor = _binary_sensor(entry, "aircraft_noise_warning")

    assert configured_warning_minutes(entry) == 60
    assert sensor.available is True
    assert sensor.is_on is True
    assert sensor.extra_state_attributes["starts_in_minutes"] == 45


def test_aircraft_noise_warning_sensor_is_off_when_noise_is_already_active(
    monkeypatch,
) -> None:
    """Aircraft noise warning sensor is off when current noise is already active."""
    _patch_entity_now(monkeypatch, AFTERNOON_NOW)
    data = _data()
    entry = _entry(data, DIRECTION_BR25, warning_minutes=60)
    sensor = _binary_sensor(entry, "aircraft_noise_warning")

    assert sensor.is_on is False


def test_next_helpers_skip_past_slots(monkeypatch) -> None:
    """Next helpers ignore already-started forecast slots."""
    _patch_entity_now(monkeypatch, MIDDAY_NOW)
    data = FraBetriebsrichtungData(
        current_direction=DIRECTION_BR25,
        forecast_slots=(
            ForecastSlot(
                start="06:00",
                end="14:00",
                direction=DIRECTION_BR07,
                date="2026-04-22",
                start_iso="2026-04-22T06:00:00+02:00",
                end_iso="2026-04-22T14:00:00+02:00",
            ),
            ForecastSlot(
                start="14:00",
                end="22:00",
                direction=DIRECTION_BR25,
                date="2026-04-22",
                start_iso="2026-04-22T14:00:00+02:00",
                end_iso="2026-04-22T22:00:00+02:00",
            ),
            ForecastSlot(
                start="22:00",
                end="06:00",
                direction=DIRECTION_BR07,
                date="2026-04-22",
                start_iso="2026-04-22T22:00:00+02:00",
                end_iso="2026-04-23T06:00:00+02:00",
            ),
        ),
    )

    assert first_forecast_slot(data, MIDDAY_NOW) == data.forecast_slots[1]
    assert next_noise_slot(data, DIRECTION_BR07, MIDDAY_NOW) == data.forecast_slots[2]


def test_slot_matches_combined_direction() -> None:
    """Slots with combined directions match either included direction."""
    slot = ForecastSlot("22:00", "06:00", "BR 07 / BR 25")

    assert slot_matches_direction(slot, DIRECTION_BR07) is True
    assert slot_matches_direction(slot, DIRECTION_BR25) is True


def test_diagnostics_uses_sanitized_data_only() -> None:
    """Diagnostics expose normalized data but no raw HTML payloads."""
    diagnostics = asyncio.run(
        async_get_config_entry_diagnostics(None, _entry(_data(), DIRECTION_BR25))
    )

    text = repr(diagnostics).lower()
    assert "<html" not in text
    assert "data-graph" not in text
    assert diagnostics["options"]["warning_minutes"] == 60
    assert diagnostics["data"]["forecast_slots"][0]["date"] == "2026-04-22"
    assert diagnostics["data"]["errors"] == []
    assert diagnostics["options"]["extra_warnings"] == []
    assert diagnostics["data"]["verified_samples"] == 0


def test_current_direction_sensor_omits_pruned_attributes(monkeypatch) -> None:
    """The current direction sensor no longer exposes current_since."""
    _patch_entity_now(monkeypatch, EARLY_NOW)
    current_description = next(d for d in SENSORS if d.key == "current_direction")
    sensor = FraBetriebsrichtungSensor(
        SimpleNamespace(data=_data()), current_description
    )

    attrs = sensor.extra_state_attributes
    assert "current_since" not in attrs
    assert attrs["current_since_start"] == "2026-04-22T06:00:00+02:00"
    assert attrs["current_duration_minutes"] == 360


def test_forecast_sensor_omits_pruned_attributes(monkeypatch) -> None:
    """The forecast sensor no longer exposes summary or next_slot_label."""
    _patch_entity_now(monkeypatch, EARLY_NOW)
    forecast_description = next(d for d in SENSORS if d.key == "forecast")
    sensor = FraBetriebsrichtungSensor(
        SimpleNamespace(data=_data()), forecast_description
    )

    attrs = sensor.extra_state_attributes
    assert "summary" not in attrs
    assert "next_slot_label" not in attrs
    assert attrs["next_slot"]["direction"] == DIRECTION_BR07
    assert len(attrs["slots"]) == 2
    assert attrs["last_success"] == _data().last_success


def test_entity_attributes_do_not_expose_health_fields(monkeypatch) -> None:
    """Normal entity attributes omit source health diagnostics."""
    _patch_entity_now(monkeypatch, EARLY_NOW)
    health_keys = {
        "primary_ok",
        "fallback_ok",
        "fallback_used",
        "errors",
    }
    entry = _entry(_data(), DIRECTION_BR07)
    entities = (
        FraBetriebsrichtungSensor(SimpleNamespace(data=_data()), SENSORS[0]),
        FraBetriebsrichtungSensor(SimpleNamespace(data=_data()), SENSORS[1]),
        FraNextAircraftNoiseSensor(entry, entry.runtime_data.coordinator),
        _binary_sensor(entry, "aircraft_noise"),
        _binary_sensor(entry, "aircraft_noise_warning"),
    )

    for entity in entities:
        assert health_keys.isdisjoint(entity.extra_state_attributes)


def test_suggested_object_ids_are_device_relative() -> None:
    """Suggested object ids avoid duplicating the device/domain prefix."""
    entry = _entry(_data(), DIRECTION_BR07)
    entities = (
        FraBetriebsrichtungSensor(SimpleNamespace(data=_data()), SENSORS[0]),
        FraBetriebsrichtungSensor(SimpleNamespace(data=_data()), SENSORS[1]),
        FraNextAircraftNoiseSensor(entry, entry.runtime_data.coordinator),
        _binary_sensor(entry, "aircraft_noise"),
        _binary_sensor(entry, "aircraft_noise_warning"),
    )

    assert suggested_object_id("forecast") == "betriebsrichtung_forecast"
    assert [entity.suggested_object_id for entity in entities] == [
        "betriebsrichtung_current_direction",
        "betriebsrichtung_forecast",
        "betriebsrichtung_next_aircraft_noise",
        "betriebsrichtung_aircraft_noise",
        "betriebsrichtung_aircraft_noise_warning",
    ]
    assert all(
        not entity.suggested_object_id.startswith(f"{DOMAIN}_") for entity in entities
    )
    assert [f"fra_{entity.suggested_object_id}" for entity in entities] == [
        f"{DOMAIN}_current_direction",
        f"{DOMAIN}_forecast",
        f"{DOMAIN}_next_aircraft_noise",
        f"{DOMAIN}_aircraft_noise",
        f"{DOMAIN}_aircraft_noise_warning",
    ]
    assert [entity._attr_unique_id for entity in entities] == [
        f"{DOMAIN}_current_direction",
        f"{DOMAIN}_forecast",
        f"{DOMAIN}_next_aircraft_noise",
        f"{DOMAIN}_aircraft_noise",
        f"{DOMAIN}_aircraft_noise_warning",
    ]


def test_last_success_does_not_affect_data_equality() -> None:
    """Volatile last_success does not bypass coordinator equality checks."""
    data = _data()
    updated = replace(
        data,
        health=replace(
            data.health,
            last_success="2026-04-22T06:35:00+02:00",
        ),
    )

    assert data == updated


def test_direction_changed_event_fires_once_for_real_change(monkeypatch) -> None:
    """Direction change event is skipped on setup and fired once on real changes."""
    _patch_entity_now(monkeypatch, EARLY_NOW)

    class Bus:
        def __init__(self) -> None:
            self.events = []

        def async_fire(self, event_type, event_data) -> None:
            self.events.append((event_type, event_data))

    bus = Bus()
    events = FraEvents(SimpleNamespace(bus=bus), DIRECTION_BR25, 60)
    data = _data()
    initial = replace(data, current_direction=DIRECTION_BR07)
    events.update(None, initial, EARLY_NOW)
    events.update(initial, data, EARLY_NOW)
    events.update(data, data, EARLY_NOW)

    assert len(bus.events) == 3
    assert bus.events[2][0].endswith("quiet_warning")
    event_type, event_data = bus.events[0]
    assert bus.events[1] == (EVENT_NOISE_STARTED, event_data)
    assert event_type == EVENT_DIRECTION_CHANGED
    assert event_data["old_direction"] == DIRECTION_BR07
    assert event_data["new_direction"] == DIRECTION_BR25
    assert event_data["noise_active"] is True
    assert event_data["next_slot"] == data.forecast_slots[0].as_dict()
    assert "current_since" not in event_data


def _tracker():
    calls = []
    bus = SimpleNamespace(
        async_fire=lambda name, payload: calls.append((name, payload))
    )
    return FraEvents(SimpleNamespace(bus=bus), DIRECTION_BR07, 60), calls


def test_initial_warning_and_repeated_forecast_are_silent():
    events, calls = _tracker()
    data = _data()
    events.update(None, data, EARLY_NOW)
    events.check_warning(data, EARLY_NOW)
    refreshed = replace(data, last_update="later", current_duration_minutes=361)
    events.update(data, refreshed, EARLY_NOW)
    assert calls == []


def test_warning_is_deduplicated_by_start_across_source_changes():
    events, calls = _tracker()
    data = _data()
    before = EARLY_NOW.replace(hour=4)
    events.update(None, data, before)
    events.check_warning(data, EARLY_NOW)
    fallback = replace(data, current_direction=None, source="other")
    events.update(data, fallback, EARLY_NOW)
    events.update(fallback, data, EARLY_NOW)
    assert [name for name, _ in calls] == [
        EVENT_NOISE_WARNING,
        EVENT_SOURCE_CHANGED,
        EVENT_SOURCE_CHANGED,
    ]
    assert calls[0][1]["starts_in_minutes"] == 45
    assert calls[0][1]["next_slot"] == data.forecast_slots[0].as_dict()
    assert calls[1][1]["old_source"] == data.source
    assert calls[1][1]["new_source"] == fallback.source


def test_revised_start_can_trigger_a_new_warning():
    events, calls = _tracker()
    data = _data()
    events.update(None, data, EARLY_NOW)
    new_slot = replace(
        _slots()[0], start="06:10", start_iso="2026-04-22T06:10:00+02:00"
    )
    revised = replace(data, forecast_slots=(new_slot,))
    events.update(data, revised, EARLY_NOW)
    events.check_warning(revised, EARLY_NOW)
    assert [name for name, _ in calls] == [EVENT_FORECAST_CHANGED, EVENT_NOISE_WARNING]
    assert calls[0][1]["new_slots"] == [new_slot.as_dict()]
    assert calls[1][1]["starts_in_minutes"] == 55


def test_forecast_only_start_does_not_invent_direction_events():
    events, calls = _tracker()
    data = _data()
    fallback = replace(data, current_direction=None)
    events.update(None, fallback, EARLY_NOW)
    events.check_warning(fallback, EARLY_NOW)
    events.update(fallback, data, MIDDAY_NOW)
    assert calls == []


def test_summary_direction_ignores_publication_time():
    events, calls = _tracker()
    data = replace(_data(), forecast_slots=())
    events.update(None, data, EARLY_NOW)
    refreshed = replace(data, forecast_summary="BR 07 (06:12)")
    events.update(data, refreshed, EARLY_NOW)
    assert not calls
    events.update(refreshed, replace(data, forecast_summary="BR 25"), EARLY_NOW)
    assert [name for name, _ in calls] == [EVENT_FORECAST_CHANGED]
    assert calls[0][1]["new_summary_direction"] == DIRECTION_BR25


def _service_hass(*entries):
    """Expose loaded entries via the HA config entry manager."""
    return SimpleNamespace(
        config_entries=SimpleNamespace(async_loaded_entries=lambda domain: entries)
    )


def test_refresh_service_returns_response_and_refreshes(monkeypatch) -> None:
    """Manual refresh action refreshes the coordinator and returns response data."""
    _patch_entity_now(monkeypatch, EARLY_NOW)

    class Coordinator:
        def __init__(self) -> None:
            self.data = _data()
            self.refreshed = False

        async def async_refresh(self) -> None:
            self.refreshed = True
            self.last_update_success = True

    coordinator = Coordinator()
    entry = SimpleNamespace(
        options={CONF_NOISE_DIRECTION: DIRECTION_BR25},
        runtime_data=SimpleNamespace(coordinator=coordinator),
    )
    hass = _service_hass(entry)

    response = asyncio.run(
        _async_handle_refresh(hass, SimpleNamespace(return_response=True))
    )

    assert coordinator.refreshed is True
    assert response["current_direction"] == DIRECTION_BR25
    assert response["forecast_direction"] == DIRECTION_BR07
    assert response["noise_active"] is True
    assert response["next_noise_slot"] == _slots()[1].as_dict()
    assert "forecast_noise_active" not in response
    assert "next_direction_change" not in response
    assert "error" not in response


async def _noop_async(*args, **kwargs) -> None:
    """Accept any static path registration."""


async def _run_in_executor(func, *args):
    """Run a blocking call inline for tests."""
    return func(*args)


def test_refresh_service_is_registered_in_async_setup() -> None:
    """Manual refresh action is registered during integration setup."""

    class Services:
        def __init__(self) -> None:
            self.calls = []

        def async_register(self, *args, **kwargs) -> None:
            self.calls.append((args, kwargs))

    services = Services()
    hass = SimpleNamespace(
        data={},
        services=services,
        http=SimpleNamespace(async_register_static_paths=_noop_async),
        async_add_executor_job=_run_in_executor,
    )

    assert asyncio.run(async_setup(hass, {})) is True
    args, kwargs = services.calls[0]
    assert args[:2] == (DOMAIN, "refresh")
    assert kwargs["supports_response"] == "optional"


def test_refresh_service_without_loaded_entry_raises() -> None:
    """Manual refresh action raises instead of hiding missing entries."""
    hass = _service_hass()

    with pytest.raises(HomeAssistantError):
        asyncio.run(_async_handle_refresh(hass, SimpleNamespace(return_response=True)))


def test_binary_sensor_does_not_shadow_entity_context() -> None:
    """Regression: ``Entity._context`` must remain the HA Context slot.

    Earlier versions exposed a ``BinarySensorContext`` dataclass via a
    ``_context`` property, which collided with the reserved attribute
    ``homeassistant.helpers.entity.Entity._context``. HA writes the
    state-change ``Context`` there, then reads ``.user_id`` / ``.parent_id``
    / ``._as_dict`` during state serialisation — which crashed with
    ``AttributeError`` on every ``/api/states`` request.
    """
    entry = _entry(_data(), DIRECTION_BR25, warning_minutes=42)
    sensor = _binary_sensor(entry, "aircraft_noise")

    # The render config lives on a non-reserved attribute.
    assert isinstance(sensor._render_config, BinarySensorRenderConfig)
    assert sensor._render_config.noise_direction == DIRECTION_BR25
    assert sensor._render_config.warning_minutes == 42

    # ``_context`` must NOT carry the integration's render config — that
    # attribute name belongs to HA's Entity.Context slot. (Whether HA later
    # writes a real Context there is HA's business.)
    assert not isinstance(getattr(sensor, "_context", None), BinarySensorRenderConfig)
    # The class itself must not redefine ``_context`` as a property either,
    # otherwise HA's ``Entity._context = context`` assignment would fail.
    assert not isinstance(type(sensor).__dict__.get("_context"), property)


def test_refresh_service_refresh_failure_raises() -> None:
    """Manual refresh action raises when coordinator refresh fails."""

    class Coordinator:
        data = _data()

        async def async_refresh(self) -> None:
            self.last_update_success = False
            self.last_exception = RuntimeError("network failed")

    entry = SimpleNamespace(
        options={CONF_NOISE_DIRECTION: DIRECTION_BR25},
        runtime_data=SimpleNamespace(coordinator=Coordinator()),
    )
    hass = _service_hass(entry)

    with pytest.raises(HomeAssistantError):
        asyncio.run(_async_handle_refresh(hass, SimpleNamespace(return_response=True)))


def test_last_active_forecast_stays_visible_without_a_future_start(monkeypatch):
    data = replace(_data(), forecast_slots=_slots()[:1])
    forecast = FraBetriebsrichtungSensor(SimpleNamespace(data=data), SENSORS[1])
    _patch_entity_now(monkeypatch, MIDDAY_NOW)
    assert forecast.available and forecast.native_value == DIRECTION_BR07
    assert "next_slot" not in forecast.extra_state_attributes
    assert first_forecast_slot(data) is None
    assert next_noise_slot(data, DIRECTION_BR07) is None
    response = _refresh_response(data, DIRECTION_BR07)
    assert response["forecast_direction"] == forecast.native_value
    assert response["next_noise_slot"] is None
    _patch_entity_now(monkeypatch, MIDDAY_NOW.replace(hour=14))
    assert not forecast.available
    assert _refresh_response(data, DIRECTION_BR07)["forecast_direction"] is None


def test_reordered_duplicates_keep_earliest_warning():
    events, calls = _tracker()
    data = _data()
    first, second = _slots()
    messy = replace(data, forecast_slots=(second, first, first)).usable_at(EARLY_NOW)
    assert messy.forecast_slots == (first, second)
    events.update(None, messy, EARLY_NOW.replace(hour=4))
    events.check_warning(messy, EARLY_NOW)
    assert calls[0][1]["starts_in_minutes"] == 45


def test_moving_start_does_not_hide_real_changes():
    events, calls = _tracker()
    first, second = _slots()
    data = _data()
    events.update(None, data, MIDDAY_NOW)
    moved = replace(first, start="11:00", start_iso="2026-04-22T11:00:00+02:00")
    revised = replace(data, forecast_slots=(moved, second))
    events.update(data, revised, MIDDAY_NOW)
    assert not calls
    changed = replace(second, direction=DIRECTION_BR07)
    events.update(revised, replace(data, forecast_slots=(moved, changed)), MIDDAY_NOW)
    assert calls[0][0] == EVENT_FORECAST_CHANGED
    assert calls[0][1]["new_direction"] == DIRECTION_BR07
    assert calls[0][1]["previous_direction"] == DIRECTION_BR25
    assert calls[0][1]["affects_next_noise"] is True


def test_forecast_event_ignores_expiry_but_reports_new_gaps():
    events, calls = _tracker()
    data = _data()
    first, second = _slots()
    only_second = replace(data, forecast_slots=(second,))
    events.update(data, only_second, AFTERNOON_NOW.replace(hour=15))
    assert not calls
    events.update(data, only_second, MIDDAY_NOW)
    assert calls[-1][1]["change_type"] == "removed"
    assert calls[-1][1]["first_changed_slot"] == first.as_dict()
    events.update(only_second, data, MIDDAY_NOW)
    assert calls[-1][1]["change_type"] == "added"


def test_equivalent_segments_and_shifted_forecasts():
    events, calls = _tracker()
    first, _ = _slots()
    data = replace(_data(), forecast_slots=(first,))
    split = replace(
        data,
        forecast_slots=(
            replace(first, end="10:00", end_iso="2026-04-22T10:00:00+02:00"),
            replace(first, start="10:00", start_iso="2026-04-22T10:00:00+02:00"),
        ),
    )
    events.update(None, data, EARLY_NOW)
    events.update(data, split, EARLY_NOW)
    assert not calls
    later = replace(_slots()[1], direction=first.direction)
    events.update(split, replace(data, forecast_slots=(later,)), EARLY_NOW)
    assert calls[0][1]["change_type"] == "timing"
    assert calls[0][1]["shift_minutes"] == 480


def test_retract_only_announced_warnings_with_positive_evidence():
    tracker, calls = _tracker()
    data = _data()
    tracker.update(None, data, EARLY_NOW.replace(hour=4))
    tracker.check_warning(data, EARLY_NOW)
    empty = replace(data, forecast_slots=())
    tracker.update(data, empty, EARLY_NOW)
    assert not any(name.endswith("cancelled") for name, _ in calls)
    changed = replace(_slots()[0], direction=DIRECTION_BR25)
    tracker.update(empty, replace(data, forecast_slots=(changed,)), EARLY_NOW)
    assert calls[-1][0].endswith("noise_warning_cancelled")


def test_announced_warning_shift_and_quiet():
    tracker, calls = _tracker()
    data = _data()
    tracker.update(None, data, EARLY_NOW.replace(hour=4))
    tracker.check_warning(data, EARLY_NOW)
    moved = replace(_slots()[1], direction=DIRECTION_BR07)
    revised = replace(
        data, forecast_slots=(replace(_slots()[0], direction=DIRECTION_BR25), moved)
    )
    tracker.update(data, revised, EARLY_NOW)
    assert calls[-1][0].endswith("noise_rescheduled")
    assert calls[-1][1]["shift_minutes"] == 480
    tracker.check_warning(
        replace(data, current_direction=DIRECTION_BR07), AFTERNOON_NOW
    )
    assert calls[-1][0].endswith("quiet_warning")


def test_partial_history_keeps_missing_hours_unknown():
    from custom_components.fra_betriebsrichtung.history import Observation
    from custom_components.fra_betriebsrichtung.metrics import exposure

    data = _data()
    assert exposure(data, MIDDAY_NOW, DIRECTION_BR07, "noise_today")[0] is None
    data = replace(
        data,
        observed_periods=(
            Observation(MIDDAY_NOW.replace(hour=8), MIDDAY_NOW, DIRECTION_BR07),
        ),
    )
    hours, attrs = exposure(data, MIDDAY_NOW, DIRECTION_BR07, "noise_today")
    assert hours == 4 and not attrs["complete"] and attrs["covered_minutes"] == 240


def test_multiple_explicit_alerts_do_not_repeat():
    calls = []
    bus = SimpleNamespace(
        async_fire=lambda name, payload: calls.append(payload["warning_minutes"])
    )
    tracker = FraEvents(SimpleNamespace(bus=bus), DIRECTION_BR07, 60, (15, 120, 60))
    data = _data()
    tracker.update(None, data, EARLY_NOW.replace(hour=3))
    for h, m in [(4, 0), (4, 1), (5, 0), (5, 1), (5, 45), (5, 46)]:
        tracker.check_warning(data, EARLY_NOW.replace(hour=h, minute=m))
    assert calls == [120, 60, 15]


def test_warning_returning_to_prior_start_preserves_threshold_history():
    tracker, calls = _tracker()
    data = _data()
    first, second = _slots()
    delayed = replace(
        data,
        forecast_slots=(
            replace(first, direction=DIRECTION_BR25),
            replace(second, direction=DIRECTION_BR07),
        ),
    )
    tracker.update(None, data, EARLY_NOW.replace(hour=4))
    tracker.check_warning(data, EARLY_NOW)
    tracker.update(data, delayed, EARLY_NOW)
    tracker.update(delayed, data, EARLY_NOW)
    assert sum(name == EVENT_NOISE_WARNING for name, _ in calls) == 1
    assert [p["shift_minutes"] for n, p in calls if n.endswith("rescheduled")] == [
        480,
        -480,
    ]


def test_split_does_not_mask_later_direction_change():
    tracker, calls = _tracker()
    first, second = _slots()
    change = replace(second, direction=DIRECTION_BR07)
    revised = replace(
        _data(),
        forecast_slots=(
            replace(first, end="10:00", end_iso="2026-04-22T10:00:00+02:00"),
            replace(first, start="10:00", start_iso="2026-04-22T10:00:00+02:00"),
            change,
        ),
    )
    tracker.update(_data(), revised, EARLY_NOW)
    event = calls[0][1]
    assert event["change_type"] == "direction"
    assert event["previous_direction"] == DIRECTION_BR25
    assert event["new_direction"] == DIRECTION_BR07
    assert event["first_changed_slot"] == change.as_dict()
    assert len(event["new_slots"]) == 3


def test_adjacent_identical_forecasts_do_not_restart_noise_or_quiet():
    from custom_components.fra_betriebsrichtung.metrics import upcoming

    first, second = _slots()
    continuation = replace(second, direction=DIRECTION_BR07)
    data = replace(_data(), forecast_slots=(first, continuation))
    tracker, calls = _tracker()
    tracker.check_warning(data, AFTERNOON_NOW)
    assert not calls
    assert next_noise_slot(data, DIRECTION_BR07, AFTERNOON_NOW) is None
    boundary = AFTERNOON_NOW.replace(hour=14, minute=0)
    assert upcoming(data, boundary, DIRECTION_BR25, quiet=True) is None
    gap = replace(continuation, start="14:15", start_iso="2026-04-22T14:15:00+02:00")
    assert (
        next_noise_slot(
            replace(data, forecast_slots=(first, gap)), DIRECTION_BR07, AFTERNOON_NOW
        )
        == gap
    )
