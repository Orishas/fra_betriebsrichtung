"""Regression cases for overlapping alerts and retained history boundaries."""

import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from custom_components.fra_betriebsrichtung.events import FraEvents
from custom_components.fra_betriebsrichtung.history import DirectionHistory, Observation
from custom_components.fra_betriebsrichtung.models import ForecastSlot
from custom_components.fra_betriebsrichtung.models import (
    FraBetriebsrichtungData as Data,
)

T = datetime(2026, 1, 1, 14, tzinfo=UTC)
M = timedelta(minutes=1)
N, Q = "BR 07", "BR 25"


def sample(quiet, offset=0, gap=False):
    current, target = (N, Q) if quiet else (Q, N)

    def slot(left, right, direction):
        return ForecastSlot(
            "", "", direction, start_iso=left.isoformat(), end_iso=right.isoformat()
        )

    if offset is None:
        return Data(
            current_direction=current,
            forecast_slots=(slot(T - 180 * M, T + 360 * M, current),),
        )
    start = T + offset * M
    return Data(
        current_direction=current,
        forecast_slots=(
            slot(T - 180 * M, T - 10 * M if gap else start, current),
            slot(start, T + 360 * M, target),
        ),
    )


def track():
    calls = []

    def capture(name, data):
        if not name.endswith("forecast_changed"):
            calls.append((name.removeprefix("fra_betriebsrichtung_"), data))

    return FraEvents(
        SimpleNamespace(bus=SimpleNamespace(async_fire=capture)), N, 60, (15,)
    ), calls


@pytest.mark.parametrize("quiet", [True, False])
@pytest.mark.parametrize("other", [15, 180])
def test_restore_after_intervening_start_and_restart(quiet, other):
    e, calls = track()
    for i, offset in enumerate([0, None, other, None]):
        e.check_warning(sample(quiet, offset), T - (44 - i) * M)
    first = calls[0][1]
    restarted, after = track()
    restarted.restore(e.snapshot())
    a = sample(quiet)
    restarted.update(None, a, T - 35 * M)
    restarted.check_warning(a, T - 20 * M)
    prefix = "quiet" if quiet else "noise"
    assert [name for name, _ in after] == [prefix + "_warning_restored"]
    assert after[0][1]["warning_id"] == first["warning_id"]
    assert after[0][1]["revision"] == 3
    restarted.check_warning(a, T - 15 * M)
    assert len(after) == (1 if quiet else 2)


@pytest.mark.parametrize("quiet", [True, False])
def test_gap_cannot_silently_change_start(quiet):
    e, calls = track()
    e.check_warning(sample(quiet), T - 40 * M)
    e.check_warning(sample(quiet, 15, True), T - 35 * M)
    assert len(calls) == 1
    assert e.warning_attributes["warning_state"] == "uncertain"
    assert e.warning_attributes["warning_start"] == T.isoformat()
    e.check_warning(sample(quiet), T - 30 * M)
    assert len(calls) == 1
    assert e.warning_attributes["warning_state"] == "announced"
    e.check_warning(sample(quiet, 15, True), T - 25 * M)
    e.check_warning(sample(quiet, 15), T - 20 * M)
    assert calls[1][0].endswith("rescheduled")
    assert calls[1][1]["shift_minutes"] == 15


def test_recovered_start_survives_retention():
    h = object.__new__(DirectionHistory)
    h.periods = [Observation(T - 360 * M, T - 120 * M, Q)]
    h.store = AsyncMock()
    h._pending = None
    new = Data(current_direction=N, current_since_start=(T - 300 * M).isoformat())
    safe = T - 60 * M
    assert h.reconcile(new, safe).current_direction is None
    for now in [
        safe + 30 * M,
        T + timedelta(days=7) - 120 * M,
        T + timedelta(days=7) - 90 * M,
    ]:
        checked = h.reconcile(new, now)
        assert checked.current_since_start == safe.isoformat()
        asyncio.run(h.async_record(checked, now))
    assert h.periods[0].start == safe


def test_settings_and_invalid_storage():
    events, _ = track()
    events.check_warning(sample(False), T - 40 * M)
    saved = events.snapshot()
    other = FraEvents(SimpleNamespace(bus=SimpleNamespace(async_fire=None)), N, 30)
    other.restore(saved)
    assert not other.warning_attributes
    saved["noise"]["alerts"] = [None, {"start": T.isoformat()}]
    saved["quiet"]["sent"] = None
    fresh, _ = track()
    fresh.restore(saved)
    assert not fresh.warning_attributes


def test_anchor_after_storage_reload():
    async def exercise():
        h = object.__new__(DirectionHistory)
        h.periods = [Observation(T - 360 * M, T - 120 * M, Q)]
        h.store = AsyncMock()
        h._pending = None
        data = Data(current_direction=N, current_since_start=(T - 300 * M).isoformat())
        h.reconcile(data, T - 60 * M)
        h.clear_pending()
        assert h.reconcile(data, T - 30 * M).current_direction is None
        await h.async_record(h.reconcile(data, T), T)
        restored = object.__new__(DirectionHistory)
        restored.periods = []
        restored.store = AsyncMock()
        restored.store.async_load.return_value = h.store.async_save.await_args.args[0]
        await restored.async_load()
        await restored.async_record(Data(), T + timedelta(days=8))
        assert not restored.periods
        assert (
            restored.reconcile(data, T + timedelta(days=8)).current_since_start
            == (T - 30 * M).isoformat()
        )

    asyncio.run(exercise())


@pytest.mark.parametrize("quiet", [True, False])
@pytest.mark.parametrize("window", [0, 60])
def test_identical_boundary_polls_and_reload(quiet, window):
    calls = []

    def create():
        bus = SimpleNamespace(async_fire=lambda name, data: calls.append((name, data)))
        return FraEvents(SimpleNamespace(bus=bus), N, window)

    tracker = create()
    data = sample(quiet)
    tracker.check_warning(data, T - M)
    tracker.check_warning(data, T)
    tracker.check_warning(data, T)
    again = create()
    again.restore(tracker.snapshot())
    again.check_warning(data, T)
    assert len(calls) == 1
    assert calls[0][1]["starts_in_minutes"] == (0 if not window else 1)
    again.check_warning(data, T + timedelta(microseconds=1))
    assert not again.warning_attributes


def test_revised_source_timestamp_cannot_fill_gap():
    async def exercise():
        h = object.__new__(DirectionHistory)
        h.periods = [Observation(T - 360 * M, T - 120 * M, Q)]
        h._pending = None
        h.store = AsyncMock()

        async def record(now, start):
            raw = Data(current_direction=N, current_since_start=start.isoformat())
            checked = h.reconcile(raw, now)
            await h.async_record(checked, now)
            return checked.current_since_start

        safe = T - 60 * M
        original = T - 300 * M
        assert await record(safe, original) is None
        assert await record(T, original) == safe.isoformat()
        week = timedelta(days=7)
        await record(T + week - 120 * M, original)
        for offset in [1, -1, 0]:
            assert (
                await record(T + week - 110 * M, original + offset * M)
                == safe.isoformat()
            )
            assert h.periods[0].start == safe
        newer = T + week - 100 * M
        assert await record(T + week, newer) == newer.isoformat()

    asyncio.run(exercise())


def test_initial_refresh_revises_without_replaying_warning():
    events, _ = track()
    events.check_warning(sample(False), T - 40 * M)
    other, after = track()
    other.restore(events.snapshot())
    other.update(None, sample(False, 15), T - 35 * M)
    assert [(name, data["revision"]) for name, data in after] == [
        ("noise_rescheduled", 2)
    ]


def test_uncertain_countdown_is_independent_of_replacement():
    from custom_components.fra_betriebsrichtung.entity import (
        next_noise_slot,
        starts_in_minutes,
    )

    tracker, _ = track()
    tracker.check_warning(sample(False), T - 40 * M)
    data = sample(False, 15, True)
    now = T - 35 * M
    tracker.check_warning(data, now)
    attrs = tracker.warning_attributes_at(now)
    assert attrs["warning_state"] == "uncertain"
    assert attrs["warning_starts_in_minutes"] == 35
    assert starts_in_minutes(next_noise_slot(data, N, now), now) == 50
