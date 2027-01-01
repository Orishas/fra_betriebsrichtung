# Changes since v0.7.4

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
