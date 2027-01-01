"""Accelerated scenario with real HA stores and an existing v0.7.4 entry."""

import asyncio
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from types import SimpleNamespace

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from custom_components.fra_betriebsrichtung.config_flow import _options_schema
from custom_components.fra_betriebsrichtung.const import DOMAIN
from custom_components.fra_betriebsrichtung.events import FraEvents
from custom_components.fra_betriebsrichtung.history import RETENTION, DirectionHistory
from custom_components.fra_betriebsrichtung.models import (
    ForecastSlot,
    FraBetriebsrichtungData,
)
from custom_components.fra_betriebsrichtung.verification import ForecastVerification


class WeeklyCheckpoint:
    """Coalesce simulated disk writes between real HA store reloads."""

    def __init__(self, store):
        self.store = store
        self.pending = None

    async def async_save(self, rows):
        self.pending = rows

    async def flush(self):
        if self.pending is not None:
            await self.store.async_save(self.pending)


def test_full_year(tmp_path):
    """Cover migration, both clock changes, outages and weekly reloads."""
    asyncio.run(_exercise(str(tmp_path)))


async def _exercise(folder):
    hass = HomeAssistant(folder)
    key = "upgrade"
    zero = datetime(2026, 10, 10, tzinfo=UTC)
    step = timedelta(minutes=30)
    # This is the original v0.7.4 version-1 JSON shape.
    await Store(hass, 1, f"{DOMAIN}.{key}.history").async_save(
        [
            {
                "direction": "BR 25",
                "start": (zero - step).isoformat(),
                "end": zero.isoformat(),
            }
        ]
    )
    old_options = {"noise_direction": "BR 25", "warning_minutes": 90}
    assert _options_schema(
        default_noise_direction=old_options["noise_direction"],
        default_warning_minutes=old_options["warning_minutes"],
    )({}) == {"noise_direction": "br_25", "warning_minutes": 90, "extra_warnings": []}
    assert _options_schema()({"extra_warnings": ["120", "15"]})["extra_warnings"] == [
        "120",
        "15",
    ]
    history = score = None
    notices = []
    bus = SimpleNamespace(
        async_fire=lambda name, data: notices.append((name, data["start"]))
    )
    events = FraEvents(SimpleNamespace(bus=bus), "BR 07", 60)
    for index in range(365 * 48):
        now = zero + index * step
        if index % (7 * 48) == 0:
            previous = history.periods if history else None
            if history and score:
                await history.store.flush()
                await score.store.flush()
                previous_samples = score.samples
            history = DirectionHistory(hass, key)
            score = ForecastVerification(hass, key)
            await history.async_load()
            await score.async_load()
            if index:
                assert previous == history.periods
                assert previous_samples == score.samples
            else:
                assert history.periods[0].start == zero - step
            history.store = WeeklyCheckpoint(history.store)
            score.store = WeeklyCheckpoint(score.store)
        if 200 <= index < 300:
            continue
        start = now.replace(hour=now.hour // 6 * 6, minute=0)
        direction = "BR 07" if start.hour in (0, 12) else "BR 25"
        data = FraBetriebsrichtungData(
            current_direction=direction,
            current_since_start=start.isoformat(),
            forecast_slots=(
                ForecastSlot(
                    "",
                    "",
                    direction,
                    start_iso=now.isoformat(),
                    end_iso=(now + 6 * step).isoformat(),
                ),
            ),
        )
        change = start + 12 * step
        prediction = FraBetriebsrichtungData(
            current_direction=direction,
            forecast_slots=(
                ForecastSlot(
                    "",
                    "",
                    direction,
                    start_iso=start.isoformat(),
                    end_iso=change.isoformat(),
                ),
                ForecastSlot(
                    "",
                    "",
                    "BR 25" if direction == "BR 07" else "BR 07",
                    start_iso=change.isoformat(),
                    end_iso=(change + 12 * step).isoformat(),
                ),
            ),
        )
        events.check_warning(prediction, now)
        if index % (7 * 48) == 10:
            snapshot = events.snapshot()
            events = FraEvents(SimpleNamespace(bus=bus), "BR 07", 60)
            events.restore(snapshot)
        events.check_warning(prediction, now)
        if index % 12 == 11:
            # Exercise the stale forecast exactly at its start before the next poll.
            events.check_warning(prediction, change)
            events.check_warning(prediction, change)
        periods = await history.async_record(data, now)
        hits, total = await score.async_score(data, periods, now)
        assert 0 <= hits <= total <= 168
        assert all(now - RETENTION <= p.start < p.end <= now for p in periods)
        assert all(a.end <= b.start for a, b in pairwise(periods))
        if index == 301:
            assert any(
                b.start - a.end > timedelta(days=1) for a, b in pairwise(periods)
            )
    assert 0 < hits < total
    assert len(notices) == len(set(notices)) > 1440
