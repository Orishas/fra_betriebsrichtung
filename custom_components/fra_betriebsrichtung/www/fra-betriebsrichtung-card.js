/**
 * FRA Betriebsrichtung card.
 *
 * Shipped with the fra_betriebsrichtung integration and registered
 * automatically as a Lovelace resource. No build step, no dependencies.
 */

const CARD_VERSION = "0.6.3";
const MINUTE_MS = 60000;
const DAY_MS = 86400000;

const DEFAULT_CONFIG = {
  layout: "days",
  days: 5,
  show_header: true,
  show_hero: true,
  show_legend: true,
  show_now: true,
  show_footer: true,
  include_current: true,
  noise_direction: "auto",
};

const LAYOUTS = ["days", "compact"];

const TRANSLATIONS = {
  en: {
    title: "FRA operating direction",
    noiseActive: "Aircraft noise",
    quiet: "Quiet",
    unknown: "Unknown",
    mixedFrom: "Change expected",
    since: "since",
    quietFrom: "Quiet expected",
    noiseFrom: "Aircraft noise expected",
    noChange: "No change forecast",
    noForecast: "no forecast",
    change: "change",
    now: "now",
    legendNoise: "noise",
    legendQuiet: "quiet",
    legendMixed: "change",
    legendGap: "no forecast",
    unavailable: "No forecast available. Check the forecast sensor.",
    missing: "Entity {entity} not found.",
    stale: "Data may be outdated",
    source: "Source",
    setup: "Add the FRA Betriebsrichtung integration to use this card.",
  },
  de: {
    title: "FRA Betriebsrichtung",
    noiseActive: "Fluglärm",
    quiet: "Ruhig",
    unknown: "Unbekannt",
    mixedFrom: "Wechsel erwartet",
    since: "seit",
    quietFrom: "Ruhe erwartet",
    noiseFrom: "Fluglärm erwartet",
    noChange: "Kein Wechsel in Sicht",
    noForecast: "keine Prognose",
    change: "Wechsel",
    now: "jetzt",
    legendNoise: "Lärm",
    legendQuiet: "ruhig",
    legendMixed: "Wechsel",
    legendGap: "keine Prognose",
    unavailable: "Keine Prognose verfügbar. Prüfe den Prognosesensor.",
    missing: "Entität {entity} nicht gefunden.",
    stale: "Daten möglicherweise veraltet",
    source: "Quelle",
    setup:
      "Integration FRA Betriebsrichtung einrichten, um diese Karte zu nutzen.",
  },
};

const STYLES = `
  :host {
    display: block;
    container-type: inline-size;
    --fra-noise: var(--fra-noise-color, #c24a34);
    --fra-quiet: var(--fra-quiet-color, #087c71);
    --fra-mixed: var(--fra-mixed-color, #97610b);
    --fra-track: var(--fra-track-color, var(--divider-color, #dbe0e6));
    --fra-ink: var(--primary-text-color, #18212a);
    --fra-paper: var(--card-background-color, white);
    --fra-muted: color-mix(in srgb, var(--fra-ink) 78%, var(--fra-paper));
    --fra-day: 6.5em;
    --fra-step: 4px;
  }
  ha-card {
    display: block;
    position: relative;
    padding: calc(4 * var(--fra-step));
    color: var(--fra-ink);
    font-size: 13px;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  button {
    appearance: none;
    border: 0;
    background: none;
    color: inherit;
    padding: 0;
    text-align: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
  .header, .state, .badge, .legend, .legend span, .row, .scale, .track {
    display: flex;
    align-items: center;
  }
  .header { gap: 8px; margin-bottom: 16px; }
  .header ha-icon { --mdc-icon-size: 20px; }
  .name { font-size: 16px; font-weight: 600; min-height: 28px; }
  button.name:hover, .hero:hover .state { text-decoration: underline; text-underline-offset: 4px; }
  .badge { margin-left: auto; gap: 6px; }
  .hero {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
    align-items: start;
    gap: 12px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--fra-track);
    margin-bottom: 14px;
  }
  .state, .value { font-size: 24px; font-weight: 600; letter-spacing: -.025em; line-height: 1.2; }
  .state { gap: 8px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .next { text-align: right; display: grid; }
  .sub { display: block; }
  .sub, .rel, .label, .legend, .footer, .empty, .tooltip .kind, .day, .scale {
    color: var(--fra-muted);
  }
  .sub, .rel { margin-top: 4px; }
  .scale, .day, .footer, .legend { font-size: 12px; }
  .scale { margin-bottom: 6px; }
  .scale span { min-width: 0; overflow: hidden; white-space: nowrap; }
  .day, .inset { flex: 0 0 var(--fra-day); }
  .today .day { font-weight: 700; color: var(--fra-ink); }
  .row + .row { margin-top: 6px; }
  .track {
    position: relative;
    flex: 1;
    min-width: 0;
    touch-action: pan-y pinch-zoom;
    height: 24px;
    border-radius: 6px;
    overflow: hidden;
  }
  .track.bar { height: 32px; }
  .seg {
    height: 100%;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    color: white;
    font-size: 12px;
    font-weight: 600;
    text-align: center;
  }
  .seg:focus-visible, .seg:hover { outline: 2px solid white; outline-offset: -3px; box-shadow: inset 0 0 0 1px var(--fra-ink); }
  .noise { background: repeating-linear-gradient(120deg, transparent 0 5px, #0002 5px 7px), var(--fra-noise); }
  .quiet { background: var(--fra-quiet); }
  .mixed { background: radial-gradient(#0005 1px, transparent 1.5px) 0 0 / 5px 5px, var(--fra-mixed); }
  .gap { border: 1px dashed var(--fra-muted); background: var(--fra-track); box-sizing: border-box; }
  .badge { background: none; }
  .past { filter: saturate(.35); }
  .now {
    position: absolute;
    inset-block: 0;
    width: 2px;
    background: var(--fra-ink);
    box-shadow: 0 0 0 2px var(--fra-paper);
    pointer-events: none;
  }
  .legend { flex-wrap: wrap; gap: 6px 12px; margin-top: 14px; }
  .legend span { gap: 5px; }
  .legend i { width: 14px; height: 12px; border-radius: 3px; }
  .footer { margin-top: 12px; }
  .stale { font-weight: 600; color: var(--fra-ink); }
  .tooltip {
    position: absolute;
    z-index: 5;
    background: var(--fra-paper);
    border: 1px solid var(--fra-track);
    border-radius: 8px;
    padding: 8px 12px;
    box-shadow: 0 4px 12px #0002;
    width: max-content;
    max-width: calc(100% - 44px);
    transform: translate(-50%, -100%);
    visibility: hidden;
  }
  .tooltip.visible { visibility: visible; }
  @container (max-width: 325px) {
    .hero { grid-template-columns: 1fr; }
    .next { text-align: left; }
    .day, .inset { --fra-day: 5.75em; }
    .header { flex-wrap: wrap; }
  }
`;

function localize(hass, key) {
  const language = (hass && hass.locale && hass.locale.language) || "en";
  const table = TRANSLATIONS[language.split("-")[0]] || TRANSLATIONS.en;
  return table[key] || TRANSLATIONS.en[key] || key;
}

function parseDate(value) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfDay(date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function formatTime(hass, date) {
  const language = (hass.locale && hass.locale.language) || undefined;
  const format = hass.locale && hass.locale.time_format;
  const options = { hour: "2-digit", minute: "2-digit" };
  if (format === "12") {
    options.hour12 = true;
  } else if (format === "24") {
    options.hour12 = false;
  }
  return date.toLocaleTimeString(language, options);
}

function formatDay(hass, date, withYear) {
  const language = (hass.locale && hass.locale.language) || undefined;
  const options = { weekday: "short", day: "numeric", month: "numeric" };
  if (withYear) {
    options.year = "numeric";
  }
  return date.toLocaleDateString(language, options);
}

function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) {
    return `${total} min`;
  }
  const hours = Math.floor(total / 60);
  if (hours < 48) {
    const rest = total % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${days} d ${restHours} h` : `${days} d`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function directionParts(direction) {
  return String(direction || "")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
}

function classifyDirection(direction, noiseDirection) {
  const parts = directionParts(direction);
  if (
    !parts.length ||
    parts.some((part) => !["BR 07", "BR 25"].includes(part))
  ) {
    return "gap";
  }
  if (parts.length > 1) {
    return "mixed";
  }
  return parts.includes(noiseDirection) ? "noise" : "quiet";
}

function findEntity(hass, preferred, predicate) {
  if (preferred && hass.states[preferred]) {
    return preferred;
  }
  return Object.keys(hass.states).find((entityId) => {
    try {
      return predicate(hass.states[entityId], entityId);
    } catch (err) {
      return false;
    }
  });
}

class FraBetriebsrichtungCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("fra-betriebsrichtung-card-editor");
  }

  static getStubConfig() {
    return { type: "custom:fra-betriebsrichtung-card" };
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { ...DEFAULT_CONFIG };
    this._hass = null;
    this._timer = null;
    this._fingerprint = null;
  }

  setConfig(config) {
    const merged = { ...DEFAULT_CONFIG, ...(config || {}) };
    if (!LAYOUTS.includes(merged.layout)) {
      throw new Error(`layout must be one of: ${LAYOUTS.join(", ")}`);
    }
    const days = Number(merged.days);
    if (!Number.isFinite(days) || days < 1 || days > 10) {
      throw new Error("days must be a number between 1 and 10");
    }
    merged.days = Math.round(days);
    this._config = merged;
    this._fingerprint = null;
    if (this._hass) {
      this._render();
    }
  }

  set hass(hass) {
    this._hass = hass;
    this._renderIfChanged();
  }

  connectedCallback() {
    this._startTimer();
    if (this._hass) {
      this._render();
    }
  }

  disconnectedCallback() {
    this._stopTimer();
  }

  getCardSize() {
    let size = 1;
    if (this._config.show_hero) {
      size += 1;
    }
    size +=
      this._config.layout === "days" ? Math.ceil(this._config.days / 2) : 1;
    return size;
  }

  _startTimer() {
    this._stopTimer();
    this._timer = window.setInterval(() => this._renderIfChanged(), MINUTE_MS);
  }

  _stopTimer() {
    if (this._timer) {
      window.clearInterval(this._timer);
      this._timer = null;
    }
  }

  _renderIfChanged() {
    if (!this._hass || !this.isConnected) {
      return;
    }
    const entities = this._entities();
    const parts = [
      Math.floor(Date.now() / MINUTE_MS),
      JSON.stringify(this._hass.locale),
    ];
    for (const entityId of Object.values(entities)) {
      const state = entityId && this._hass.states[entityId];
      parts.push(entityId || "-", state ? state.last_updated : "-");
    }
    const fingerprint = parts.join("|");
    if (fingerprint === this._fingerprint) {
      return;
    }
    this._fingerprint = fingerprint;
    this._render(entities);
  }

  _entities() {
    const hass = this._hass;
    const config = this._config;
    return {
      forecast: findEntity(
        hass,
        config.forecast_entity || "sensor.fra_betriebsrichtung_forecast",
        (state, entityId) =>
          entityId.startsWith("sensor.") &&
          Array.isArray(state.attributes.slots),
      ),
      current: findEntity(
        hass,
        config.direction_entity ||
          "sensor.fra_betriebsrichtung_current_direction",
        (state, entityId) =>
          entityId.startsWith("sensor.") &&
          state.attributes.current_since_start !== undefined,
      ),
      noise: findEntity(
        hass,
        config.noise_entity ||
          "binary_sensor.fra_betriebsrichtung_aircraft_noise",
        (state, entityId) =>
          entityId.startsWith("binary_sensor.") &&
          state.attributes.noise_direction !== undefined &&
          state.attributes.current_direction !== undefined,
      ),
    };
  }

  _noiseDirection(entities) {
    if (
      this._config.noise_direction &&
      this._config.noise_direction !== "auto"
    ) {
      return this._config.noise_direction;
    }
    const noiseState = entities.noise && this._hass.states[entities.noise];
    if (noiseState && noiseState.attributes.noise_direction) {
      return noiseState.attributes.noise_direction;
    }
    return "BR 07";
  }

  /** Build one continuous, gap-aware timeline of intervals. */
  _timeline(entities, noiseDirection, now) {
    const hass = this._hass;
    const forecast = entities.forecast && hass.states[entities.forecast];
    const current = entities.current && hass.states[entities.current];
    const intervals = [];

    const slots =
      forecast && !["unavailable", "unknown"].includes(forecast.state)
        ? forecast.attributes.slots
        : [];
    for (const slot of Array.isArray(slots) ? slots : []) {
      if (!slot) continue;
      const start = parseDate(slot.start);
      const end = parseDate(slot.end);
      if (!start || !end || end <= start) {
        continue;
      }
      intervals.push({
        start,
        end,
        direction: slot.direction,
        kind: classifyDirection(slot.direction, noiseDirection),
        from: slot.from,
        to: slot.to,
      });
    }
    intervals.sort((a, b) => a.start - b.start);

    if (
      this._config.include_current &&
      current &&
      classifyDirection(current.state, noiseDirection) !== "gap"
    ) {
      const currentStart =
        parseDate(current.attributes.current_since_start) || now;
      const firstStart = intervals.length ? intervals[0].start : now;
      const start = new Date(
        Math.min(currentStart.getTime(), firstStart.getTime()),
      );
      if (start < firstStart) {
        intervals.unshift({
          start,
          end: firstStart,
          direction: current.state,
          kind: classifyDirection(current.state, noiseDirection),
          current: true,
        });
      }
    }

    const filled = [];
    intervals.forEach((interval, index) => {
      const previous = intervals[index - 1];
      if (previous && interval.start - previous.end > MINUTE_MS) {
        filled.push({ start: previous.end, end: interval.start, kind: "gap" });
      }
      filled.push(interval);
    });
    return filled;
  }

  _nextChange(timeline, now) {
    const active = timeline.find(
      (interval) => interval.start <= now && interval.end > now,
    );
    const activeKind = active ? active.kind : null;
    for (const interval of timeline) {
      if (interval.end <= now || interval.kind === "gap") {
        continue;
      }
      if (activeKind && interval.kind === activeKind) {
        continue;
      }
      if (!activeKind && interval.start <= now) {
        continue;
      }
      return { interval, from: activeKind };
    }
    return null;
  }

  _slice(timeline, rangeStart, rangeEnd, now) {
    const span = rangeEnd - rangeStart;
    const segments = [];
    let cursor = rangeStart;
    for (const interval of timeline) {
      const start = Math.max(cursor, interval.start.getTime());
      const end = Math.min(interval.end.getTime(), rangeEnd);
      if (end <= start) {
        continue;
      }
      if (start > cursor) {
        segments.push({
          interval: { kind: "gap" },
          start: cursor,
          end: start,
          width: ((start - cursor) / span) * 100,
          past: start <= now,
        });
      }
      cursor = end;
      const cuts = [start];
      if (now > start && now < end) {
        cuts.push(now);
      }
      cuts.push(end);
      for (let index = 0; index < cuts.length - 1; index += 1) {
        segments.push({
          interval,
          start: cuts[index],
          end: cuts[index + 1],
          past: cuts[index + 1] <= now,
          width: ((cuts[index + 1] - cuts[index]) / span) * 100,
        });
      }
    }
    if (cursor < rangeEnd) {
      segments.push({
        interval: { kind: "gap" },
        start: cursor,
        end: rangeEnd,
        width: ((rangeEnd - cursor) / span) * 100,
        past: rangeEnd <= now,
      });
    }
    return segments;
  }

  _segmentHtml(segment, showLabel) {
    const interval = segment.interval;
    const classes = ["seg", interval.kind];
    if (segment.past) {
      classes.push("past");
    }
    const label =
      showLabel && segment.width >= 14 && interval.kind !== "gap"
        ? directionParts(interval.direction).join(" / ")
        : "";
    const description = this._segmentDescription({
      ...interval,
      start: segment.start,
      end: segment.end,
    });
    return `<button type="button" aria-label="${escapeHtml(description)}" class="${classes.join(" ")}" style="flex: 0 0 ${segment.width.toFixed(
      3,
    )}%;" data-start="${segment.start}" data-end="${segment.end}" data-kind="${
      interval.kind
    }" data-direction="${escapeHtml(interval.direction || "")}">${escapeHtml(label)}</button>`;
  }

  _nowMarker(rangeStart, rangeEnd, now) {
    if (!this._config.show_now || now < rangeStart || now > rangeEnd) {
      return "";
    }
    const position = ((now - rangeStart) / (rangeEnd - rangeStart)) * 100;
    return `<div class="now" style="left: ${position.toFixed(3)}%;"></div>`;
  }

  _daysHtml(timeline, now) {
    const hass = this._hass;
    const today = startOfDay(new Date(now));
    const lastEnd = timeline.length
      ? timeline[timeline.length - 1].end.getTime()
      : now;
    const maxDays = Math.ceil((lastEnd - today.getTime()) / DAY_MS);
    const dayCount = Math.max(1, Math.min(this._config.days, maxDays));

    const scale = [0, 6, 12, 18]
      .map(
        (hour) =>
          `<span style="flex: 1 1 0;">${String(hour).padStart(2, "0")}</span>`,
      )
      .join("");

    const rows = [];
    for (let index = 0; index < dayCount; index += 1) {
      const dayStart = today.getTime() + index * DAY_MS;
      const dayEnd = dayStart + DAY_MS;
      const segments = this._slice(timeline, dayStart, dayEnd, now);
      const isToday = index === 0;
      rows.push(`
        <div class="row${isToday ? " today" : ""}">
          <span class="day">${formatDay(hass, new Date(dayStart))}</span>
          <div class="track">
            ${segments.map((segment) => this._segmentHtml(segment, false)).join("")}
            ${isToday ? this._nowMarker(dayStart, dayEnd, now) : ""}
          </div>
        </div>
      `);
    }

    return `
      <div class="scale">
        <span class="inset"></span>
        ${scale}
      </div>
      <div class="rows">${rows.join("")}</div>
    `;
  }

  _compactHtml(timeline, now) {
    const hass = this._hass;
    const today = startOfDay(new Date(now));
    const rangeStart = today.getTime();
    const lastEnd = timeline.length
      ? timeline[timeline.length - 1].end.getTime()
      : rangeStart + DAY_MS;
    const rangeEnd = Math.min(lastEnd, rangeStart + this._config.days * DAY_MS);
    const segments = this._slice(timeline, rangeStart, rangeEnd, now);
    const dayCount = Math.max(1, Math.ceil((rangeEnd - rangeStart) / DAY_MS));
    const ticks = [];
    for (let index = 0; index < dayCount; index += 1) {
      const dayStart = rangeStart + index * DAY_MS;
      const width =
        (Math.min(dayStart + DAY_MS, rangeEnd) - dayStart) /
        (rangeEnd - rangeStart);
      if (width < 0.08) break;
      ticks.push(
        `<span style="flex: 0 0 ${(width * 100).toFixed(3)}%;">${dayCount > 5 ? new Date(dayStart).getDate() : formatDay(hass, new Date(dayStart))}</span>`,
      );
    }
    return `
      <div class="rows">
        <div class="track bar">
          ${segments.map((segment) => this._segmentHtml(segment, true)).join("")}
          ${this._nowMarker(rangeStart, rangeEnd, now)}
        </div>
      </div>
      <div class="scale" style="margin: 4px 0 0;">${ticks.join("")}</div>
    `;
  }

  _heroHtml(entities, timeline, noiseDirection, now) {
    const hass = this._hass;
    const current = entities.current && hass.states[entities.current];
    if (!current) {
      return "";
    }
    const kind = classifyDirection(current.state, noiseDirection);
    const label =
      kind === "gap"
        ? localize(hass, "unknown")
        : current.attributes.label || current.state;
    const minutes = current.attributes.current_duration_minutes;
    const status = localize(
      hass,
      kind === "noise" ? "noiseActive" : kind === "mixed" ? "change" : "quiet",
    );
    const duration = Number.isFinite(minutes)
      ? ` ${localize(hass, "since")} ${formatDuration(minutes)}`
      : "";
    const sub = kind === "gap" ? "" : status + duration;

    const change = this._nextChange(timeline, now);
    let next = `<span class="label">${localize(hass, timeline.some((item) => item.end > now && item.kind !== "gap") ? "noChange" : "noForecast")}</span>`;
    if (change) {
      const target = change.interval;
      const heading =
        target.kind === "mixed"
          ? localize(hass, "mixedFrom")
          : target.kind === "noise"
            ? localize(hass, "noiseFrom")
            : localize(hass, "quietFrom");
      const relative = formatDuration(
        (target.start.getTime() - now) / MINUTE_MS,
      );
      next = `
        <span class="value">${formatTime(hass, target.start)}</span>
        <span class="label">${heading}</span>
        <span class="rel">${formatDay(hass, target.start)} · in ${relative}</span>
      `;
    }

    return `
      <button type="button" class="hero">
        <span>
          <span class="state"><span class="dot ${kind}"></span>${escapeHtml(label)}</span>
          ${sub ? `<span class="sub">${sub}</span>` : ""}
        </span>
        <span class="next">${next}</span>
      </button>
    `;
  }

  _headerHtml(entities, noiseDirection) {
    const hass = this._hass;
    const current = entities.current && hass.states[entities.current];
    const kind = current
      ? classifyDirection(current.state, noiseDirection)
      : "quiet";
    const badge =
      this._config.show_hero || !current || kind === "gap"
        ? ""
        : `<span class="badge ${kind}"><ha-icon icon="${
            kind === "noise" ? "mdi:volume-high" : "mdi:volume-off"
          }"></ha-icon>${
            kind === "noise"
              ? localize(hass, "noiseActive")
              : localize(hass, "quiet")
          }</span>`;
    const title = escapeHtml(this._config.title || localize(hass, "title"));
    return `
      <div class="header">
        <ha-icon icon="${escapeHtml(this._config.icon || "mdi:airplane-takeoff")}"></ha-icon>
        ${entities.forecast ? `<button type="button" class="name">${title}</button>` : `<span class="name">${title}</span>`}
        ${badge}
      </div>
    `;
  }

  _legendHtml() {
    const hass = this._hass;
    return `
      <div class="legend">
        <span><i class="noise"></i>${localize(hass, "legendNoise")}</span>
        <span><i class="quiet"></i>${localize(hass, "legendQuiet")}</span>
        <span><i class="mixed"></i>${localize(hass, "legendMixed")}</span>
        <span><i class="gap"></i>${localize(hass, "legendGap")}</span>
      </div>
    `;
  }

  _footerHtml(entities) {
    const hass = this._hass;
    const forecast = entities.forecast && hass.states[entities.forecast];
    if (!forecast) {
      return "";
    }
    const source = forecast.attributes.source;
    const lastUpdate = forecast.attributes.last_update;
    const updated = parseDate(forecast.last_updated);
    const stale = updated && Date.now() - updated.getTime() > 6 * 3600000;
    const parts = [];
    if (source) {
      parts.push(`${localize(hass, "source")}: ${source}`);
    }
    if (lastUpdate) {
      parts.push(lastUpdate);
    }
    if (!parts.length) {
      return "";
    }
    return `<div class="footer${stale ? " stale" : ""}">${
      stale ? `${localize(hass, "stale")} · ` : ""
    }${parts.map(escapeHtml).join(" · ")}</div>`;
  }

  _render(entities) {
    const hass = this._hass;
    if (!hass) {
      return;
    }
    const resolved = entities || this._entities();
    const now = Date.now();

    if (!resolved.forecast && !resolved.current) {
      this.shadowRoot.innerHTML = `
        <style>${STYLES}</style>
        <ha-card><div class="empty">${localize(hass, "setup")}</div></ha-card>
      `;
      return;
    }

    const noiseDirection = this._noiseDirection(resolved);
    const timeline = this._timeline(resolved, noiseDirection, new Date(now));
    const hasForecast = timeline.some(
      (item) => !item.current && item.end > now && item.kind !== "gap",
    );
    const body = hasForecast
      ? this._config.layout === "days"
        ? this._daysHtml(timeline, now)
        : this._compactHtml(timeline, now)
      : `<div class="empty">${localize(hass, "unavailable")}</div>`;

    const focused = this.shadowRoot.activeElement;
    const focusIndex = focused
      ? [...this.shadowRoot.querySelectorAll("button")].indexOf(focused)
      : -1;
    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        ${this._config.show_header ? this._headerHtml(resolved, noiseDirection) : ""}
        ${
          this._config.show_hero
            ? this._heroHtml(resolved, timeline, noiseDirection, now)
            : ""
        }
        ${body}
        ${this._config.show_legend && hasForecast ? this._legendHtml() : ""}
        ${this._config.show_footer ? this._footerHtml(resolved) : ""}
        <div class="tooltip"></div>
      </ha-card>
    `;
    this._attachHandlers(resolved);
    if (focusIndex >= 0)
      this.shadowRoot
        .querySelectorAll("button")
        [focusIndex]?.focus({ preventScroll: true });
  }

  _attachHandlers(entities) {
    const root = this.shadowRoot;
    const tooltip = root.querySelector(".tooltip");

    const hero = root.querySelector(".hero");
    if (hero) {
      hero.addEventListener("click", () => this._moreInfo(entities.current));
    }
    const header = root.querySelector(".header .name");
    if (header && entities.forecast) {
      header.style.cursor = "pointer";
      header.addEventListener("click", () => this._moreInfo(entities.forecast));
    }

    const showTooltip = (event) => {
      const segment = event.target.closest(".seg");
      if (!segment || !tooltip) {
        return;
      }
      tooltip.textContent = this._segmentDescription(segment.dataset);
      const cardRect = root.querySelector("ha-card").getBoundingClientRect();
      const rect = segment.getBoundingClientRect();
      const inset = tooltip.offsetWidth / 2 + 6;
      const left = Math.min(
        Math.max(rect.left + rect.width / 2 - cardRect.left, inset),
        cardRect.width - inset,
      );
      tooltip.style.left = `${left}px`;
      const y = rect.top - cardRect.top;
      const below = y < tooltip.offsetHeight + 4;
      tooltip.style.transform = below
        ? "translateX(-50%)"
        : "translate(-50%, -100%)";
      tooltip.style.top = `${below ? y + rect.height : y}px`;
      tooltip.classList.add("visible");
    };
    const hideTooltip = () => {
      if (tooltip) {
        tooltip.classList.remove("visible");
      }
    };

    const card = root.querySelector("ha-card");
    card?.addEventListener("keydown", (event) => {
      if (event.key === "Escape") hideTooltip();
    });
    tooltip?.addEventListener("pointerleave", (event) => {
      if (!event.relatedTarget?.closest?.(".seg")) hideTooltip();
    });
    root.querySelectorAll(".track").forEach((track) => {
      track.addEventListener("focusin", showTooltip);
      track.addEventListener("focusout", hideTooltip);
      track.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const buttons = [...track.querySelectorAll(".seg")];
        const delta = event.key === "ArrowLeft" ? -1 : 1;
        buttons[buttons.indexOf(event.target) + delta]?.focus();
      });
      track.addEventListener("pointerover", showTooltip);
      track.addEventListener("pointerleave", (event) => {
        if (event.pointerType === "mouse" && event.relatedTarget !== tooltip)
          hideTooltip();
      });
      track.addEventListener("click", showTooltip);
      track.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "touch") return;
        const target = root.elementFromPoint(event.clientX, event.clientY);
        if (track.contains(target)) showTooltip({ target });
      });
    });
  }

  _segmentDescription({ start, end, kind, direction }) {
    const hass = this._hass;
    const from = new Date(Number(start));
    const to = new Date(Number(end));
    const kindLabel =
      kind === "gap"
        ? localize(hass, "legendGap")
        : kind === "mixed"
          ? localize(hass, "legendMixed")
          : kind === "noise"
            ? localize(hass, "legendNoise")
            : localize(hass, "legendQuiet");
    const heading = direction ? `${direction} · ` : "";
    return `${heading}${kindLabel} · ${formatDay(hass, from)}, ${formatTime(hass, from)}–${formatTime(hass, to)}`;
  }

  _moreInfo(entityId) {
    if (!entityId) {
      return;
    }
    const event = new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true,
    });
    this.dispatchEvent(event);
  }
}

class FraBetriebsrichtungCardEditor extends HTMLElement {
  constructor() {
    super();
    this._config = { ...DEFAULT_CONFIG };
    this._form = null;
  }

  setConfig(config) {
    this._config = { ...DEFAULT_CONFIG, ...(config || {}) };
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  _schema() {
    return [
      { name: "title", selector: { text: {} } },
      {
        name: "layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "days", label: "Days (one row per day)" },
              { value: "compact", label: "Compact (single bar)" },
            ],
          },
        },
      },
      {
        name: "days",
        selector: { number: { min: 1, max: 10, step: 1, mode: "slider" } },
      },
      {
        name: "noise_direction",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: "Auto (from integration)" },
              { value: "BR 07", label: "BR 07" },
              { value: "BR 25", label: "BR 25" },
            ],
          },
        },
      },
      {
        name: "",
        type: "grid",
        schema: [
          { name: "show_header", selector: { boolean: {} } },
          { name: "show_hero", selector: { boolean: {} } },
          { name: "show_legend", selector: { boolean: {} } },
          { name: "show_now", selector: { boolean: {} } },
          { name: "show_footer", selector: { boolean: {} } },
          { name: "include_current", selector: { boolean: {} } },
        ],
      },
    ];
  }

  _update() {
    if (!this._hass) {
      return;
    }
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (schema) =>
        schema.name
          .replace(/_/g, " ")
          .replace(/^./, (char) => char.toUpperCase());
      this._form.addEventListener("value-changed", (event) => {
        event.stopPropagation();
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            detail: {
              config: { ...event.detail.value, type: this._config.type },
            },
            bubbles: true,
            composed: true,
          }),
        );
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = this._config;
  }
}

if (!customElements.get("fra-betriebsrichtung-card")) {
  customElements.define("fra-betriebsrichtung-card", FraBetriebsrichtungCard);
  customElements.define(
    "fra-betriebsrichtung-card-editor",
    FraBetriebsrichtungCardEditor,
  );
}

window.customCards = window.customCards || [];
if (
  !window.customCards.some((card) => card.type === "fra-betriebsrichtung-card")
) {
  window.customCards.push({
    type: "fra-betriebsrichtung-card",
    name: "FRA Betriebsrichtung",
    description:
      "Operating direction and aircraft noise forecast for Frankfurt Airport.",
    documentationURL: "https://github.com/Orishas/fra_betriebsrichtung",
  });
}

console.info(
  `%c FRA-BETRIEBSRICHTUNG-CARD %c ${CARD_VERSION} `,
  "color: white; background: #3f51b5; font-weight: 700;",
  "color: #3f51b5; background: white; font-weight: 700;",
);
