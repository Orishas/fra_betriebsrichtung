"""Model warning sequences and overlapping corrections across reloads."""

import asyncio
import json
from datetime import timedelta
from itertools import product
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from test_patch103 import Data, M, N, Q, T, sample, track

from custom_components.fra_betriebsrichtung.diagnostics import (
    async_get_config_entry_diagnostics,
)
from custom_components.fra_betriebsrichtung.history import DirectionHistory, Observation


@pytest.mark.parametrize("quiet", [False, True])
def test_shift_cancel_reload_return(quiet):
    tracker, calls = track()
    for i, offset in enumerate([0, 15, 30, None]):
        tracker.check_warning(sample(quiet, offset), T - (55 - i) * M)
    first = calls[0][1]
    assert calls[-1][0].endswith("_cancelled")
    for offset in [0, 15, 30]:
        restarted, after = track()
        restarted.restore(json.loads(json.dumps(tracker.snapshot())))
        current = sample(quiet, offset)
        restarted.update(None, current, T - 45 * M)
        restarted.check_warning(current, T - 45 * M)
        assert [k for k, _ in after] == [
            ("quiet" if quiet else "noise") + "_warning_restored"
        ]
        assert after[0][1]["warning_id"] == first["warning_id"]
        assert after[0][1]["revision"] == calls[-1][1]["revision"] + 1
        assert after[0][1]["start"] == (T + offset * M).isoformat()


@pytest.mark.parametrize("quiet", [False, True])
def test_combined_warning_sequences(quiet):
    """Walk every four-step combination of two starts, cancellation and a gap."""
    for sequence in product([0, 15, None, "gap"], repeat=4):
        tracker, calls = track()
        for offset in (0, 15, 0):
            tracker.check_warning(sample(quiet, offset), T - 45 * M)
        uid = calls[0][1]["warning_id"]
        expected = 0
        cancelled = False
        for i, action in enumerate(sequence):
            now = T - (44 - i) * M
            data = sample(quiet, 15, True) if action == "gap" else sample(quiet, action)
            if action is None:
                cancelled = True
            elif action != "gap" or cancelled:
                expected = 15 if action == "gap" else action
                cancelled = False
            tracker.check_warning(data, now)
            if cancelled:
                assert not tracker.warning_attributes
            else:
                attrs = tracker.warning_attributes
                assert attrs.get("warning_id") == uid, sequence
                assert attrs["warning_start"] == (T + expected * M).isoformat()
                assert attrs["warning_state"] == (
                    "uncertain" if action == "gap" and expected == 0 else "announced"
                )
            before = len(calls)
            tracker.check_warning(data, now)
            assert len(calls) == before
        assert [p["revision"] for _, p in calls] == list(range(1, len(calls) + 1))
        sent = [
            (p["start"], p["warning_minutes"])
            for _, p in calls
            if "warning_minutes" in p
        ]
        assert len(sent) == len(set(sent))


def test_multiple_source_corrections_with_reload():
    async def exercise():
        def empty():
            h = object.__new__(DirectionHistory)
            h.periods = []
            h._pending = None
            h.store = AsyncMock()
            return h

        history = empty()
        history.periods = [Observation(T - 360 * M, T - 120 * M, Q)]
        safe = T - 60 * M
        week = timedelta(days=7)
        for now, start in [
            (safe, -300),
            (T, -300),
            (T + week - 120 * M, -300),
            (T + week - 110 * M, -59),
            (T + week - 100 * M, -300),
            (T + week - 90 * M, -58),
            (T + week - 80 * M, -301),
        ]:
            data = Data(
                current_direction=N, current_since_start=(T + start * M).isoformat()
            )
            checked = history.reconcile(data, now)
            await history.async_record(checked, now)
            if now >= T + week - 120 * M:
                assert history.periods[0].start == safe
                if start < -60:
                    assert checked.current_since_start == safe.isoformat()
                rows = history.store.async_save.await_args.args[0]
                history = empty()
                history.store.async_load.return_value = rows
                await history.async_load()

    asyncio.run(exercise())


def test_diagnostics_summarise_only_active_advisory():
    tracker, _ = track()
    tracker.check_warning(sample(False), T - 40 * M)
    tracker.check_warning(sample(False, 15), T - 35 * M)
    data = sample(False, 30, True)
    tracker.check_warning(data, T - 30 * M)
    entry = SimpleNamespace(
        options={},
        runtime_data=SimpleNamespace(
            coordinator=SimpleNamespace(data=data, events=tracker)
        ),
    )
    result = asyncio.run(async_get_config_entry_diagnostics(None, entry))
    summary = result["active_warning"]
    assert summary["warning_state"] == "uncertain"
    assert summary["warning_kind"] == "noise"
    assert summary["warning_revision"] == 3
    assert summary["previous_start_count"] == 1
    assert tracker.warning_attributes["warning_id"] not in json.dumps(result)


@pytest.mark.parametrize("quiet", [False, True])
def test_cancelled_cycle_expires_after_last_linked_time(quiet):
    tracker, calls = track()
    for offset in (30, 0, None):
        tracker.check_warning(sample(quiet, offset), T - 20 * M)
    assert tracker.warning_diagnostics is None
    tracker.check_warning(sample(quiet, 30), T + M)
    assert calls[-1][0].endswith("_restored")
    assert calls[-1][1]["warning_id"] == calls[0][1]["warning_id"]
    tracker.check_warning(sample(quiet, None), T + 2 * M)
    tracker.check_warning(sample(quiet, None), T + 31 * M)
    assert not tracker.snapshot()["quiet" if quiet else "noise"]["alerts"]


def test_legacy_warning_store_and_extra_threshold():
    events, calls = track()
    events.check_warning(sample(False), T - 40 * M)
    legacy = events.snapshot()
    del legacy["noise"]["alerts"][0]["previous_starts"]
    restored, messages = track()
    restored.restore(legacy)
    for offset in [15, None, 0]:
        restored.check_warning(sample(False, offset), T - 30 * M)
    restored.check_warning(sample(False), T - 15 * M)
    restored.check_warning(sample(False), T - 15 * M)
    assert [name for name, _ in messages] == [
        "noise_rescheduled",
        "noise_warning",
        "noise_warning_cancelled",
        "noise_warning_restored",
        "noise_warning",
    ]
    assert messages[-1][1]["warning_minutes"] == 15
    assert {data["warning_id"] for _, data in messages} == {calls[0][1]["warning_id"]}
