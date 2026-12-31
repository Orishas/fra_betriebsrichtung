# Changes since v0.7.4

## 1.0.0 candidate

Preserve existing entity identifiers, direction history and warning settings.
Expose the last poll result and verification counts in diagnostics.
See [upgrade and validation](docs/Development.md) before deployment.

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
