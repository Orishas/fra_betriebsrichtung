"""Time-dependent warning regressions for v1.0.6."""

import json
from dataclasses import replace
from itertools import product
from types import SimpleNamespace

import pytest
from test_patch103 import M, N, Q, T, sample

from custom_components.fra_betriebsrichtung.events import FraEvents


def tracker(calls, extras=(), previous=None):
    def fire(name, payload):
        if "warning_id" in payload:
            calls.append((name.removeprefix("fra_betriebsrichtung_"), payload))

    result = FraEvents(
        SimpleNamespace(bus=SimpleNamespace(async_fire=fire)), N, 60, extras
    )
    if previous:
        result.restore(json.loads(json.dumps(previous.snapshot())))
    return result


def short(quiet):
    data = sample(quiet, -15)
    first, second = data.forecast_slots
    return replace(
        data, forecast_slots=(first, replace(second, end_iso=(T - 5 * M).isoformat()))
    )


@pytest.mark.parametrize("quiet", [False, True])
@pytest.mark.parametrize("extras", [(), (15, 30)])
@pytest.mark.parametrize("restart", [False, True])
def test_unconfirmed_advance_returns_after_deadline(quiet, extras, restart):
    calls = []
    events = tracker(calls, extras)
    original, early = sample(quiet), sample(quiet, -15)
    events.check_warning(original, T - 45 * M)
    events.check_warning(early, T - 35 * M)
    events.check_warning(early, T - 15 * M)
    events.check_warning(early, T - 14 * M)
    assert events.warning_attributes["warning_state"] == "awaiting_confirmation"
    if restart:
        events = tracker(calls, extras, events)
    count = len(calls)
    events.update(None if restart else early, original, T - 13 * M)
    assert calls[count][0].endswith("_rescheduled")
    assert calls[count][1]["shift_minutes"] == 15
    assert {p["warning_id"] for _, p in calls} == {calls[0][1]["warning_id"]}
    assert events.warning_attributes["warning_start"] == T.isoformat()
    assert [p["revision"] for _, p in calls] == list(range(1, len(calls) + 1))
    count = len(calls)
    events.check_warning(original, T - 13 * M)
    assert len(calls) == count
    events.check_warning(original, T + M)
    assert not events.warning_attributes


@pytest.mark.parametrize("quiet", [False, True])
def test_earlier_phase_before_gap_and_confirmation(quiet):
    calls = []
    events = tracker(calls)
    events.check_warning(sample(quiet), T - 45 * M)
    events.check_warning(short(quiet), T - 35 * M)
    assert calls[1][0].endswith("_rescheduled")
    assert calls[1][1]["shift_minutes"] == -15
    assert events.warning_attributes["warning_start"] == (T - 15 * M).isoformat()
    events.check_warning(
        replace(short(quiet), current_direction=Q if quiet else N), T - 14 * M
    )
    assert not events.warning_attributes
    assert not events.snapshot()["quiet" if quiet else "noise"]["alerts"]


@pytest.mark.parametrize("quiet", [False, True])
def test_timed_state_sequences(quiet):
    """Eight actions at four times, crossing two earlier starts and the original."""
    choices = [sample(quiet, i) for i in (-30, -15, 0, 15, None)]
    choices.extend([short(quiet), sample(quiet, 15, True), None])
    for sequence in product(choices, repeat=4):
        calls = []
        events = tracker(calls, (15, 30))
        data = sample(quiet)
        events.check_warning(data, T - 45 * M)
        for minute, action in zip((-35, -25, -10, 1), sequence, strict=True):
            now = T + minute * M
            if action is None:
                events = tracker(calls, (15, 30), events)
                events.update(None, data, now)
            else:
                data = action
                events.check_warning(data, now)
            count = len(calls)
            events.check_warning(data, now)
            assert len(calls) == count
            attrs = events.warning_attributes_at(now)
            if attrs:
                assert attrs["warning_starts_in_minutes"] >= 0
                if attrs["warning_state"] == "announced":
                    assert attrs["warning_start"] >= now.isoformat()
        sent = set()
        revisions = {}
        for _, payload in calls:
            uid = payload["warning_id"]
            assert payload["revision"] == revisions.get(uid, 0) + 1
            revisions[uid] = payload["revision"]
            if "warning_minutes" in payload:
                key = payload["start"], payload["warning_minutes"]
                assert key not in sent
                sent.add(key)
        events.check_warning(data, T + 16 * M)
        assert not events.warning_attributes
