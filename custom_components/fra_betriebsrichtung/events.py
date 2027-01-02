"""Track FRA transitions for a single loaded configuration entry."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from itertools import zip_longest
from math import ceil
from uuid import uuid4

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store

from .const import (
    DIRECTION_OPTIONS,
    DOMAIN,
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
from .history import _instant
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
        self._primary_minutes = warning_minutes
        self._noise_alert = _Warning(
            self._fire, noise_direction, set(extras) | {warning_minutes}, quiet=False
        )
        self._quiet_alert = _Warning(
            self._fire, noise_direction, {warning_minutes}, quiet=True
        )
        self._confirmed: str | None = None
        self._failed = False

    _store = None
    _saved = None

    async def async_load(self, hass, entry_id):
        """Load the last warning cycles before establishing the poll baseline."""
        self._store = warning_store(hass, entry_id)
        try:
            self._saved = await self._store.async_load()
        except (HomeAssistantError, OSError):
            logging.getLogger(__name__).warning(
                "Unable to load FRA warnings", exc_info=True
            )
            return
        self.restore(self._saved)

    async def async_flush(self):
        """Finish a queued store write before another entry instance loads."""
        if self._store:
            try:
                await self._store.async_save(self.snapshot())
            except (HomeAssistantError, OSError):
                logging.getLogger(__name__).warning(
                    "Unable to save FRA warnings", exc_info=True
                )

    def snapshot(self):
        """Return a detached JSON snapshot including the applicable settings."""
        return {
            "direction": self._noise,
            "primary_minutes": self._primary_minutes,
            "noise": self._noise_alert.snapshot(),
            "quiet": self._quiet_alert.snapshot(),
        }

    def restore(self, snapshot):
        """Ignore records from another local noise direction."""
        if isinstance(snapshot, dict) and snapshot.get("direction") == self._noise:
            # Before 1.0.7 the quiet tracker alone stored the primary window.
            primary = snapshot.get("primary_minutes")
            quiet = snapshot.get("quiet")
            if primary is None and isinstance(quiet, dict):
                if quiet.get("windows") != [self._primary_minutes]:
                    return
            elif primary != self._primary_minutes:
                return
            self._noise_alert.restore(snapshot.get("noise"))
            self._quiet_alert.restore(snapshot.get("quiet"))

    @property
    def warning_attributes(self):
        """Describe the active advisory independently of the sensor threshold."""
        return self.warning_attributes_at(None)

    def _open_warnings(self):
        for tracker in (self._noise_alert, self._quiet_alert):
            for alert in tracker.open_alerts():
                yield tracker, alert

    @staticmethod
    def _attributes(tracker, alert):
        return {
            "warning_id": alert.warning_id,
            "warning_revision": alert.revision,
            "warning_kind": "quiet" if tracker.quiet else "noise",
            "warning_start": alert.start.isoformat(),
            "warning_state": alert.state.value,
        }

    def warning_attributes_at(self, now: datetime | None) -> dict:
        """Prefer the next announced phase over a past, unconfirmed start."""
        for tracker, alert in self._open_warnings():
            attrs = self._attributes(tracker, alert)
            if now is not None:
                attrs["warning_starts_in_minutes"] = max(
                    0, ceil((alert.start - now.astimezone(UTC)).total_seconds() / 60)
                )
            return attrs
        return {}

    @property
    def all_warning_diagnostics(self) -> list[dict]:
        """Report overlapping cycles without notification identifiers."""
        rows = []
        for tracker, alert in self._open_warnings():
            attrs = self._attributes(tracker, alert)
            attrs.pop("warning_id")
            if (
                alert.state == WarningState.AWAITING_CONFIRMATION
                and alert.previous_starts
            ):
                attrs["confirmation_deadline"] = max(alert.previous_starts).isoformat()
            attrs["previous_start_count"] = len(alert.previous_starts)
            attrs["sent_thresholds"] = sorted(
                m for t, m in tracker.sent if t == alert.start
            )
            rows.append(attrs)
        return rows

    @property
    def warning_diagnostics(self) -> dict | None:
        return next(iter(self.all_warning_diagnostics), None)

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
        now = now.astimezone(UTC)
        for tracker in (self._noise_alert, self._quiet_alert):
            tracker.expire(now)
        if data.current_direction == self._noise:
            self._noise_alert.confirm()
            self._quiet_alert.check(data, now, initial)
        elif data.current_direction:
            self._quiet_alert.confirm()
            self._noise_alert.check(data, now, initial)

        if self._store and (snapshot := self.snapshot()) != self._saved:
            self._saved = snapshot
            self._store.async_delay_save(lambda: snapshot, 0)


def warning_store(hass, entry_id):
    """Use a separate, entry-scoped atomic store."""
    return Store(hass, 1, f"{DOMAIN}.{entry_id}.warnings", atomic_writes=True)


class WarningState(StrEnum):
    """Stable values for the warning sensor and the version-1 store."""

    ANNOUNCED = "announced"
    UNCERTAIN = "uncertain"
    AWAITING_CONFIRMATION = "awaiting_confirmation"
    CANCELLED = "cancelled"


@dataclass
class _Alert:
    start: datetime
    warning_id: str = field(default_factory=lambda: uuid4().hex)
    revision: int = 0
    state: WarningState = WarningState.ANNOUNCED

    previous_starts: set[datetime] = field(default_factory=set)

    def move(self, start: datetime) -> None:
        """Retain every distinct start belonging to this warning ID."""
        self.previous_starts.add(self.start)
        self.previous_starts.discard(start)
        self.start = start

    def snapshot(self):
        return {
            **vars(self),
            "start": self.start.isoformat(),
            "previous_starts": [t.isoformat() for t in sorted(self.previous_starts)],
        }


class _Warning:
    """Track the next phase and independently pending earlier cycles."""

    def __init__(self, fire, noise: str, windows: set[int], *, quiet: bool):
        self.fire = fire
        self.noise = noise
        self.windows = windows
        self.quiet = quiet
        self.sent: set[tuple[datetime, int]] = set()
        self.active: _Alert | None = None
        self.cancelled: dict[str, _Alert] = {}
        self.pending: dict[str, _Alert] = {}

    def open_alerts(self):
        if self.active:
            yield self.active
        yield from self.pending.values()

    def confirm(self):
        self.active = None
        self.pending.clear()

    def snapshot(self):
        return {
            "windows": sorted(self.windows),
            "sent": [[t.isoformat(), m] for t, m in sorted(self.sent)],
            "alerts": [
                a.snapshot() for a in [*self.open_alerts(), *self.cancelled.values()]
            ],
        }

    def restore(self, record):
        if not isinstance(record, dict) or record.get("windows") != sorted(
            self.windows
        ):
            return
        sent, alerts = record.get("sent"), record.get("alerts")
        if not isinstance(sent, list) or not isinstance(alerts, list):
            return
        for pair in sent:
            if (
                isinstance(pair, list)
                and len(pair) == 2
                and (t := _instant(pair[0]))
                and isinstance(pair[1], int)
                and pair[1] in self.windows
            ):
                self.sent.add((t, pair[1]))
        for row in alerts:
            if not isinstance(row, dict) or not (start := _instant(row.get("start"))):
                continue
            uid, rev, state = (
                row.get("warning_id"),
                row.get("revision"),
                row.get("state"),
            )
            if (
                not isinstance(uid, str)
                or not uid
                or not isinstance(rev, int)
                or rev < 1
            ):
                continue
            try:
                state = WarningState(state)
            except ValueError:
                continue
            alert = _Alert(start, uid, rev, state)
            previous = row.get("previous_starts", [])
            if isinstance(previous, list):
                alert.previous_starts = {
                    t for raw in previous if (t := _instant(raw)) and t != start
                }
            if state == WarningState.CANCELLED:
                self.cancelled[uid] = alert
            elif state == WarningState.AWAITING_CONFIRMATION or self.active:
                self.pending[uid] = alert
            else:
                self.active = alert

    def expire(self, now):
        # Both slot selectors include the exact start (zero-minute windows).
        # Keep threshold receipts for that same inclusive boundary.
        self.sent = {pair for pair in self.sent if pair[0] >= now}
        self.cancelled = {
            uid: a
            for uid, a in self.cancelled.items()
            if a.start > now or any(t > now for t in a.previous_starts)
        }
        # v1 stores already contain an alerts list. Keep every live cycle
        # and promote the nearest future notice to the legacy sensor fields.
        live = []
        for alert in self.open_alerts():
            if alert.start < now:
                if not any(t >= now for t in alert.previous_starts):
                    continue
                alert.state = WarningState.AWAITING_CONFIRMATION
            live.append(alert)
        future = [a for a in live if a.state != WarningState.AWAITING_CONFIRMATION]
        self.active = min(future, key=lambda a: a.start, default=None)
        self.pending = {a.warning_id: a for a in live if a is not self.active}

    def emit(self, event, data, *, alert=None, **payload):
        alert = alert or self.active
        assert alert
        alert.revision += 1
        self.fire(
            event,
            {
                "warning_id": alert.warning_id,
                "revision": alert.revision,
                "noise_direction": self.noise,
                "source": data.source,
                "last_update": data.last_update,
                **payload,
            },
        )

    def _expected_at(self, data, at: datetime) -> bool | None:
        """Distinguish a definite contradiction from gaps and transitions."""
        for slot in data.forecast_slots:
            if (
                (bounds := slot.bounds())
                and bounds[0] <= at < bounds[1]
                and slot.direction in DIRECTION_OPTIONS
            ):
                return (slot.direction == self.noise) != self.quiet
        return None

    def revise(self, data, start, returning, *, definite):
        if not self.active:
            return
        old = self.active.start
        waiting = self.active.state == WarningState.AWAITING_CONFIRMATION
        if old == start:
            self.active.state = WarningState.ANNOUNCED
            return
        # A definite earlier start is actionable even when coverage ends
        # before the old time. Gaps alone never cancel or postpone a notice.
        earlier = definite and start is not None and start < old
        if not waiting and not earlier:
            still_expected = self._expected_at(data, old)
            if still_expected is None:
                self.active.state = WarningState.UNCERTAIN
                return
            if still_expected and (not start or start > old):
                self.active.state = WarningState.UNCERTAIN
                return
        self.active.state = WarningState.ANNOUNCED
        if start and not returning:
            self.emit(
                EVENT_QUIET_RESCHEDULED if self.quiet else EVENT_NOISE_RESCHEDULED,
                data,
                old_start=old.isoformat(),
                new_start=start.isoformat(),
                shift_minutes=round((start - old).total_seconds() / 60),
            )
            self.active.move(start)
        else:
            self.active.state = WarningState.CANCELLED
            self.cancelled[self.active.warning_id] = self.active
            self.emit(
                EVENT_QUIET_CANCELLED if self.quiet else EVENT_NOISE_CANCELLED,
                data,
                old_start=old.isoformat(),
                new_start=None,
            )
            self.active = None

    def _reconcile_pending(self, data, start):
        """Resolve only cycles supported or contradicted by this forecast."""
        for uid, alert in list(self.pending.items()):
            waiting = alert.state == WarningState.AWAITING_CONFIRMATION
            linked = start == alert.start or start in alert.previous_starts
            contradicted = self._expected_at(data, alert.start) is False
            if not linked and not contradicted:
                continue
            previous = self.active
            self.active = self.pending.pop(uid)
            if linked or (
                waiting
                and start
                and not previous
                and start <= max(alert.previous_starts)
            ):
                # A formerly linked start can return while a distinct later
                # notice is still forecast. Keep its ID for the next turn.
                if previous:
                    if self._expected_at(data, previous.start) is False:
                        self.active = previous
                        self.revise(data, None, None, definite=False)
                        self.active = alert
                    else:
                        self.pending[previous.warning_id] = previous
                continue
            self.revise(data, None, None, definite=False)
            self.active = previous

    def check(self, data, now, initial):
        slot = None
        if self.quiet:
            start = upcoming(data, now, self.noise, quiet=True)
        else:
            slot = next_noise_slot(data, self.noise, now)
            start = slot_start_datetime(slot) if slot else None
        self._reconcile_pending(data, start)
        # A cancellation covers the entire warning, including earlier
        # announced starts that already consumed their threshold receipts.
        returning = next(
            (
                a
                for a in self.cancelled.values()
                if start
                and start > now
                and (start == a.start or start in a.previous_starts)
            ),
            None,
        )
        self.revise(
            data,
            start,
            returning,
            definite=self.quiet or bool(slot and slot.direction == self.noise),
        )
        # A returning earlier start must not suppress extra thresholds
        # on a separate future notice that is still in the forecast.
        for pending in self.pending.values():
            if pending.start <= now or pending.start == start:
                continue
            for phase in data.phases:
                if slot_start_datetime(phase) != pending.start:
                    continue
                if self.quiet:
                    matches = (
                        phase.direction in DIRECTION_OPTIONS
                        and phase.direction != self.noise
                    )
                else:
                    matches = slot_matches_direction(phase, self.noise)
                if matches:
                    self._notify_due(
                        data,
                        pending.start,
                        now,
                        initial,
                        None if self.quiet else phase,
                        pending,
                    )
                break
        if start is None or (
            self.active and self.active.state == WarningState.UNCERTAIN
        ):
            return
        lead = ceil((start - now).total_seconds() / 60)
        if returning:
            self.active = self.cancelled.pop(returning.warning_id)
            self.active.move(start)
            self.active.state = WarningState.ANNOUNCED
            self.emit(
                EVENT_QUIET_RESTORED if self.quiet else EVENT_NOISE_RESTORED,
                data,
                start=start.isoformat(),
                starts_in_minutes=lead,
            )
        self._notify_due(data, start, now, initial, slot, self.active)

    def _notify_due(self, data, start, now, initial, slot, alert):
        lead = ceil((start - now).total_seconds() / 60)
        due = [m for m in self.windows if lead <= m and (start, m) not in self.sent]
        if not due:
            return
        self.sent.update((start, m) for m in due)
        if initial:
            return
        if alert is None:
            self.active = alert = _Alert(start)
        payload = {
            "start": start.isoformat(),
            "starts_in_minutes": lead,
            "warning_minutes": min(due),
            "current_direction": data.current_direction,
        }
        if slot:
            payload["next_slot"] = slot.as_dict()
        self.emit(
            EVENT_QUIET_WARNING if self.quiet else EVENT_NOISE_WARNING,
            data,
            alert=alert,
            **payload,
        )
