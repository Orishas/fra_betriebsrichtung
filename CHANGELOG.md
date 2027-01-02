# Changes since v0.7.4

## 1.0.8

- A pending early start can coexist with a new noise or quiet advisory.
  Keep separate IDs and revisions across restarts and report all open cycles
  in diagnostics.
- Show a publication time only for the provider and data it describes.
- Reject nonexistent Berlin times and resolve ambiguous wind-model times
  only with consistent neighbouring samples.
- Correct the upgrade guide and document parallel notifications.

## 1.0.7

- Keep an unconfirmed early start separate from a later independent phase.
  Cancel on explicit contrary evidence and preserve pending warnings across gaps.
- Track the primary lead time separately, including upgrades from older stores.
- Show a confirmation deadline in diagnostics and separate observation and
  forecast providers and publication times in sensors and on the card.
- Compare complete warning event streams with an independent reference model
  and cover reloads, changed options and multiple phases in both directions.

## 1.0.6

- Keep the warning ID when an earlier forecast start passes without an
  observed switch and a later linked start is still pending.
- Report definite earlier noise and quiet phases even across a forecast gap.
- Group timeline controls by measured width and strengthen keyboard focus.
- Distinguish repeated local times in English and German notifications.
- Cover 8,192 additional warning sequences, clock changes and 320 px layouts.

## 1.0.5

- Restore an explicitly cancelled warning when any of its previously announced
  future starts returns. Keep its ID and revision across reloads.
- Protect observed history through multiple corrections to the same phase.
- Preserve keyboard focus, selected interval and tooltip when a timeline row
  switches between grouped navigation and individual buttons.
- Add active warning diagnostics without notification IDs, document each
  state and distinguish rescheduling events from revision numbers.
- Add quiet-period automations in both guides and test combined warning
  sequences, reloads and keyboard navigation.

## 1.0.4

- Prevent duplicate noise and quiet warnings at the exact forecast start,
  including repeated checks and reloads with a zero-minute threshold.
- Keep the protected observation boundary when a provider revises an
  earlier timestamp after the opposing period expires.
- Add `warning_starts_in_minutes` for the announced phase. The existing
  `starts_in_minutes` still describes the next forecast noise slot.
- Distinguish repeated local times in tooltips, summaries and day details.
  Use arrow navigation for densely packed day intervals.
- Clarify first-refresh events and extend the regression simulation to 365 days.

## 1.0.3

- Restore cancelled noise and quiet starts even after intervening forecasts.
  Keep warning IDs and revisions across reloads and expose uncertain starts.
- Preserve corroborated history boundaries after older periods expire.
- Align dashboard guides and hour labels on 23- and 25-hour days.
  Distinguish repeated local times in the expanded view.
- Add a [German event reference](docs/Ereignisse.md), notification template
  tests with Home Assistant Core and a 90-day simulation.

## 1.0.2

- Preserve confirmed hours even when a backdated report overlaps only part of a period.
- Track noise and quiet warnings by ID and revision. Restore explicitly cancelled
  starts and deduplicate quiet alerts after rescheduling. See [events](docs/Events.md).
- Show possible and single-direction noise starts separately. Distinguish the
  last successful fetch from the source timestamp.
- Skip invalid yearless dates on both sources and cache phases per snapshot.
- Check every entity and event in the guides and require 95% Python coverage.

## 1.0.1

- Send each noise warning once per start and threshold, including after a
  schedule moves away and back. Keep the revision events.
- Use continuous phases for upcoming noise and quiet periods. Preserve source
  intervals in forecast events and report the first meaningful change.
- Retain the weekly chart on fallback, identify wind predictions and hide
  current conditions in forecast-only mode.
- Ignore invalid yearless leap-day timestamps without losing the source.
- Add regression tests and require at least 90% Python line coverage in CI.

## 1.0.0

Preserve existing entity identifiers, direction history and warning settings.
Expose the last poll result and verification counts in diagnostics.
See [upgrade and ongoing field validation](docs/Development.md).

### 0.9.0 milestone

- Add optional seven-day observations, coverage and prospective forecast checks.
- Allow additional noise warning thresholds. Split card sources into modules.

### 0.8.0 milestone

- Report next changes, quiet periods, confirmed and forecast hours and source health.
- Notify automations of warning revisions, quiet periods, outages and recovery.

### 0.7.5 milestone

- Protect newer observations from backdated reports and handle autumn clock changes.
- Compare equivalent forecasts consistently and identify shifted starts.
- Keep observed day details available without future slots.
- Check examples, lint, generated assets and test coverage in CI.
