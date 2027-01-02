"""Overlapping advisories, provider timestamps and Berlin clock boundaries."""

import json
from dataclasses import replace
from datetime import UTC, datetime

import pytest
from test_parser import BERLIN, _chart_html, _patch_now, _umwelthaus_html
from test_patch103 import M, T, sample
from test_patch106 import tracker
from test_patch107 import phases

from custom_components.fra_betriebsrichtung import parser


def following(quiet, offset):
    data = phases(quiet, "unchanged")
    a, b, c, d = data.forecast_slots
    start = (T + offset * M).isoformat()
    return replace(
        data,
        forecast_slots=(a, b, replace(c, end_iso=start), replace(d, start_iso=start)),
    )


@pytest.mark.parametrize("quiet", [True, False])
@pytest.mark.parametrize("offset", [-2, 5, 30, 55, 90])
@pytest.mark.parametrize("restart", [None, -13, 0])
@pytest.mark.parametrize("extras", [(), (5, 15, 30)])
def test_parallel_reference(quiet, offset, restart, extras):
    """First eligible tick consumes all due thresholds, emitting only the shortest."""
    calls = []
    events = tracker(calls, extras)
    data = following(quiet, offset)
    events.check_warning(sample(quiet), T - 45 * M)
    events.check_warning(data, T - 35 * M)
    old_id = calls[0][1]["warning_id"]
    calls.clear()
    remaining = {60} if quiet else {60, *extras}
    expected = []
    for minute in range(-14, offset + 2):
        now = T + minute * M
        if minute == restart:
            saved = events.warning_attributes
            events = tracker(calls, extras, events)
            assert saved == events.warning_attributes
            events.update(None, data, now)
        events.check_warning(data, now)
        lead = offset - minute
        due = {m for m in remaining if lead <= m}
        remaining -= due
        if due and minute != restart:
            expected.append((min(due), lead))
        assert [
            (p["warning_minutes"], p["starts_in_minutes"]) for _, p in calls
        ] == expected
        if minute == -14 and offset <= 46:
            rows = events.all_warning_diagnostics
            assert [r["warning_state"] for r in rows] == [
                "announced",
                "awaiting_confirmation",
            ]
            assert old_id not in json.dumps(rows)
            assert (
                events.warning_attributes["warning_start"]
                == (T + offset * M).isoformat()
            )
    assert len({p["warning_id"] for _, p in calls}) == 1
    assert all(p["warning_id"] != old_id for _, p in calls)
    assert [p["revision"] for _, p in calls] == list(range(1, len(calls) + 1))
    events.check_warning(data, T + 100 * M)
    assert not events.all_warning_diagnostics


@pytest.mark.parametrize("quiet", [False, True])
def test_waiting_cancellation_keeps_following_id(quiet):
    calls = []
    events = tracker(calls)
    for m, d in [
        (-45, sample(quiet)),
        (-35, following(quiet, 30)),
        (-14, following(quiet, 30)),
    ]:
        events.check_warning(d, T + m * M)
    original = calls[0][1]["warning_id"]
    next_id = calls[-1][1]["warning_id"]
    events = tracker(calls, (), events)
    events.check_warning(sample(quiet, 30), T - 12 * M)
    assert calls[-1][0].endswith("_cancelled")
    assert calls[-1][1]["warning_id"] == original != next_id
    assert events.warning_attributes["warning_id"] == next_id


@pytest.mark.parametrize("month,day,label", [(3, 29, "29. März"), (10, 25, "25. Okt.")])
def test_unresolved_wall_times(monkeypatch, month, day, label):
    _patch_now(monkeypatch, datetime(2026, month, day, 12, tzinfo=BERLIN))
    assert parser._parse_current_since_start(f"{label}, 02.30 Uhr") == (None, None)
    assert (
        parser.parse_fallback(_chart_html([f"{day:02}.{month:02} 02:30"], [100]))
        is None
    )


@pytest.mark.parametrize(
    "labels,utc_hour",
    [(["24.10 23:30", "25.10 02:30"], 0), (["25.10 02:30", "25.10 05:30"], 1)],
)
def test_resolve_fold_from_neighbour(monkeypatch, labels, utc_hour):
    _patch_now(monkeypatch, datetime(2026, 10, 25, 12, tzinfo=BERLIN))
    data = parser.parse_fallback(_chart_html(labels, [100, -100]))
    slot = next(s for s in data.forecast_slots if s.start == "02:30")
    assert slot.bounds()[0] == datetime(2026, 10, 25, utc_hour, 30, tzinfo=UTC)


def test_provenance_from_html(monkeypatch):
    _patch_now(monkeypatch, datetime(2026, 4, 22, 12, tzinfo=BERLIN))
    for stamp in ("08:30", "09:30"):
        primary = parser.parse_umwelthaus(_umwelthaus_html().replace("08:30", stamp))
        data = parser.merge_data(primary, None)
        assert data.current_last_update is None
        assert data.forecast_last_update.endswith(stamp)


@pytest.mark.parametrize("keep_later", [True, False])
def test_linked_return_during_another_warning(keep_later):
    calls = []
    events = tracker(calls, (40,))
    for minute, data in [
        (-45, sample(False)),
        (-35, following(False, 30)),
        (-14, following(False, 30)),
    ]:
        events.check_warning(data, T + minute * M)
    first, second = calls[0][1]["warning_id"], calls[-1][1]["warning_id"]
    assert first != second
    data = phases(False, "return")
    if keep_later:
        a, b, c, d = data.forecast_slots
        stamp = (T + 30 * M).isoformat()
        data = replace(
            data,
            forecast_slots=(
                a,
                b,
                replace(c, end_iso=stamp),
                replace(d, start_iso=stamp),
            ),
        )
    calls.clear()
    events.check_warning(data, T - 12 * M)
    assert events.warning_attributes["warning_id"] == first
    events = tracker(calls, (40,), events)
    events.check_warning(data, T - 10 * M)
    later = [
        (name, p.get("warning_minutes"))
        for name, p in calls
        if p["warning_id"] == second
    ]
    assert later == (
        [("noise_warning", 40)] if keep_later else [("noise_warning_cancelled", None)]
    )
