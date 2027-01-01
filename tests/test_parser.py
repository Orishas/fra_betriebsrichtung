"""Parser tests for FRA Betriebsrichtung."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from urllib.parse import quote_plus
from zoneinfo import ZoneInfo

from custom_components.fra_betriebsrichtung import parser
from custom_components.fra_betriebsrichtung.const import (
    DIRECTION_BR07,
    DIRECTION_BR25,
    SOURCE_FALLBACK,
    SOURCE_UMWELTHAUS,
)
from custom_components.fra_betriebsrichtung.models import (
    ForecastSlot,
    FraBetriebsrichtungData,
)
from custom_components.fra_betriebsrichtung.parser import (
    merge_data,
    parse_fallback,
    parse_umwelthaus,
)

BERLIN = ZoneInfo("Europe/Berlin")


class FixedDateTime(datetime):
    """Datetime with a fixed now for parser tests."""

    fixed_now = datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN)

    @classmethod
    def now(cls, tz=None):  # type: ignore[override]
        """Return a fixed datetime."""
        if tz is None:
            return cls.fixed_now.replace(tzinfo=None)
        return cls.fixed_now.astimezone(tz)


def _patch_now(monkeypatch, value: datetime) -> None:
    FixedDateTime.fixed_now = value
    monkeypatch.setattr(parser, "datetime", FixedDateTime)


def _timestamp(value: datetime) -> int:
    return int(value.timestamp())


def _umwelthaus_html() -> str:
    graph = {
        "periods": [
            {
                "date": _timestamp(datetime(2026, 4, 22, 6, 0, tzinfo=BERLIN)),
                "state": 1,
            },
            {
                "date": _timestamp(datetime(2026, 4, 22, 14, 0, tzinfo=BERLIN)),
                "state": 3,
            },
            {
                "date": _timestamp(datetime(2026, 4, 22, 22, 0, tzinfo=BERLIN)),
                "state": 3,
            },
        ]
    }
    return f"""
    <html>
      <figure class="br-display-br">
        <h4>BR 25</h4>
        <figcaption><p>Die aktuelle Betriebsrichtung gilt seit 22. Apr., 06.00 Uhr</p></figcaption>
      </figure>
      <div id="brp">
        <p class="introtext">Aktuell (22.04.2026 08:30): Prognose fuer Frankfurt.</p>
      </div>
      <div class="brp-graph" data-graph="{quote_plus(json.dumps(graph))}"></div>
    </html>
    """


FIXTURES = Path(__file__).parent / "fixtures"


def _chart_html(
    labels: list[str],
    direction: list[float],
    wind: list[float] | None = None,
    positive: str = "Ostbetrieb",
    negative: str = "Westbetrieb",
) -> str:
    """Build a page carrying one betriebsrichtungsprognose.de chart config."""
    chart = {
        "id": "chartWestOst",
        "labels": labels,
        "direction": direction,
        "wind": wind if wind is not None else [10] * len(labels),
        "positiveLabel": positive,
        "negativeLabel": negative,
    }
    return f"<script>window.BRP_CHARTS.push({json.dumps(chart)});</script>"


def _fallback_html() -> str:
    return _chart_html(
        ["Tue 21.04 23:00", "Wed 22.04 02:00", "Wed 22.04 05:00"],
        [100, -100, 100],
    )


def test_parse_umwelthaus_current_and_forecast(monkeypatch) -> None:
    """Umwelthaus parser extracts current data and dated forecast slots."""
    _patch_now(monkeypatch, datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN))

    data = parse_umwelthaus(_umwelthaus_html())

    assert data is not None
    assert data.source == SOURCE_UMWELTHAUS
    assert data.current_direction == DIRECTION_BR25
    assert data.current_label == DIRECTION_BR25
    assert data.current_since_start == "2026-04-22T06:00:00+02:00"
    assert data.current_duration_minutes == 360
    assert data.last_update == "22.04.2026 08:30"
    assert data.forecast_slots[0].as_dict() == {
        "from": "06:00",
        "to": "14:00",
        "direction": DIRECTION_BR25,
        "date": "2026-04-22",
        "start": "2026-04-22T06:00:00+02:00",
        "end": "2026-04-22T14:00:00+02:00",
    }


def test_parse_fallback_dated_slots(monkeypatch) -> None:
    """Fallback parser extracts dated forecast slots."""
    _patch_now(monkeypatch, datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN))

    data = parse_fallback(_fallback_html())

    assert data is not None
    assert data.source == SOURCE_FALLBACK
    assert data.forecast_summary == "BR 07 ab 23:00"
    assert data.forecast_slots[0].as_dict() == {
        "from": "23:00",
        "to": "02:00",
        "direction": DIRECTION_BR07,
        "date": "2026-04-21",
        "start": "2026-04-21T23:00:00+02:00",
        "end": "2026-04-22T02:00:00+02:00",
    }
    assert data.forecast_slots[1].direction == DIRECTION_BR25


def test_fallback_year_rollover(monkeypatch) -> None:
    """Fallback labels around New Year are assigned to the closest year."""
    _patch_now(monkeypatch, datetime(2026, 1, 1, 12, 0, tzinfo=BERLIN))

    data = parse_fallback(
        # Opposite directions so the two points stay separate slots.
        _chart_html(["Wed 31.12 23:00", "Thu 01.01 02:00"], [100, -100])
    )

    assert data is not None
    assert data.forecast_slots[0].date == "2025-12-31"
    assert data.forecast_slots[0].start_iso == "2025-12-31T23:00:00+01:00"
    assert data.forecast_slots[0].end_iso == "2026-01-01T02:00:00+01:00"


def test_fallback_merges_consecutive_equal_slots(monkeypatch) -> None:
    """Neighbouring points of the same direction become one slot."""
    _patch_now(monkeypatch, datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN))

    data = parse_fallback(
        _chart_html(
            ["Wed 22.04 14:00", "Wed 22.04 17:00", "Wed 22.04 20:00"],
            [-100, -95, -90],
        )
    )

    assert data is not None
    assert len(data.forecast_slots) == 1
    assert data.forecast_slots[0].start_iso == "2026-04-22T14:00:00+02:00"
    assert data.forecast_slots[0].end_iso == "2026-04-22T23:00:00+02:00"


def test_fallback_skips_low_confidence(monkeypatch) -> None:
    """A tendency close to zero leaves a gap instead of a guessed direction."""
    _patch_now(monkeypatch, datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN))

    data = parse_fallback(
        _chart_html(
            ["Wed 22.04 14:00", "Wed 22.04 17:00", "Wed 22.04 20:00"],
            [-100, 5, -100],
        )
    )

    assert data is not None
    assert len(data.forecast_slots) == 2
    assert data.forecast_slots[0].end_iso == "2026-04-22T17:00:00+02:00"
    assert data.forecast_slots[1].start_iso == "2026-04-22T20:00:00+02:00"


def test_fallback_skips_calm_wind(monkeypatch) -> None:
    """A confident tendency at near-zero wind is still dropped."""
    _patch_now(monkeypatch, datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN))

    data = parse_fallback(
        _chart_html(
            ["Wed 22.04 14:00", "Wed 22.04 17:00", "Wed 22.04 20:00"],
            [-100, 95, -100],
            wind=[10, 1.1, 10],
        )
    )

    assert data is not None
    assert all(slot.direction == DIRECTION_BR25 for slot in data.forecast_slots)
    assert len(data.forecast_slots) == 2


def test_fallback_ignores_north_south_axis(monkeypatch) -> None:
    """The runway 18/36 chart does not map onto BR 07 / BR 25."""
    _patch_now(monkeypatch, datetime(2026, 4, 22, 12, 0, tzinfo=BERLIN))

    data = parse_fallback(
        _chart_html(
            ["Wed 22.04 14:00", "Wed 22.04 17:00"],
            [-100, -100],
            positive="Nordbetrieb",
            negative="Südbetrieb",
        )
    )

    assert data is None


def test_parse_fallback_against_captured_page(monkeypatch) -> None:
    """The parser handles a real capture of the source page."""
    _patch_now(monkeypatch, datetime(2026, 8, 20, 12, 30, tzinfo=BERLIN))

    data = parse_fallback((FIXTURES / "brp_frankfurt.html").read_text())

    assert data is not None
    assert data.source == SOURCE_FALLBACK
    assert data.forecast_slots

    # The capture holds five days of data across both runway axes; only the
    # east/west axis is used, and noise around zero must not become a slot.
    assert data.forecast_slots[0].direction == DIRECTION_BR25
    assert data.forecast_slots[0].start_iso == "2026-08-20T12:11:00+02:00"
    assert data.forecast_slots[-1].direction == DIRECTION_BR07

    # The official forecast for the same window changes direction once, late
    # on 23.08. Anything close to that is fine; a dozen flips is not.
    changes = sum(
        1
        for previous, current in zip(data.forecast_slots, data.forecast_slots[1:])
        if previous.direction != current.direction
    )
    assert changes == 1


def test_merge_data_uses_fallback_only_for_missing_primary_parts() -> None:
    """Merge keeps primary current data and fills missing forecast from fallback."""
    primary = FraBetriebsrichtungData(
        current_direction=DIRECTION_BR25,
        current_label=DIRECTION_BR25,
        source=SOURCE_UMWELTHAUS,
    )
    fallback = FraBetriebsrichtungData(
        forecast_summary="BR 07 ab 23:00",
        forecast_slots=(
            ForecastSlot(
                start="23:00",
                end="02:00",
                direction=DIRECTION_BR07,
                date="2026-04-21",
                start_iso="2026-04-21T23:00:00+02:00",
                end_iso="2026-04-22T02:00:00+02:00",
            ),
        ),
        source=SOURCE_FALLBACK,
    )

    data = merge_data(primary, fallback)

    assert data is not None
    assert data.current_direction == DIRECTION_BR25
    assert data.forecast_slots[0].direction == DIRECTION_BR07
    assert data.fallback_used is True
    assert data.source == f"{SOURCE_UMWELTHAUS}; {SOURCE_FALLBACK}"


def test_elapsed_duration_across_both_clock_changes(monkeypatch) -> None:
    for month, day, label, expected in (
        (3, 29, "29. März 01:00", 120),
        (10, 25, "25. Okt. 01:00", 240),
    ):
        _patch_now(monkeypatch, datetime(2026, month, day, 4, tzinfo=BERLIN))
        assert parser._parse_current_since_start(label)[1] == expected


def test_localized_current_start(monkeypatch):
    _patch_now(monkeypatch, datetime(2026, 12, 31, 14, tzinfo=BERLIN))
    for month, labels in enumerate(
        (
            "Jan January Januar",
            "Feb February Februar",
            "Mar March Mär März Mrz",
            "Apr April",
            "May Mai",
            "Jun June Juni",
            "Jul July Juli",
            "Aug August",
            "Sep Sept September",
            "Oct October Okt Oktober",
            "Nov November",
            "Dec December Dez Dezember",
        ),
        1,
    ):
        for label in labels.split():
            start, minutes = parser._parse_current_since_start(
                f"25. {label}., 18.07 Uhr"
            )
            assert start == datetime(2026, month, 25, 18, 7, tzinfo=BERLIN).isoformat()
            assert minutes > 0


def test_bad_graph_preserves_observation():
    for graph in (
        "{",
        "[]",
        '{"periods":{}}',
        '{"periods":[{"date":9999999999999,"state":1}]}',
    ):
        data = parse_umwelthaus(f"""<figure class="br-display-br"><h4>BR 25</h4></figure>
          <div class="brp-graph" data-graph='{graph}'></div>""")
        assert data.current_direction == DIRECTION_BR25
        assert not data.forecast_slots
        assert data.errors


def test_invalid_wind_and_tendencies_do_not_create_forecasts():
    for value, wind in [
        ("NaN", 10),
        ("Infinity", 10),
        (150, 10),
        (-150, 10),
        (100, "NaN"),
        (100, "inf"),
        (100, None),
        (100, "bad"),
    ]:
        assert parse_fallback(_chart_html(["Wed 22.04 06:00"], [value], [wind])) is None


def test_source_boundaries_are_sorted_and_conflicts_become_gaps(monkeypatch):
    now = datetime(2026, 4, 22, 5, tzinfo=BERLIN)
    _patch_now(monkeypatch, now)
    hours = [9, 6, 6, 7, 7, 8]
    states = [1, 3, 3, 1, 3, 1]
    periods = [
        {"date": now.replace(hour=h).timestamp(), "state": state}
        for h, state in zip(hours, states, strict=True)
    ]
    graph = quote_plus(json.dumps({"periods": periods}))
    primary = parse_umwelthaus(f'<div class="brp-graph" data-graph="{graph}"></div>')
    fallback = parse_fallback(
        _chart_html(
            [f"Wed 22.04 {h:02d}:00" for h in hours],
            [100 if state == 3 else -100 for state in states],
        )
    )
    for data in (primary, fallback):
        assert data.forecast_slots[0].start == "06:00"
        assert data.forecast_slots[0].end == "07:00"
        assert data.forecast_slots[1].start == "08:00"


def test_regular_winter_boundaries_keep_repeated_hour():
    points = [
        (datetime(2026, 10, 24, 22, tzinfo=BERLIN), "BR 25"),
        (datetime(2026, 10, 25, 6, tzinfo=BERLIN), "BR 07"),
    ]
    a, b = parser._ordered_slots(points, 8)
    assert a.end_iso == b.start_iso
    assert (a.bounds()[1] - a.bounds()[0]).total_seconds() == 9 * 3600


def test_leap_day_cannot_be_shifted_to_an_invalid_year(monkeypatch):
    _patch_now(monkeypatch, datetime(2028, 1, 1, 12, tzinfo=BERLIN))
    assert parser._parse_current_since_start("29. Februar, 06:00") == (None, None)
    _patch_now(monkeypatch, datetime(2028, 2, 29, 12, tzinfo=BERLIN))
    assert parser._parse_current_since_start("29. Februar, 06:00")[1] == 360
