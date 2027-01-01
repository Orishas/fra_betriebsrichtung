"""Regression cases for warning revisions, transitions and clock handling."""

import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from custom_components.fra_betriebsrichtung import parser, sensor
from custom_components.fra_betriebsrichtung.events import FraEvents
from custom_components.fra_betriebsrichtung.history import DirectionHistory, Observation
from custom_components.fra_betriebsrichtung.models import ForecastSlot
from custom_components.fra_betriebsrichtung.models import (
    FraBetriebsrichtungData as Data,
)

N, Q = "BR 07", "BR 25"
T = datetime(2026, 1, 1, 14, tzinfo=UTC)


def slot(start, end, direction):
    return ForecastSlot(
        "", "", direction, start_iso=start.isoformat(), end_iso=end.isoformat()
    )


def forecast(quiet, shift=0):
    current, target = (N, Q) if quiet else (Q, N)
    start = T + timedelta(minutes=shift)
    return Data(
        current_direction=current,
        forecast_slots=(
            slot(T - timedelta(hours=6), start, current),
            slot(start, T + timedelta(hours=6), target),
        ),
    )


def tracker(extras=()):
    calls = []

    def capture(name, payload):
        if not name.endswith("forecast_changed"):
            calls.append((name.removeprefix("fra_betriebsrichtung_"), payload))

    return FraEvents(
        SimpleNamespace(bus=SimpleNamespace(async_fire=capture)), N, 60, extras
    ), calls


@pytest.mark.parametrize("quiet", [True, False])
def test_revision_roundtrip_and_explicit_reinstatement(quiet):
    kind = "quiet" if quiet else "noise"
    events, calls = tracker((15,))
    a, b = forecast(quiet), forecast(quiet, 15)
    now = T - timedelta(minutes=40)
    events.update(None, a, T - timedelta(hours=2))
    events.check_warning(a, now)
    events.update(a, b, now)
    events.update(b, a, now)
    assert [n for n, _ in calls] == [
        f"{kind}_warning",
        f"{kind}_rescheduled",
        f"{kind}_warning",
        f"{kind}_rescheduled",
    ]
    gap = replace(a, forecast_slots=())
    events.update(a, gap, now)
    events.update(gap, a, now)
    assert len(calls) == 4
    cancelled = replace(
        a, forecast_slots=(slot(now, T + timedelta(hours=6), a.current_direction),)
    )
    events.update(a, cancelled, now)
    events.update(cancelled, a, now)
    events.update(a, a, now)
    assert [n for n, _ in calls[4:]] == [
        f"{kind}_warning_cancelled",
        f"{kind}_warning_restored",
    ]
    assert len({p["warning_id"] for _, p in calls}) == 1
    assert [p["revision"] for _, p in calls] == list(range(1, 7))
    events.check_warning(a, T - timedelta(minutes=15))
    assert len(calls) == (6 if quiet else 7)
    if not quiet:
        assert calls[-1][1]["warning_minutes"] == 15


def test_partial_overlap_never_rewrites_history():
    history = object.__new__(DirectionHistory)
    history.periods = [Observation(T - timedelta(hours=6), T - timedelta(hours=2), Q)]
    history.store = AsyncMock()
    report = Data(
        current_direction=N, current_since_start=(T - timedelta(hours=5)).isoformat()
    )
    assert history.contradicts_history(report)
    old = tuple(history.periods)
    assert asyncio.run(history.async_record(report, T)) == old
    history.store.async_save.assert_not_awaited()


def test_invalid_fallback_leap_day_does_not_discard_neighbours(monkeypatch):
    class Fixed(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2028, 12, 30, 12, tzinfo=tz)

    monkeypatch.setattr(parser, "datetime", Fixed)
    assert parser._datetime_from_fallback_label("29.02 06:00") is None
    assert parser._datetime_from_fallback_label("01.01 06:00").year == 2029
    assert parser._datetime_from_fallback_label("31.11 06:00") is None


def test_transition_exposes_both_times(monkeypatch):
    monkeypatch.setattr(sensor.dt_util, "now", lambda: T - timedelta(hours=4))
    mixed = T - timedelta(hours=3)
    data = Data(
        forecast_slots=(
            slot(mixed, T, "BR 07 / BR 25"),
            slot(T, T + timedelta(hours=2), N),
        )
    )
    assert data.phases is data.phases
    entity = sensor.FraNextAircraftNoiseSensor(
        SimpleNamespace(options={"noise_direction": N}), SimpleNamespace(data=data)
    )
    assert entity.native_value == mixed
    attrs = entity.extra_state_attributes
    assert attrs["transition"] is True
    assert attrs["possible_start"] == mixed.isoformat()
    assert attrs["single_direction_start"] == T.isoformat()


def test_repeated_conflict_only_adds_time_since_first_report():
    history = object.__new__(DirectionHistory)
    first = Observation(T - timedelta(hours=6), T - timedelta(hours=2), Q)
    history.periods = [first]
    history.store = AsyncMock()
    history._pending = None
    report = Data(
        current_direction=N, current_since_start=(T - timedelta(hours=5)).isoformat()
    )
    assert history.reconcile(report, T).current_direction is None
    history.clear_pending()
    assert history.reconcile(report, T).current_direction is None
    later = T + timedelta(minutes=30)
    checked = history.reconcile(report, later)
    assert checked.current_since_start == T.isoformat()
    assert checked.current_duration_minutes == 30
    assert asyncio.run(history.async_record(checked, later)) == (
        first,
        Observation(T, later, N),
    )
    assert history.reconcile(report, later).current_since_start == T.isoformat()
    assert history.reconcile(checked, later) == checked


def test_metrics_observations_and_availability(monkeypatch):
    from custom_components.fra_betriebsrichtung.models import SourceHealth

    monkeypatch.setattr(sensor.dt_util, "now", lambda: T)
    entry = SimpleNamespace(options={"noise_direction": N})
    hour = timedelta(hours=1)
    data = Data(
        current_direction=Q,
        current_since_start=(T - hour).isoformat(),
        source="test",
        health=SourceHealth(last_success=T.isoformat()),
        forecast_slots=(
            slot(T - hour, T + hour, Q),
            slot(T + hour, T + 2 * hour, N),
            slot(T + 2 * hour, T + 3 * hour, "BR 07 / BR 25"),
        ),
        observed_periods=(
            Observation(T - 25 * hour, T - 24 * hour, N),
            Observation(T - hour, T, Q),
        ),
    )
    coordinator = SimpleNamespace(data=data)
    for key, value in {
        "noise_yesterday": 1,
        "noise_last_7_days": 1,
        "noise_today": 0,
        "noise_forecast_today": 1,
        "current_duration": 60,
        "next_change": T + hour,
        "data_source": "test",
        "last_success": T,
    }.items():
        entity = sensor.FraMetricSensor(entry, coordinator, key)
        assert entity.suggested_object_id.endswith(key)
        assert entity.native_value == value
        if key.startswith("noise_"):
            assert entity.extra_state_attributes["complete"] is False
        else:
            assert entity.extra_state_attributes == {}
    current, forecast_entity = [
        sensor.FraBetriebsrichtungSensor(coordinator, d) for d in sensor.SENSORS
    ]
    assert current.native_value == Q
    coordinator.data = Data(forecast_summary="BR 07")
    assert forecast_entity.native_value == N
    assert (
        sensor.FraMetricSensor(entry, coordinator, "current_duration").native_value
        is None
    )
    for summary in ["abc", "x" * 300, None]:
        coordinator.data = Data(forecast_summary=summary)
        value = forecast_entity.native_value
        assert (
            value == summary if not summary or len(summary) < 250 else len(value) == 250
        )
    coordinator.data = None
    assert entity.native_value is None
    assert current.native_value is None and not current.extra_state_attributes
    assert not sensor.FraNextAircraftNoiseSensor(entry, coordinator).available


def test_flow_round_trip():
    from unittest.mock import Mock

    from custom_components.fra_betriebsrichtung.config_flow import (
        FraBetriebsrichtungConfigFlow,
    )

    flow = FraBetriebsrichtungConfigFlow()
    flow.async_set_unique_id = AsyncMock()
    flow._abort_if_unique_id_configured = Mock()
    flow.async_show_form = flow.async_create_entry = lambda **kw: kw
    schema = asyncio.run(flow.async_step_user())["data_schema"]
    options = schema(
        {"noise_direction": "br_25", "warning_minutes": 90, "extra_warnings": ["30"]}
    )
    entry = asyncio.run(flow.async_step_user(options))
    assert entry["options"]["noise_direction"] == Q
    edit = flow.async_get_options_flow(None)
    edit.config_entry = SimpleNamespace(options=entry["options"])
    edit.async_show_form = edit.async_create_entry = flow.async_show_form
    defaults = asyncio.run(edit.async_step_init())["data_schema"]({})
    assert defaults == options
    assert asyncio.run(edit.async_step_init(defaults))["data"] == entry["options"]


def test_invalid_samples_leave_other_forecasts_intact(monkeypatch):
    from custom_components.fra_betriebsrichtung.entity import (
        slot_start_datetime,
        starts_in_minutes,
    )
    from custom_components.fra_betriebsrichtung.metrics import upcoming

    invalid = ForecastSlot("", "", "BR 07", start_iso="invalid", end_iso=T.isoformat())
    assert invalid.bounds() is None and starts_in_minutes(invalid, T) is None
    assert slot_start_datetime(replace(invalid, start_iso=None)) is None
    assert slot(T, T, N).bounds() is None
    assert ForecastSlot("", "", N).bounds() is None
    assert upcoming(Data(), T, N, quiet=False) is None
    d = Data(
        current_direction=N,
        forecast_slots=(
            invalid,
            slot(T + timedelta(hours=1), T + timedelta(hours=2), Q),
        ),
    )
    assert upcoming(d, T, N, quiet=False) is None
    assert upcoming(d, T + timedelta(minutes=90), N, quiet=False) is None
    assert upcoming(d, T + timedelta(hours=3), N, quiet=True) is None
    assert parser._datetime_from_fallback_label(None) is None
    assert parser._datetime_from_fallback_label("unknown") is None
    assert parser._brp_slots({}) == ()
    assert parser.parse_fallback("window.BRP_CHARTS.push({invalid});") is None
    assert parser._parse_current_since_start("invalid") == (None, None)
    assert parser._parse_current_since_start("1. Fake 12:00") == (None, None)


def test_expired_alert_starts_new_identity_and_no_replay_after_gap():
    tracker1, calls = tracker()
    data = forecast(False)
    tracker1.check_warning(data, T - timedelta(minutes=40))
    tracker1.check_warning(data, T + timedelta(minutes=1))
    tracker1.check_warning(forecast(False, 60), T + timedelta(minutes=5))
    assert len(calls) == 2
    assert calls[0][1]["warning_id"] != calls[1][1]["warning_id"]
    assert calls[1][1]["revision"] == 1


def test_new_start_after_cancellation_is_not_a_restoration():
    events, calls = tracker()
    now = T - timedelta(minutes=20)
    a = forecast(False)
    events.check_warning(a, now)
    events.check_warning(
        Data(
            current_direction=Q, forecast_slots=(slot(now, T + timedelta(hours=1), Q),)
        ),
        now,
    )
    events.check_warning(forecast(False, 15), now)
    assert [n for n, _ in calls] == [
        "noise_warning",
        "noise_warning_cancelled",
        "noise_warning",
    ]
    assert calls[-1][1]["warning_id"] != calls[0][1]["warning_id"]


def test_bad_february_point_preserves_valid_wind_slots(monkeypatch):
    class Fixed(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2028, 12, 30, 12, tzinfo=tz)

    monkeypatch.setattr(parser, "datetime", Fixed)
    slots = parser._brp_slots(
        {
            "labels": ["29.02 06:00", "30.12 15:00", "01.01 00:00"],
            "positiveLabel": "Ostbetrieb",
            "negativeLabel": "Westbetrieb",
            "direction": [90, 90, -90],
            "wind": [10, 10, 10],
        }
    )
    assert [s.date for s in slots] == ["2028-12-30", "2029-01-01"]
