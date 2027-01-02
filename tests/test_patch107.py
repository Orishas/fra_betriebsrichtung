"""Independent warning lifecycle expectations for the post-advance window."""

import json
from dataclasses import replace
from itertools import product
from types import SimpleNamespace

import pytest
from test_patch103 import M, N, T, sample
from test_patch106 import short, tracker

from custom_components.fra_betriebsrichtung.events import FraEvents
from custom_components.fra_betriebsrichtung.parser import merge_data
from custom_components.fra_betriebsrichtung.sensor import _forecast_attrs


def phases(quiet, action):
    """Add an unrelated 17:00 phase after the morning prediction."""
    later = sample(quiet, 180)
    before, last = later.forecast_slots
    if action == "gap":
        return replace(later, forecast_slots=(last,))
    if action == "absent":
        return sample(quiet, None)
    if action == "opposite":
        return later
    prefix = short(quiet) if action == "unchanged" else sample(quiet)
    first, second = prefix.forecast_slots
    end = T + (10 if action == "return" else -5) * M
    return replace(
        later,
        forecast_slots=(
            first,
            replace(second, end_iso=end.isoformat()),
            replace(before, start_iso=end.isoformat()),
            last,
        ),
    )


def reference(actions):
    """Table-driven oracle independent of forecast parsing and slot selection."""
    transitions = {
        ("waiting", "absent"): ("cancelled", "warning_cancelled"),
        ("waiting", "opposite"): ("cancelled", "warning_cancelled"),
        ("waiting", "return"): ("announced", "rescheduled"),
        ("cancelled", "return"): ("announced", "warning_restored"),
    }
    state = "waiting"
    for action in actions:
        state, event = transitions.get((state, action), (state, None))
        yield state, event


@pytest.mark.parametrize("quiet", [False, True])
def test_followup_model(quiet):
    for prefix in product(("unchanged", "gap", "absent", "opposite"), repeat=3):
        check_sequence(quiet, prefix)


def check_sequence(quiet, prefix):
    kind = "quiet" if quiet else "noise"
    early = (T - 15 * M).isoformat()
    calls = []
    events = tracker(calls)
    for minutes, data in [(-45, sample(quiet)), (-35, phases(quiet, "unchanged"))]:
        events.check_warning(data, T + minutes * M)
    uid = calls[0][1]["warning_id"]
    expected = []

    def expect(event, **payload):
        expected.append(
            (
                kind + "_" + event,
                dict(
                    warning_id=uid,
                    revision=len(expected) + 1,
                    noise_direction=N,
                    source=None,
                    last_update=None,
                    **payload,
                ),
            )
        )

    def warn(data, start, lead):
        extra = {} if quiet else {"next_slot": data.forecast_slots[1].as_dict()}
        expect(
            "warning",
            start=start,
            starts_in_minutes=lead,
            warning_minutes=60,
            current_direction=data.current_direction,
            **extra,
        )

    warn(sample(quiet), T.isoformat(), 45)
    expect("rescheduled", old_start=T.isoformat(), new_start=early, shift_minutes=-15)
    warn(phases(quiet, "unchanged"), early, 20)
    assert calls == expected
    actions = (*prefix, "return")
    for i, (action, (state, event)) in enumerate(
        zip(actions, reference(actions), strict=True)
    ):
        now = T + (-14 + i) * M
        data = phases(quiet, action)
        if i == 1:
            events = tracker(calls, previous=events)
            events.update(None, data, now)
        events.check_warning(data, now)
        if event == "warning_cancelled":
            expect(event, old_start=early, new_start=None)
        elif event == "rescheduled":
            expect(event, old_start=early, new_start=T.isoformat(), shift_minutes=15)
        elif event == "warning_restored":
            expect(event, start=T.isoformat(), starts_in_minutes=14 - i)
        assert calls == expected, actions
        if state == "waiting":
            assert events.warning_attributes["warning_state"] == "awaiting_confirmation"
            assert events.warning_diagnostics["confirmation_deadline"] == T.isoformat()
            assert uid not in json.dumps(events.warning_diagnostics)
        elif state == "cancelled":
            assert not events.warning_attributes
        else:
            assert events.warning_attributes["warning_start"] == T.isoformat()


@pytest.mark.parametrize("legacy", [True, False])
@pytest.mark.parametrize("quiet", [True, False])
def test_primary_swap(legacy, quiet):
    first = tracker([], (30,))
    first.check_warning(sample(quiet), T - 45 * M)
    saved = json.loads(json.dumps(first.snapshot()))
    if legacy:
        saved.pop("primary_minutes", None)
    same = tracker([], (30,))
    same.restore(saved)
    assert same.warning_attributes == first.warning_attributes
    other = FraEvents(
        SimpleNamespace(bus=SimpleNamespace(async_fire=lambda *_: None)), N, 30, (60,)
    )
    other.restore(saved)
    assert not other.warning_attributes
    assert not other.snapshot()["noise"]["sent"]


@pytest.mark.parametrize("stamp", [None, "11:00"])
def test_split_sources(stamp):
    primary = replace(
        sample(False), source="Umwelthaus", last_update="10:00", forecast_slots=()
    )
    fallback = replace(
        sample(False), source="wind", last_update=stamp, current_direction=None
    )
    data = merge_data(primary, fallback)
    attrs = _forecast_attrs(data)
    assert attrs["current_source"] == "Umwelthaus"
    assert attrs["forecast_source"] == "wind"
    assert attrs["current_last_update"] == "10:00"
    assert attrs.get("forecast_last_update") == stamp
    assert attrs["last_update"] == "10:00"
    assert merge_data(None, fallback).current_source is None
    assert merge_data(primary, None).forecast_source is None


@pytest.mark.parametrize("quiet", [False, True])
def test_separate_phase_inside_threshold_gets_new_id(quiet):
    calls = []
    events = tracker(calls)
    events.check_warning(sample(quiet), T - 45 * M)
    events.check_warning(short(quiet), T - 35 * M)
    events.check_warning(sample(quiet, 30), T - 14 * M)
    cancel, fresh = calls[-2:]
    assert cancel[0].endswith("_warning_cancelled")
    assert cancel[1]["warning_id"] == calls[0][1]["warning_id"]
    assert fresh[0].endswith("_warning")
    assert fresh[1]["warning_id"] != cancel[1]["warning_id"]
    assert fresh[1]["revision"] == 1
    assert fresh[1]["starts_in_minutes"] == 44
