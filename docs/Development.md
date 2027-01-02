# Upgrading and validating FRA Betriebsrichtung

## Upgrade from v0.7.4, v1.0.0, v1.0.1, v1.0.2, v1.0.3, v1.0.4, v1.0.5, v1.0.6 or v1.0.7

1. Back up the Home Assistant configuration and local storage. Record the current
   entity IDs, direction option, warning window and any custom card settings.
2. Update the whole integration including `www`. Keep the existing entry.
   Removing it deletes its observations, warnings and forecast samples. Restart Home
   Assistant and refresh the browser cache.
3. Compare the original entity IDs and options. The version-1 list of observed
   periods remains readable. No additional warning thresholds are enabled by
   default. An upgrade retains valid prediction samples in the existing entry.
   A new entry or an upgrade without stored samples starts empty. Removing
   and recreating the entry also removes its prediction history.
4. Check automations that react to every noise warning before enabling extra
   thresholds. Use the event examples in the [guide](../README.md).
5. If the upgrade fails, restore the previous component and matching backup.
   Avoid manually editing Home Assistant storage.

Regression coverage includes 512 existing warning sequences and 8,192
additional sequences crossing forecast starts. Core renders all four
notification templates across both clock changes. The browser suite tests
320, 390, 768 and 1440 px, including resizing with keyboard focus.

In addition, `tests/test_patch107.py` compares 128 sequences against a
separate transition table for waiting, cancellation and return. It checks
event order, every payload field, silent ticks and reloads for both kinds.
The v1 store now records `primary_minutes`. Older records use the quiet
tracker's single window to recover that setting.

Version 1.0.8 reads all open records from the existing v1 alerts list,
including a single pending alert from earlier versions. A Core test saves
two open alerts to disk and reloads them. The overlap reference checks
60 combinations of direction, lead times, follow-up starts and restarts.

## Data flow

The coordinator polls the primary page, supplements missing forecast data
when possible and publishes a snapshot. A local timer checks warning windows
between polls. A forecast alone cannot confirm a direction. The event tracker
keeps its observation baseline in memory. A third per-entry store saves
warning IDs, thresholds and revisions across reloads. A protected start in
the history list retains a corroborated boundary while the source repeats
a disputed timestamp. It is excluded from observed periods.

Direction history and hourly prediction samples use separate per-entry Home
Assistant stores. Calculations compare instants in UTC. Daily metrics use
Europe/Berlin and the chart uses the browser calendar. Seven days of past
samples are retained on update. Recorder history has its own retention policy.
Diagnostics expose aggregate counts. Avoid sharing raw config or storage files.

## Reproducing checks

Use the Python and Node versions in the [workflow](../.github/workflows/tests.yml).
Run the unit and Core suites in separate processes because the unit tests use
module stubs. The Core tests use temporary storage and offline source fixtures.

```sh
ruff check
python -m scripts.validate_docs
coverage run --source=custom_components/fra_betriebsrichtung -m pytest tests
coverage run --append --source=custom_components/fra_betriebsrichtung -m pytest core_tests
coverage report -m --precision=2 --fail-under=95
node scripts/build_card.mjs --check
node --test tests/card.test.mjs
node tests/browser.mjs
```

The browser suite requires Playwright, Chromium and axe-core. Rebuild edited
frontend modules with `node scripts/build_card.mjs`. Run
`python -m scripts.check_sources` separately to test the public pages.

## Ongoing field validation

The 365-day simulation exercises the old history format, options, intermittent
data, a 50-hour gap, weekly store reloads, duplicate warning checks and both clock changes.
The test evaluates 17,520 half-hour steps including the outage and checks
stale forecasts twice at the same boundary. It batches disk writes between
weekly checkpoints and reloads the history and prediction samples from
Home Assistant storage. Production storage writes are unchanged.
The simulation cannot establish live forecast accuracy or prove notification delivery.

The state tests exercise 256 four-step sequences per warning kind after
announcing both starts. They check repeated ticks, gaps, cancellation and
return. Core tests render the noise and quiet templates in both languages
against emitted events across two store reloads. The optional
`previous_starts` list defaults to empty when loading a v1.0.4 record.

- Observe a test installation for four weeks. Log Core version, date, confirmed
  switches in both directions, warning thresholds and actual notification times.
  Compare each switch to the next successful poll. Check for duplicate alerts.
- On a test instance, exercise fallback, a full outage and recovery. Confirm one
  outage and one recovery event, no inferred cancellation during gaps and no
  replay after a reload. Check the original automations after upgrading.
- Record weekly matches and verified counts at non-overlapping boundaries.
  Report sample size and missing coverage alongside any percentage. The rolling
  store cannot reconstruct older weeks.
- Check mobile and desktop layouts in a real dashboard, including keyboard
  navigation and the editor. Record failures and retest each fix.
