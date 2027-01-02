# FRA event reference

[Deutsch](Ereignisse.md)

Listen under **Developer tools → Events**. Each row gives the complete Home
Assistant event name. Use `trigger.event.data` in an automation. Times in
`start`, `old_start` and `new_start` use ISO 8601 with an offset. Compare
instants, since the offset may change at daylight saving boundaries.
`last_update` is the provider's display text and can be null.

## Observations and availability

| Event | When to use it | Payload |
| --- | --- | --- |
| `fra_betriebsrichtung_direction_changed` | A new observation differs from the last confirmed direction. | Direction fields below |
| `fra_betriebsrichtung_noise_started` | The observed direction now matches the integration's noise setting. | Direction fields, `noise_active` true |
| `fra_betriebsrichtung_noise_ended` | The observed direction no longer matches. | Direction fields, `noise_active` false |
| `fra_betriebsrichtung_source_changed` | A different source or combination now supplies usable data. | `old_source`, `new_source`, `fallback_used`, `last_update` |
| `fra_betriebsrichtung_data_unavailable` | First complete failure after a usable poll. | Empty object |
| `fra_betriebsrichtung_data_restored` | First usable poll after a complete outage. A forecast alone is sufficient. | `source` |

Direction fields are `old_direction`, `new_direction`, `noise_direction`,
`noise_active`, `source`, `last_update` and `next_slot` (possibly null).
A switch emits both a direction event and one noise event. Choose one trigger
to avoid duplicate messages. A missing observation cannot prove a switch.

## Forecast changes

`fra_betriebsrichtung_forecast_changed` reports a change in remaining coverage
or direction. The payload includes:

- `old_slots`, `new_slots` with the original [slot format](../README.md#entity-attributes),
  `old_summary_direction`, `new_summary_direction`, `source`, `last_update`.
- `change_type` is `added`, `removed`, `timing`, `direction` or `summary`.
  `first_changed_slot` is null for summary changes. `previous_direction` and
  `new_direction` may be null for missing coverage.
- `affects_next_noise` indicates a change to the upcoming noise phase or
  the end of the current noise phase. For timed comparisons with both starts
  available, `old_start`, `new_start` and signed `shift_minutes` are included.

Expiry alone, a new publication timestamp or splitting a continuous phase
into equal-direction samples does not fire this event.

## Warning lifecycle

Every row below includes `warning_id`, `revision`, `source`, `last_update` and
`noise_direction`. The ID identifies a notification across threshold crossings,
rescheduling, explicit cancellation and restoration. Revision starts at 1 and
increments per message. Home Assistant saves pending IDs, revisions and sent thresholds
per entry. With unchanged settings a restart preserves them. The first poll
can revise a saved warning, but skips new threshold notifications already due.
Changing direction resets both trackers. Changing only extra thresholds resets
the noise tracker. Removing the integration removes the stored cycles.

The warning binary sensor tracks noise in the primary window. Its attributes
describe the current advisory, even during noise when the next advisory is
about quiet. Look for `warning_kind` (noise or quiet), `warning_id`,
`warning_revision`, `warning_start` and `warning_state`. These attributes
disappear when no advisory is active.

| Warning sensor attribute | Meaning |
| --- | --- |
| `warning_starts_in_minutes` | Minutes to the announced noise or quiet start in `warning_start`. Only present during an advisory. |
| `starts_in_minutes` | Minutes to the next forecast noise slot in `next_slot`, regardless of advisory kind. |

At 13:25 an uncertain advisory for 14:00 has 35 minutes left. If the next
forecast noise slot begins at 14:15, the second value is 50. Repeated checks
at the exact same start do not repeat a sent threshold. A zero-minute
threshold requires a check at the exact start.

```mermaid
stateDiagram-v2
    [*] --> announced : threshold reached
    announced --> uncertain : old start unclear
    uncertain --> announced : confirmed or rescheduled
    uncertain --> cancelled : contrary evidence
    announced --> cancelled : contrary evidence
    cancelled --> announced : any linked future start returns
    announced --> awaiting_confirmation : earlier start passed, later start still pending
    uncertain --> awaiting_confirmation : earlier start passed, later start still pending
    awaiting_confirmation --> cancelled : contradicted without linked replacement
    awaiting_confirmation --> announced : revised start
    awaiting_confirmation --> [*] : switch observed or deadline passed
    announced --> [*] : start reached
    uncertain --> [*] : start reached
    cancelled --> [*] : last linked start reached
```

For both noise and quiet, a definite 13:45–13:55 phase moves a 14:00 warning
forward even if coverage at 14:00 is missing. If the direction stays unchanged
and the forecast returns to 14:00 at 13:46, a `*_rescheduled` event updates
the same warning with a higher revision. Restoration requires explicit cancellation.

In Europe/Berlin the examples display **02:30 CEST** and then **02:30 CET**
when clocks go back. Add `%Z` to the time format in existing automations
to distinguish these times.

A cancelled 14:00 start remains eligible for restoration until 14:00, even
if an intervening 14:15 forecast is announced and cancelled. A gap at 14:00
keeps the original notice uncertain. It cannot silently move to 14:15.

| Event | Trigger | Additional fields |
| --- | --- | --- |
| `fra_betriebsrichtung_noise_warning` | While quiet, a matching or mixed phase enters a configured window. | `start`, `current_direction`, `warning_minutes`, `starts_in_minutes`, `next_slot` |
| `fra_betriebsrichtung_quiet_warning` | During noise, an unambiguous quiet phase enters the primary window. | `start`, `current_direction`, `warning_minutes`, `starts_in_minutes` |
| `fra_betriebsrichtung_noise_rescheduled` | The announced noise start moves. | `old_start`, `new_start`, `shift_minutes` |
| `fra_betriebsrichtung_quiet_rescheduled` | The announced quiet start moves. | `old_start`, `new_start`, `shift_minutes` |
| `fra_betriebsrichtung_noise_warning_cancelled` | The old start is contradicted without a replacement or a previously cancelled start takes priority. | `old_start`, `new_start` null |
| `fra_betriebsrichtung_quiet_warning_cancelled` | The old start is contradicted without a replacement or a previously cancelled start takes priority. | `old_start`, `new_start` null |
| `fra_betriebsrichtung_noise_warning_restored` | The explicitly cancelled noise start returns before it is due. | `start`, `starts_in_minutes` |
| `fra_betriebsrichtung_quiet_warning_restored` | The explicitly cancelled quiet start returns before it is due. | `start`, `starts_in_minutes` |

### Warning states and revisions

| State | Meaning | What an automation sees |
| --- | --- | --- |
| No active warning | No threshold was announced or the phase ended. | No advisory attributes. A first poll records already due thresholds silently. |
| `announced` | A threshold was announced, a start moved or an earlier start returned. | Sensor attributes and the corresponding warning, rescheduling or restoration event. |
| `uncertain` | The old start lacks decisive evidence. | The original time and ID remain visible. A gap alone produces no cancellation. |
| `awaiting_confirmation` | An earlier start passed without an observed switch. | The ID remains available through the last linked start. The countdown reads 0. |
| `cancelled` | Contrary evidence withdrew the notice, or another cancelled cycle took priority. | A cancellation event removes the notice. This state is stored internally and is absent from the active sensor attributes. |

A complete outage pauses local checks. A forecast without a confirmed direction
cannot issue a warning. A dashboard override has no effect on events.
Changing between uncertain and announced without a new message does not
increment the revision. A positive shift means later.

With a 60-minute lead and the first warning at 13:20, moving 14:00 → 14:15 →
14:00 over the next two minutes produces two rescheduling events and four
messages in total. Revision 1 announces 14:00, revision 2 moves it to 14:15,
revision 3 announces that newly due start and revision 4 moves it back.
Each start and threshold can trigger a warning only once.

If the forecast instead cancels 14:15 after revision 3, revision 4 dismisses
the notification. A return to 14:00 before it is due restores the same ID at
revision 5, even after a reload. Each cancelled cycle remembers its distinct
starts until the last one is due. An unrelated start begins a new cycle.
Older stores cannot reconstruct earlier starts that were never saved.

### Troubleshoot a lingering notification

Suppose a 14:00 phase moves to 13:45 and a separate phase at 17:00 already
appears in the forecast. If no switch is observed at 13:45, a minute tick
alone cannot move the notice to 17:00.

- A gap or unchanged prediction keeps the notice pending. Diagnostics show
  the final linked start in `active_warning.confirmation_deadline`, here 14:00.
- Explicit contrary evidence at 13:45 with no replacement by the deadline
  triggers `*_warning_cancelled`. A separate later phase earns its own ID
  when it enters a warning window.
- A return to 14:00 before the deadline produces `*_rescheduled` before
  cancellation or `*_warning_restored` after cancellation.

Check the ID and cancellation trigger in the automation trace. Expiry alone
does not dismiss a persistent notification. For a missing first alert, check
the confirmed direction and thresholds already due at setup. Changing the
primary window resets both trackers even when swapping primary and extra
minutes leaves the combined set unchanged.

The diagnostics field `active_warning` shows kind, state, revision, current
start, the number of distinct earlier starts (`previous_start_count`) and
consumed lead times for this start (`sent_thresholds`, in minutes). It is
null without an active advisory. The ID and full list of previous starts are omitted.

### Example of a restored noise warning

```json
{
  "warning_id": "c289cdd6b53545b994b83944136e90e4",
  "revision": 3,
  "noise_direction": "BR 07",
  "source": "Umwelthaus",
  "last_update": null,
  "start": "2026-07-09T14:00:00+02:00",
  "starts_in_minutes": 40
}
```

### Parallel notifications

At 13:46 an early 13:45 start still awaits confirmation until 14:00.
Another phase starts at 13:58. With a 60-minute window, the second phase
now triggers its own notification with 12 minutes left. This works for
noise and quiet. The sensor prioritizes the upcoming notice. Diagnostics
show `active_warning_count` and all open states in `active_warnings`
without IDs. The primary notice remains available as `active_warning`.

Both automations below use the event's `warning_id` in the notification
ID. Cancelling the first notice leaves the second visible. Read the ID
from each event because the sensor may already show the next notice.

### Update a single notification

This example keeps one persistent notification per warning. A revision
replaces its text. A cancellation removes it. Restoration recreates it.
The notification remains until dismissed or cancelled.

```yaml
alias: "FRA – Follow a noise warning"
mode: queued
max: 20
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning
  - trigger: event
    event_type: fra_betriebsrichtung_noise_rescheduled
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning_cancelled
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning_restored
actions:
  - variables:
      notice: "fra_{{ trigger.event.data.warning_id }}"
  - if:
      - condition: template
        value_template: "{{ trigger.event.event_type.endswith('_cancelled') }}"
    then:
      - action: persistent_notification.dismiss
        data:
          notification_id: "{{ notice }}"
    else:
      - action: persistent_notification.create
        data:
          notification_id: "{{ notice }}"
          title: "FRA · Noise"
          message: >-
            Possible noise from
            {{ as_local(as_datetime(trigger.event.data.new_start | default(trigger.event.data.start))).strftime('%d.%m. %H:%M %Z') }}
            (revision {{ trigger.event.data.revision }}).
```

### Follow a quiet period through cancellation and return

This second automation tracks quiet forecasts independently. A change to a
previously announced time updates the same notification, including after
multiple shifts, explicit cancellation and a restart.

```yaml
alias: "FRA – Follow a quiet period"
mode: queued
max: 20
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_warning
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_rescheduled
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_warning_cancelled
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_warning_restored
actions:
  - variables:
      notice: "fra_{{ trigger.event.data.warning_id }}"
  - if:
      - condition: template
        value_template: "{{ trigger.event.event_type.endswith('_cancelled') }}"
    then:
      - action: persistent_notification.dismiss
        data:
          notification_id: "{{ notice }}"
    else:
      - action: persistent_notification.create
        data:
          notification_id: "{{ notice }}"
          title: "FRA · Quiet"
          message: >-
            Quiet expected from
            {{ as_local(as_datetime(trigger.event.data.new_start | default(trigger.event.data.start))).strftime('%d.%m. %H:%M %Z') }}
            (revision {{ trigger.event.data.revision }}).
```
