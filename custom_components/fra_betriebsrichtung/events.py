"""Track FRA transitions for a single loaded configuration entry."""

from __future__ import annotations

from datetime import UTC, datetime
from itertools import zip_longest
from math import ceil
from uuid import uuid4

from homeassistant.core import HomeAssistant

from .const import (
    DIRECTION_OPTIONS,
    EVENT_DATA_RESTORED,
    EVENT_DATA_UNAVAILABLE,
    EVENT_DIRECTION_CHANGED,
    EVENT_FORECAST_CHANGED,
    EVENT_NOISE_CANCELLED,
    EVENT_NOISE_ENDED,
    EVENT_NOISE_RESCHEDULED,
    EVENT_NOISE_RESTORED,
    EVENT_NOISE_STARTED,
    EVENT_NOISE_WARNING,
    EVENT_QUIET_CANCELLED,
    EVENT_QUIET_RESCHEDULED,
    EVENT_QUIET_RESTORED,
    EVENT_QUIET_WARNING,
    EVENT_SOURCE_CHANGED,
)
from .entity import (
    first_forecast_slot,
    next_noise_slot,
    slot_matches_direction,
    slot_start_datetime,
)
from .metrics import upcoming
from .models import ForecastSlot, FraBetriebsrichtungData
from .parser import normalize_direction


def _summary_direction(data: FraBetriebsrichtungData) -> str | None:
    """Ignore publication timestamps and introductory text when comparing forecasts."""
    return None if data.forecast_slots else normalize_direction(data.forecast_summary)


def _forecast_change(
    previous: FraBetriebsrichtungData,
    data: FraBetriebsrichtungData,
    now: datetime,
    noise: str,
) -> dict | None:
    """Compare remaining coverage at one instant, preserving original payloads."""
    instant = now.astimezone(UTC)
    old_noise = next_noise_slot(previous, noise, now)
    new_noise = next_noise_slot(data, noise, now)
    shift = {}
    if old_noise and new_noise:
        shift = {
            "old_start": old_noise.start_iso,
            "new_start": new_noise.start_iso,
            "shift_minutes": round(
                (
                    slot_start_datetime(new_noise) - slot_start_datetime(old_noise)
                ).total_seconds()
                / 60
            ),
        }

    def remaining(snapshot: FraBetriebsrichtungData):
        for slot in snapshot.phases:
            if (bounds := slot.bounds()) and bounds[1] > instant:
                yield max(instant, bounds[0]), bounds[1], slot.direction

    def covering(
        snapshot: FraBetriebsrichtungData, at: datetime
    ) -> ForecastSlot | None:
        return next(
            (
                slot
                for slot in snapshot.forecast_slots
                if (bounds := slot.bounds()) and bounds[0] <= at < bounds[1]
            ),
            None,
        )

    old, new = list(remaining(previous)), list(remaining(data))
    for a, b in zip_longest(old, new):
        if a == b:
            continue
        # A phase extension can hide a direction change at its former end.
        # Inspect the raw slots at the first differing instant, not by index.
        if a and b and a[0] == b[0] and a[2] == b[2]:
            at = min(a[1], b[1])
        else:
            at = min(phase[0] for phase in (a, b) if phase)
        left, right = covering(previous, at), covering(data, at)
        if (
            a
            and b
            and a[2] == b[2]
            and (not left or not right or [r[2] for r in old] == [r[2] for r in new])
        ):
            kind = "timing"
            left, right = covering(previous, a[0]), covering(data, b[0])
        elif not left:
            kind = "added"
        elif not right:
            kind = "removed"
        else:
            kind = "direction"

        # Include a change to the running noise phase even when no further
        # noise start remains for the timestamp sensor.
        def active_noise_end(snapshot):
            for slot in snapshot.phases:
                bounds = slot.bounds()
                if (
                    bounds
                    and bounds[0] <= instant < bounds[1]
                    and slot_matches_direction(slot, noise)
                ):
                    return bounds[1]
            return None

        return {
            "change_type": kind,
            "first_changed_slot": (right or left).as_dict(),
            "previous_direction": left.direction if left else None,
            "new_direction": right.direction if right else None,
            "affects_next_noise": old_noise != new_noise
            or active_noise_end(previous) != active_noise_end(data),
            **shift,
        }

    if _summary_direction(previous) != _summary_direction(data):
        return {
            "change_type": "summary",
            "first_changed_slot": None,
            "previous_direction": _summary_direction(previous),
            "new_direction": _summary_direction(data),
            "affects_next_noise": False,
        }
    return None


class FraEvents:
    """Keep confirmed observations separate from forecast-only updates."""

    def __init__(
        self,
        hass: HomeAssistant,
        noise_direction: str,
        warning_minutes: int,
        extras: tuple[int, ...] = (),
    ) -> None:
        self._fire = hass.bus.async_fire
        self._noise = noise_direction
        self._noise_alert = _Warning(
            self._fire, noise_direction, set(extras) | {warning_minutes}, quiet=False
        )
        self._quiet_alert = _Warning(
            self._fire, noise_direction, {warning_minutes}, quiet=True
        )
        self._confirmed: str | None = None
        self._failed = False

    def failed(self) -> None:
        """Notify once per complete outage after at least one successful poll."""
        if not self._failed:
            self._fire(EVENT_DATA_UNAVAILABLE, {})
        self._failed = True

    def update(
        self,
        previous: FraBetriebsrichtungData | None,
        data: FraBetriebsrichtungData,
        now: datetime,
    ) -> None:
        """Compare successful polls, keeping the old direction across gaps."""
        if self._failed:
            self._fire(EVENT_DATA_RESTORED, {"source": data.source})
            self._failed = False
        old = self._confirmed
        current = data.current_direction
        if current is not None:
            self._confirmed = current
            if old is not None and old != current:
                slot = first_forecast_slot(data, now)
                active = current == self._noise
                payload = {
                    "old_direction": old,
                    "new_direction": current,
                    "noise_direction": self._noise,
                    "noise_active": active,
                    "source": data.source,
                    "last_update": data.last_update,
                    "next_slot": slot.as_dict() if slot else None,
                }
                self._fire(EVENT_DIRECTION_CHANGED, payload)
                self._fire(
                    EVENT_NOISE_STARTED if active else EVENT_NOISE_ENDED, dict(payload)
                )

        if previous is not None:
            if previous.source != data.source:
                self._fire(
                    EVENT_SOURCE_CHANGED,
                    {
                        "old_source": previous.source,
                        "new_source": data.source,
                        "fallback_used": data.fallback_used,
                        "last_update": data.last_update,
                    },
                )
            if change := _forecast_change(previous, data, now, self._noise):
                self._fire(
                    EVENT_FORECAST_CHANGED,
                    {
                        **change,
                        "old_slots": [
                            slot.as_dict() for slot in previous.forecast_slots
                        ],
                        "new_slots": [slot.as_dict() for slot in data.forecast_slots],
                        "old_summary_direction": _summary_direction(previous),
                        "new_summary_direction": _summary_direction(data),
                        "source": data.source,
                        "last_update": data.last_update,
                    },
                )

        self.check_warning(data, now, initial=previous is None)

    def check_warning(
        self, data: FraBetriebsrichtungData, now: datetime, *, initial: bool = False
    ) -> None:
        """Advance both alert types on polling and on local minute ticks."""
        if not data.current_direction:
            return
        if data.current_direction == self._noise:
            self._noise_alert.reset()
            self._quiet_alert.check(data, now, initial)
        else:
            self._quiet_alert.reset()
            self._noise_alert.check(data, now, initial)


class _Warning:
    """One upcoming phase with a stable identity across forecast revisions."""

    def __init__(self, fire, noise: str, windows: set[int], *, quiet: bool):
        self.fire = fire
        self.noise = noise
        self.windows = windows
        self.quiet = quiet
        self.sent: set[tuple[datetime, int]] = set()
        self.reset()

    def reset(self):
        self.start: datetime | None = None
        self.cancelled = False
        self.warning_id = None
        self.revision = 0

    def emit(self, event, data, **payload):
        if self.warning_id is None:
            self.warning_id = uuid4().hex
        self.revision += 1
        self.fire(
            event,
            {
                "warning_id": self.warning_id,
                "revision": self.revision,
                "noise_direction": self.noise,
                "source": data.source,
                "last_update": data.last_update,
                **payload,
            },
        )

    def revise(self, data, start, now):
        old = self.start
        if old is None:
            return
        if old <= now:
            self.reset()
            return
        if self.cancelled:
            if start == old:
                self.cancelled = False
                self.emit(
                    EVENT_QUIET_RESTORED if self.quiet else EVENT_NOISE_RESTORED,
                    data,
                    start=start.isoformat(),
                    starts_in_minutes=ceil((start - now).total_seconds() / 60),
                )
            elif start:
                self.reset()
            return
        if old == start:
            return
        # A gap or a mixed prediction cannot retract a previous notice.
        replacement = next(
            (
                s.direction
                for s in data.forecast_slots
                if (bounds := s.bounds()) and bounds[0] <= old < bounds[1]
            ),
            None,
        )
        if replacement not in DIRECTION_OPTIONS:
            return
        still_expected = (
            (replacement != self.noise) if self.quiet else (replacement == self.noise)
        )
        if still_expected and (not start or start > old):
            return
        if start:
            self.emit(
                EVENT_QUIET_RESCHEDULED if self.quiet else EVENT_NOISE_RESCHEDULED,
                data,
                old_start=old.isoformat(),
                new_start=start.isoformat(),
                shift_minutes=round((start - old).total_seconds() / 60),
            )
            self.start = start
        else:
            self.cancelled = True
            self.emit(
                EVENT_QUIET_CANCELLED if self.quiet else EVENT_NOISE_CANCELLED,
                data,
                old_start=old.isoformat(),
                new_start=None,
            )

    def check(self, data, now, initial):
        self.sent = {pair for pair in self.sent if pair[0] >= now}
        slot = None
        if self.quiet:
            start = upcoming(data, now, self.noise, quiet=True)
        else:
            slot = next_noise_slot(data, self.noise, now)
            start = slot_start_datetime(slot) if slot else None
        self.revise(data, start, now)
        if start is None:
            return
        lead = ceil((start - now).total_seconds() / 60)
        due = [m for m in self.windows if lead <= m and (start, m) not in self.sent]
        if not due:
            return
        self.sent.update((start, m) for m in due)
        if initial:
            return
        self.start = start
        payload = {
            "start": start.isoformat(),
            "starts_in_minutes": lead,
            "warning_minutes": min(due),
            "current_direction": data.current_direction,
        }
        if slot:
            payload["next_slot"] = slot.as_dict()
        self.emit(
            EVENT_QUIET_WARNING if self.quiet else EVENT_NOISE_WARNING, data, **payload
        )
