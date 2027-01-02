# FRA Betriebsrichtung for Home Assistant

[![version](https://img.shields.io/github/manifest-json/v/Orishas/fra_betriebsrichtung?filename=custom_components%2Ffra_betriebsrichtung%2Fmanifest.json&color=slateblue)](https://github.com/Orishas/fra_betriebsrichtung/releases/latest)
[![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg?logo=HomeAssistantCommunityStore&logoColor=white)](https://www.hacs.xyz/)
[![HACS validation](https://github.com/Orishas/fra_betriebsrichtung/actions/workflows/hacs.yml/badge.svg)](https://github.com/Orishas/fra_betriebsrichtung/actions/workflows/hacs.yml)
[![Hassfest](https://github.com/Orishas/fra_betriebsrichtung/actions/workflows/hassfest.yml/badge.svg)](https://github.com/Orishas/fra_betriebsrichtung/actions/workflows/hassfest.yml)

[Deutsche Anleitung](docs/Deutsch.md) · [Installation](#installation) · [Dashboard](#dashboard-card) · [Entities](#entities) · [Events](#events) · [Automations](#automation-examples) · [Troubleshooting](#troubleshooting)

Find out which way aircraft are operating at Frankfurt Airport (FRA), when
the direction may change and when to expect aircraft noise at your location.
Choose the direction that usually affects you. The integration uses that
choice to estimate noise exposure. It does not measure sound levels.

**Requirements** — Home Assistant Core 2026.4.0 or later and internet access.
The integration supports one configuration entry. No account or API key is required.

## Quick start

1. [Install the integration](#installation) and choose the direction you hear at home.
2. Add **FRA Betriebsrichtung** to a dashboard. Open a day to inspect its intervals.
3. For an alert that follows changes, copy the [notification example](docs/Events.md).

See how the card distinguishes [possible noise](docs/images/transition.png)
and labels a [25-hour day](docs/images/clock.png). The right column totals noise time.

| Westbound · light theme | Eastbound · dark theme |
| --- | --- |
| ![BR 25 with the next noise period and daily totals](docs/images/days.png) | ![BR 07 with the next quiet period and daily totals](docs/images/east.png) |

German interface with sample data. To try the card offline, download the
[release source archive](https://github.com/Orishas/fra_betriebsrichtung/releases/latest),
extract it and open [tests/preview.html](tests/preview.html) in a browser.
Keep the extracted directory structure intact.

## Installation

### HACS

1. Open HACS and search for `FRA Betriebsrichtung`.
2. Download it and restart Home Assistant.
3. Follow [Configuration](#configuration) below.

If it does not show up, add
`https://github.com/Orishas/fra_betriebsrichtung` as a custom repository with
category `Integration`.

### Manual

Extract a release and copy the entire `custom_components/fra_betriebsrichtung`
folder, including `www`, under your Home Assistant configuration directory.
Check that `config/custom_components/fra_betriebsrichtung/manifest.json` exists,
then restart Home Assistant.

## Configuration

1. Go to **Settings > Devices & services > Add integration** and pick
   `FRA Betriebsrichtung`.
2. Choose the operating direction that usually causes aircraft noise at your
   location (`BR 07` for easterly operations or `BR 25` for westerly
   operations).
3. Set the warning window from 0 to 360 minutes in 5-minute steps.
   The defaults are `BR 07` and 60 minutes. Choose a positive window for
   advance notice. Zero only matches a check at the exact predicted start.
   For an observed change use `fra_betriebsrichtung_noise_started`.

4. Optionally add more noise warning times in 5-minute steps from 5 to 360.
   For example, combine 120 and 15 with the default 60 minutes.

You can change these options later from the integration options. Only one
config entry is supported.

For example, with `BR 07` and 60 minutes selected, a slot starting at 14:00
can trigger a warning at 13:00 while the current direction is `BR 25`.
The noise start event waits for a confirmed change to `BR 07`. The two
notifications can therefore occur at different times.

After an update, restart Home Assistant and reload the dashboard. Existing
card configurations continue to work. Review [the event list](#events)
before adding new triggers to existing automations.

## Dashboard card

The integration ships its own card. It is served and registered automatically,
so there is no Lovelace resource to add by hand — after installing or updating
the integration, `FRA Betriebsrichtung` appears in the card picker. Force-reload
the browser once (Ctrl/Cmd + Shift + R) if it does not show up right away.

For a manual dashboard card, paste this YAML:

```yaml
type: custom:fra-betriebsrichtung-card
```

It finds the integration entities on its own, reads your configured noise
direction from the integration, and shows:

- the current operating direction with its plain-language label and how long it
  has been running
- when aircraft noise is next expected — or, while it is running, when quiet is
  expected to return
- a forecast timeline where segment width follows real slot duration, missing
  forecast slots stay visible as gaps, and a marker shows the current time

Solid segments indicate quiet periods, diagonal stripes indicate noise, dots
indicate transitions and dashed outlines indicate missing forecasts. Hover,
tap or slide across the timeline for times. Use Tab to focus a segment or
a whole row when intervals are narrow. Move with the arrow keys and dismiss
the time label with Escape. Repeated local times include their time zone.

Select a day or its noise total to inspect exact intervals. In compact mode,
select the date below the bar. Dates and segments scroll together on narrow
cards. The selected interval stays highlighted across refreshes while its
interval is still available. Intervals crossing midnight show both dates.

With `include_current` enabled, confirmed periods take precedence over
forecasts. Day details separate confirmed noise hours from hours based on
forecasts. Four confirmed hours plus nine forecast hours give 13 hours.
This estimate uses operating direction. It does not measure sound levels.
A lower bound (≥) excludes transitions and gaps. If coverage is incomplete
and no noise is known, the total remains open.

The integration keeps up to seven days of dated observations in local Home
Assistant storage. They survive direction changes and restarts. Removing
the entry removes its history store. Earlier switches cannot be reconstructed
from the current direction alone. Unobserved time can still use a forecast
where available. A source outage never extends an observation on its own.
Set `include_current: false` for a forecast-only timeline. The current
direction, duration, status badge, observations and weekly chart are hidden.
If the current reading disappears, automatic mode can still use the configured
noise direction from the forecast sensor for historical totals. The wind
model cannot confirm the current direction.

The headline flags active transitions, conflicts and gaps. A countdown
requires continuous coverage up to the expected change.
Times follow the browser calendar, including daylight saving changes.

When providers differ, the footer pairs each provider with its own publication
time if available. The current and forecast sensors expose `current_source`,
`forecast_source`, `current_last_update` and `forecast_last_update` when known.
Use these fields for provider-specific timestamps. The legacy `source` and
`last_update` describe the combined result. A missing wind-model timestamp
stays blank even when Umwelthaus has published a time.

Umwelthaus publishes a forecast timestamp. It supplies no separate publication
time for the observed direction, so `current_last_update` stays absent.
`current_since_start` is when the direction began. `last_success` is the
integration fetch time. A local time skipped by the Berlin spring transition
is invalid. For a repeated hour the wind model needs an unambiguous three-hour
neighbour to identify the instant. Otherwise the sample is omitted. An
ambiguous observation start leaves the duration unknown.

The aircraft diagram is schematic. The progress bar shows elapsed time from
the reported start to the next expected change when coverage is continuous.
Phase durations are lower bounds if the forecast ends mid-phase. The footer
separates the provider timestamp from the last successful fetch and marks
wind-model fallback data. If the fetch time is missing, the footer labels
the HA state age instead. A mixed phase at 11:00 followed by your noise
direction alone at 14:00 means noise is possible from 11:00 and forecast
for that single direction from 14:00. Warnings use the earlier start.

| Day details | Compact timeline |
| --- | --- |
| ![Day expanded to show start and end times](docs/images/details.png) | ![Compact timeline with date buttons](docs/images/compact.png) |

### Layouts

`days` (default) draws one row per day on a local calendar scale, which makes "quiet on
Sunday morning" readable at a glance:

```yaml
type: custom:fra-betriebsrichtung-card
layout: days
days: 5
show_history: true
```

`compact` draws a single continuous bar, for a dense dashboard:

```yaml
type: custom:fra-betriebsrichtung-card
layout: compact
days: 3
show_hero: false
```

With `show_history: true`, expand [the weekly view](docs/images/week.png)
for today and six previous browser-local dates. The percentage is the observed
fraction of the entire day, including on 23- and 25-hour days. A dash means no
observations. The chart needs `include_current` and a known noise direction.
The 168-hour sensor uses a rolling interval, so totals can differ.

With `show_quality`, the card compares predictions with later observations.
For each UTC hour, the first unambiguous prediction made 60–120 minutes
beforehand is saved locally. The forecast sensor counts `matching_samples`
out of `verified_samples` over seven days. Only samples with an observed
direction at the target instant count. This measures direction agreement,
not exact switch times or sound levels.

### Card options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `layout` | `days` \| `compact` | `days` | One row per day, or a single bar |
| `days` | number (1-10) | `5` | Days of forecast to show |
| `title` | string | integration name | Card title |
| `icon` | string | `mdi:airplane-takeoff` | Header icon |
| `show_header` | boolean | `true` | Title row |
| `show_hero` | boolean | `true` | Current state and next change |
| `show_runway` | boolean | `true` | Show the runway diagram in the status area |
| `show_progress` | boolean | `true` | Show progress towards an expected change |
| `show_phases` | boolean | `true` | Next noise and quiet periods in the status area |
| `show_totals` | boolean | `true` | Daily noise totals alongside day bars |
| `show_legend` | boolean | `true` | Colour legend |
| `show_now` | boolean | `true` | Current-time marker |
| `show_history` | boolean | `false` | Expandable history for today and six previous days |
| `show_quality` | boolean | `true` | Coverage status and sampled forecast matches |
| `show_footer` | boolean | `true` | Source and update time |
| `include_current` | boolean | `true` | Show current status and observed periods |
| `noise_direction` | `auto` \| `BR 07` \| `BR 25` | `auto` | Override the direction for this card only |
| `forecast_entity` | entity id | auto | Forecast sensor |
| `direction_entity` | entity id | auto | Current direction sensor |
| `noise_entity` | entity id | auto | Aircraft noise binary sensor |

The visual editor exposes these options. `show_runway`, `show_progress` and
`show_phases` require `show_hero`. A card override never changes the sensors
or the events used by your automations. If automatic detection picks the
wrong entities, set all three entity IDs explicitly. A missing explicit ID
produces a message instead of switching sensors. Without a known noise
direction, the timeline distinguishes BR 07 and BR 25 and omits personal
noise predictions and totals.

### Theming

The card follows your Home Assistant theme. To override its colours, set these
variables in your theme:

```yaml
my_theme:
  fra-sky-color: "#55b7dc"
  fra-noise-color: "#c62828"
  fra-quiet-color: "#2e7d32"
  fra-mixed-color: "#97610b"
  fra-track-color: "#dbe0e6"
```

### Entities card

If you prefer a plain list:

```yaml
type: entities
title: FRA Betriebsrichtung
entities:
  - entity: sensor.fra_betriebsrichtung_current_direction
  - entity: sensor.fra_betriebsrichtung_forecast
  - entity: sensor.fra_betriebsrichtung_next_aircraft_noise
  - entity: binary_sensor.fra_betriebsrichtung_aircraft_noise
  - entity: binary_sensor.fra_betriebsrichtung_aircraft_noise_warning
```

## Entities

| Entity | English name | State | Purpose |
| --- | --- | --- | --- |
| `sensor.fra_betriebsrichtung_current_direction` | Operating direction | `BR 07` / `BR 25` | Current operating direction |
| `sensor.fra_betriebsrichtung_forecast` | Forecast | Direction, transition or summary | Next start, then the final active slot until it ends, or a summary for text-only forecasts |
| `sensor.fra_betriebsrichtung_next_aircraft_noise` | Next aircraft noise | timestamp | Start of the next forecast phase matching your noise direction |
| `binary_sensor.fra_betriebsrichtung_aircraft_noise` | Aircraft noise | `on` / `off` | Current direction matches your configured noise direction |
| `binary_sensor.fra_betriebsrichtung_aircraft_noise_warning` | Aircraft noise warning | `on` / `off` | Aircraft noise is forecast within your warning window |
| `sensor.fra_betriebsrichtung_next_change` | Next direction change | timestamp | Next change with continuous coverage |
| `sensor.fra_betriebsrichtung_next_quiet` | Next quiet period | timestamp | Next distinct quiet phase |
| `sensor.fra_betriebsrichtung_noise_today` | Confirmed noise today | h | Observed since Frankfurt midnight |
| `sensor.fra_betriebsrichtung_noise_forecast_today` | Remaining noise forecast today | h | Forecast until Frankfurt midnight |
| `sensor.fra_betriebsrichtung_noise_yesterday` | Noise yesterday | h | Previous Frankfurt day |
| `sensor.fra_betriebsrichtung_noise_last_7_days` | Noise in the last 7 days | h | Rolling 168 hours |
| `sensor.fra_betriebsrichtung_current_duration` | Current direction duration | min | Duration since reported or safely recovered start |
| `sensor.fra_betriebsrichtung_data_source` | Data source | text | Contributing sources, disabled by default |
| `sensor.fra_betriebsrichtung_last_success` | Last successful update | timestamp | Last usable poll, disabled by default |
| `binary_sensor.fra_betriebsrichtung_fallback` | Fallback active | on / off | Fallback contributed, disabled by default |

Check your actual IDs under **Developer tools > States** before copying
examples. A transition such as `BR 07 / BR 25` matches both noise directions
for warnings. When no matching start is available the next-noise timestamp
is unavailable. A missing current reading makes the noise and warning binary sensors unavailable.

Existing installations that already registered `fra_fra_betriebsrichtung_*`
entity IDs keep those registry IDs until they are manually renamed in Home
Assistant or the integration is removed and added again.

### Entity attributes

| Entity | Attributes |
| --- | --- |
| `sensor.fra_betriebsrichtung_current_direction` | `label`, `current_since_start`, `current_duration_minutes`, `observed_periods`, `source`, `last_update` |
| `sensor.fra_betriebsrichtung_forecast` | `next_slot`, `slots`, `noise_direction`, `last_success`, `matching_samples`, `verified_samples`, `observed_periods` (when current data is missing), `source`, `last_update` |
| `sensor.fra_betriebsrichtung_next_aircraft_noise` | `noise_direction`, `direction`, `transition`, `possible_start`, `single_direction_start`, `from`, `to`, `date`, `end`, `source`, `last_update` |
| `binary_sensor.fra_betriebsrichtung_aircraft_noise` | `noise_direction`, `current_direction`, `source`, `last_update` |
| `binary_sensor.fra_betriebsrichtung_aircraft_noise_warning` | `warning_minutes`, `starts_in_minutes`, `noise_direction`, `next_slot`, `source`, `last_update`, plus `warning_kind`, `warning_id`, `warning_revision`, `warning_state`, `warning_start` and `warning_starts_in_minutes` during an advisory |

Missing attributes can be omitted. The `slots` list contains the periods
supplied by the source, which can include earlier periods. Use `next_slot`
for the next start. Use ISO timestamps with offsets for calculations.
Here is one example of a `slots` value.

```json
[
  {
    "from": "06:00",
    "to": "14:00",
    "direction": "BR 25",
    "date": "2026-04-22",
    "start": "2026-04-22T06:00:00+02:00",
    "end": "2026-04-22T14:00:00+02:00"
  }
]
```

## Events

The [complete event reference](docs/Events.md) lists all 15 triggers, payloads
and example automations for updating noise and quiet notifications in place.
Warning events carry a stable `warning_id` and an increasing `revision` across
reloads with the same settings. A gap can make a warning uncertain. The warning
sensor exposes the active ID, revision, kind, start and state.
After an earlier start passes without a switch, `awaiting_confirmation`
keeps the warning open while a previously announced later start is pending.
A second independent phase can trigger its own warning while the earlier
one awaits confirmation. The sensor prioritizes the upcoming warning.
Diagnostics list both under `active_warnings` and give `active_warning_count`.
Use `warning_starts_in_minutes` with `warning_start` for the announced phase.
The original `starts_in_minutes` still tracks the next noise slot. The two
can differ during uncertain forecasts or quiet advisories.

- `fra_betriebsrichtung_noise_warning_restored` reactivates a cancelled noise start.
- `fra_betriebsrichtung_quiet_warning_cancelled` withdraws a quiet start on explicit contrary evidence.
- `fra_betriebsrichtung_quiet_rescheduled` reports a revised quiet start and signed shift.
- `fra_betriebsrichtung_quiet_warning_restored` reactivates a cancelled quiet start.

The integration fires `fra_betriebsrichtung_direction_changed` when the
current operating direction changes. For example, if you selected `BR 07` as your
noise direction, this event indicates that the direction now matches.
The source timestamp and next slot can be null.

```json
{
  "old_direction": "BR 25",
  "new_direction": "BR 07",
  "noise_direction": "BR 07",
  "noise_active": true,
  "source": "Umwelthaus",
  "last_update": "22.04.2026 14:05",
  "next_slot": null
}
```

The first successful update after setup or reload establishes a baseline.
Saved warnings can receive new revisions. Earlier events are never replayed. A forecast without a current reading leaves the
current direction unavailable. The integration remembers the last confirmed
direction in memory and compares it with the next confirmed reading, even
after a fallback-only period or failed polls. It cannot reconstruct unobserved
intermediate changes or their exact times.

### Additional events in v0.7.1

| Event | When it fires | Event data |
| --- | --- | --- |
| `fra_betriebsrichtung_noise_started` | Confirmed direction changes to your configured noise direction | Same seven fields as `direction_changed`, with `noise_active` true |
| `fra_betriebsrichtung_noise_ended` | Confirmed direction changes away from your noise direction | Same fields, with `noise_active` false |
| `fra_betriebsrichtung_noise_warning` | The next matching phase enters the warning window while the current direction is known and quiet | `current_direction`, `noise_direction`, `warning_minutes`, `starts_in_minutes`, `next_slot`, `source`, `last_update` |
| `fra_betriebsrichtung_forecast_changed` | Forecast slots change, appear or disappear, or the direction in a summary-only forecast changes | `old_slots`, `new_slots`, `old_summary_direction`, `new_summary_direction`, `source`, `last_update` |
| `fra_betriebsrichtung_source_changed` | The source or combination of sources supplying usable data changes | `old_source`, `new_source`, `fallback_used`, `last_update` |

Since v0.7.4, `forecast_changed` ignores expired intervals and a moving
start within the active slot. It still reports future schedule changes
and gaps. The original slot lists remain available. Additional fields are
`change_type` (`added`, `removed`, `timing`, `direction` or `summary`),
`first_changed_slot`, `previous_direction`, `new_direction` and
`affects_next_noise`. For summary changes the slot is null. The flag compares
the next matching phase and the end of any running noise phase.
Adjacent slots with the same direction form a single phase. Extra sample
boundaries do not restart warnings or hide later changes. Gaps separate phases.
The forecast sensor keeps the original `slots` and `next_slot`. The next-noise
sensor, warning events and refresh result use phase boundaries.

Noise refers to your integration setting, independent of dashboard overrides.
Start and end events reflect the confirmed operating direction.
Expect one direction event and one corresponding noise event per observed
switch. Use just one of these triggers for a single notification.

The warning binary sensor and quiet warning use the primary window.
Noise warning events also use extra windows. Checks run on refresh and
once a minute. If a late forecast crosses several thresholds at once,
only the shortest due threshold fires. Filter on `warning_minutes` if
an automation needs just one threshold. A start already inside the window at setup is silent.
Repeated updates for that start and threshold stay silent, even if a slot disappears and
returns. A new start can trigger a warning. A move from 14:00 to 15:00
and back to 14:00 emits two rescheduling events without repeating a previously sent
14:00 warning for the same threshold. Each message increments the revision,
including any newly due warning. If a cancellation intervenes, a previously
announced start can restore the same notification before that start is due.
A forecast that
includes both directions can trigger a warning, but cannot confirm a switch.

Forecast comparisons ignore changes to publication time alone. Summary
directions are null when structured slots are available. Slot lists use the
same format as the forecast sensor. A failed poll leaves the forecast baseline unchanged. See the outage events below.

### Check an event

In [Developer tools](https://www.home-assistant.io/docs/tools/dev-tools/),
open **Events**, enter the full event name under **Listen to events** and
start listening. Refreshing an unchanged direction will not trigger a switch.
Manually firing an event can trigger real automations and does not verify the integration.

## Service action

### `fra_betriebsrichtung.refresh`

Run this action without parameters to fetch fresh data. Set
`response_variable` in an automation to read these fields.

- `current_direction`
- `forecast_direction` — the next timed direction or the last active interval
  until it ends, matching the forecast sensor for timed forecasts
- `noise_active`
- `next_noise_slot` — only a matching interval starting now or later
- `source`
- `last_update`

If no config entry is loaded or the refresh fails, the action raises a Home
Assistant error so automations do not continue with stale data.

A successful fallback-only refresh can return `null` for `current_direction`
and `noise_active`. A summary without timed slots can leave `forecast_direction`
and `next_noise_slot` null. Only act on a positive match such as
`{{ fra.noise_active is true }}`.

### Additional metrics and events

The added sensors use the same `fra_betriebsrichtung_` prefix. `next_change`
requires continuous coverage. `next_quiet` reports the next known quiet start.
`noise_today`, `noise_yesterday` and `noise_last_7_days` report confirmed
hours, the last covering a rolling 168 hours. `noise_forecast_today` covers
the remainder of the Frankfurt day. Check `coverage_percent`, `covered_minutes`
and `complete` before using a partial total. Missing coverage means unknown.
`current_duration` is measured in minutes. Diagnostic sensors `data_source`
and `last_success` and binary sensor `fallback` start disabled.

| Event | When it fires |
| --- | --- |
| `fra_betriebsrichtung_noise_warning_cancelled` | The warned start is contradicted without a replacement or a previously cancelled start takes priority. |
| `fra_betriebsrichtung_noise_rescheduled` | The next warned start moves. Includes `old_start`, `new_start` and signed `shift_minutes`. |
| `fra_betriebsrichtung_data_unavailable` | Both sources fail after a successful update, once per outage. |
| `fra_betriebsrichtung_data_restored` | The next usable update succeeds. |
| `fra_betriebsrichtung_quiet_warning` | A known quiet start enters the warning window during noise. |

When coverage is missing at the announced time no cancellation is inferred.
An active observation remains visible without a forecast. A backdated report
that overlaps an opposing observation is quarantined. If a repeat reading
corroborates a change dated inside the last period, observations resume at
the first conflicting poll. Confirmed history is retained. Review
`data.errors` before using a conflicting report.

## Automation examples

Paste each block into the YAML editor of a **separate automation**.
The examples create a notification inside Home Assistant, so they need
no mobile app or device-specific action. To use `automations.yaml`, add
each automation as a list item as described in the
[Home Assistant YAML guide](https://www.home-assistant.io/docs/automation/yaml/).

### Notify when aircraft noise starts

Use `fra_betriebsrichtung_noise_ended` instead for the return to quiet.
Adjust the message accordingly.

```yaml
alias: "FRA – Noise direction active"
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_noise_started
actions:
  - action: persistent_notification.create
    data:
      title: "FRA"
      message: >-
        {{ trigger.event.data.new_direction }} is now active.
        Aircraft noise is likely at your location.
```

### Notify before forecast aircraft noise starts

```yaml
alias: "FRA – Advance warning"
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning
actions:
  - action: persistent_notification.create
    data:
      title: "FRA"
      message: >-
        Aircraft noise expected in {{ trigger.event.data.starts_in_minutes }}
        minutes ({{ trigger.event.data.noise_direction }}).
```

### React to direction changes

```yaml
alias: "FRA – Direction changed"
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_direction_changed
actions:
  - action: persistent_notification.create
    data:
      title: "FRA"
      message: >-
        Operating direction changed from {{ trigger.event.data.old_direction }}
        to {{ trigger.event.data.new_direction }}.
```

### Refresh before a critical automation

```yaml
alias: "FRA – Morning check"
triggers:
  - trigger: time
    at: "06:00:00"
actions:
  - action: fra_betriebsrichtung.refresh
    response_variable: fra
  - condition: template
    value_template: "{{ fra.noise_active is true }}"
  - action: persistent_notification.create
    data:
      title: "FRA"
      message: "Aircraft noise is likely under {{ fra.current_direction }}."
```

## Data sources

The integration polls public HTML pages every 30 minutes. It reports a
confirmed change when detected, which can be later than the actual switch.

- Primary: <https://www.umwelthaus.org/fluglaerm/anwendungen-service/aktuelle-betriebsrichtung-und-prognose/>
- Fallback: <https://betriebsrichtungsprognose.de/frankfurt-fra/>

The integration recalculates warnings and upcoming slots locally once a minute.
This does not increase the polling rate. A manual refresh waits for a new fetch.

The fallback source is used when primary data is incomplete or unavailable,
including when the primary page provides only a summary or all intervals have
ended. An expired fallback forecast is discarded too. A final active slot
can still be displayed without generating a new start or warning.

The parser accepts German and English month names for the reported start.
If the embedded forecast graph is malformed, the integration keeps a valid
current direction, records the graph error in diagnostics and tries the
fallback for timed intervals.

The fallback estimates future operating direction from wind data. It cannot
confirm the current direction. The integration skips weak tendencies and
readings with wind speeds below 3 kn. Missing or non-finite wind data,
tendencies outside −100 to 100 and conflicting directions at the same
timestamp leave gaps. Both sources are ordered by UTC time before building
intervals. Equal samples at the same time count once.

The [daily source check](.github/workflows/live-sources.yml) runs separately
from pull request checks at 06:17 UTC. It can also be started manually in
Actions. With the test dependencies installed, run
`python -m scripts.check_sources` from the repository root.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Card missing after an update | Restart Home Assistant, then force-reload the browser with Ctrl/Cmd + Shift + R. The card resource is registered automatically. |
| Forecast visible but current direction unavailable | Check the source. A forecast-only fallback cannot establish current noise exposure. |
| No warning | Check the configured noise direction and warning window. An already active noise period, unavailable direction or missing timed slot prevents a new warning. |
| Two notifications for one change | Check whether the automation listens to both the direction event and a noise start or end event. |
| Card and automation disagree | Check the card's `noise_direction` override and the selected sensor IDs. |
| All entities unavailable | Try [refresh](#service-action), then check the Home Assistant logs and integration diagnostics. Changes to the public HTML may affect parsing. |

Under **Settings > Devices & services**, open FRA Betriebsrichtung and
download diagnostics. The top-level `active_warning` describes the active
advisory, including its state, revision and consumed thresholds. See the
[event reference](docs/Events.md) for field meanings. `data.fallback_used` indicates that fallback data
contributed. `data.last_success` and `data.errors` describe the last successful
update. Check top-level `last_update_success` for the latest poll. If no update has succeeded, `data` can be null.

## Other airports

This integration covers Frankfurt only. For other airports, see
[Runway Direction](https://github.com/Orishas/runway_direction).

## Development

See the [upgrade and field test guide](docs/Development.md) and
[change log](CHANGELOG.md). Edit the modules in `frontend/`, then run
`node scripts/build_card.mjs` to update the bundled resource.

Use Python 3.14 and Node.js 24 as in the [test workflow](.github/workflows/tests.yml).
Install Home Assistant Core, beautifulsoup4, pytest, Ruff and coverage in a virtual environment. CI requires at least 95% Python line coverage.
The preview uses simulated entities and does not connect to your HA instance.

```bash
# Run these suites in separate processes to isolate the HA stubs.
python -m pytest tests        # unit tests with stubs
python -m pytest core_tests   # real HA Core with offline HTML fixtures
node --test tests/card.test.mjs   # dashboard card tests
# With Playwright, Chromium and axe-core installed
node tests/browser.mjs
```

## Acknowledgements

Thanks to the Umwelt- und Nachbarschaftshaus / Umwelthaus and to
betriebsrichtungsprognose.de for publishing operating direction information
for Frankfurt Airport.

Thanks to [@thecem](https://github.com/thecem) for the forecast bar idea that
the bundled dashboard card grew out of.

This integration is not affiliated with, endorsed by, or officially connected
to those websites or their operators.
