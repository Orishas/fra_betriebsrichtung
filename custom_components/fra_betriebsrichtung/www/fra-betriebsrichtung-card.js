/**
 * FRA Betriebsrichtung card.
 *
 * Shipped with the fra_betriebsrichtung integration and registered
 * automatically as a Lovelace resource. No build step, no dependencies.
 */

const CARD_VERSION = "0.8.0";
const MINUTE_MS = 60000;
const DAY_MS = 86400000;

const DEFAULT_CONFIG = {
  layout: "days",
  days: 5,
  show_runway: true,
  show_progress: true,
  show_phases: true,
  show_totals: true,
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
  .track.bar .seg { display:grid;place-items:center; }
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
  .seg:focus-visible, .seg.selected, .seg:hover { outline: 2px solid white; outline-offset: -3px; box-shadow: inset 0 0 0 1px var(--fra-ink); }
  .noise { background: repeating-linear-gradient(120deg, transparent 0 5px, #0002 5px 7px), var(--fra-noise); }
  .quiet { background: var(--fra-quiet); }
  .east, .west { color:var(--fra-paper); background:var(--fra-ink); }
  .seg:is(.east,.west):is(:focus-visible,.selected,:hover) { outline-color:var(--fra-paper); }
  .west { background:repeating-linear-gradient(90deg, var(--fra-ink) 0 6px,color-mix(in srgb, var(--fra-ink) 55%, var(--fra-paper)) 6px 8px); }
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
  .sky {
    --fra-sky: color-mix(in srgb, var(--fra-sky-color,#55b7dc) 24%, var(--fra-paper));
    margin: -16px -16px 6px;
    padding: 16px;
    background: linear-gradient(155deg,var(--fra-sky),var(--fra-paper) 83%);
    border-radius: inherit; border-bottom-left-radius:0; border-bottom-right-radius:0;
    position: relative;
    isolation: isolate;
    overflow: hidden;
  }
  .sky .header { margin: 0 0 8px; position: relative; z-index: 1; }
  .sky .name { font-weight: 550; font-size: 15px; }
  .sky .hero { display:block;position:relative;text-align:left;border:0;margin:0;padding:4px 0 0; }
  .sky .state { font-size:clamp(34px,10cqi,48px);font-weight:550;letter-spacing:-.035em;line-height:1.04; }
  .sky .mode { display:block;font-size:17px;font-weight:500;margin-top:3px; }
  .sky .sub { margin-top:7px; color:inherit; }
  .airfield { position:absolute; width:49%; max-width:225px; height:148px; right:-8px; bottom:-14px; color:var(--fra-ink); z-index:-1; }
  .outlook { margin-top:20px; }
  .prediction,.phases>div { display:flex;align-items:baseline;justify-content:space-between;gap:8px; }
  .prediction { font-size:15px;font-weight:550; }
  .prediction b { font-size:20px;line-height:1.15;letter-spacing:-.015em; }
  .prediction b,.phases b { text-align:right; }
  .remaining { color:var(--fra-muted); margin-top:2px; }
  .progress { height:5px;border-radius:4px;background:var(--fra-track);margin-top:11px; }
  .progress i { display:block;height:100%;border-radius:inherit;position:relative; }
  .progress i:after { content:""; position:absolute;right:-4px;top:-3px;border-radius:50%;background:var(--fra-ink);width:9px;height:9px;border:1px solid var(--fra-paper); }
  .phases { border-top:1px solid var(--fra-track);padding:11px 0 0;margin:16px 0 0;color:var(--fra-muted); }
  .phases>div+div { margin-top:5px; }
  .mismatch { margin-bottom:8px;font-weight:600; }
  .phases b { color:var(--fra-ink);font-weight:550; }
  .days { --amount:6.25em; }
  .days.slim { --amount:24px; }
  .row .day,.amount,.ticks button { font-size:12px;min-height:36px;font-weight:500; }
  .day,.inset { flex:0 0 var(--fra-day); }
  .day { text-align:left; }
  .amount { flex:0 0 var(--amount);display:flex;align-items:center;justify-content:flex-end;gap:2px; }
  .amount[aria-expanded=true] svg { transform:rotate(180deg); }
  .row.weekend { background:color-mix(in srgb,var(--fra-ink) 5%,transparent);border-radius:6px; }
  .scale { margin:0; }
  .scale .amount { min-height:20px;padding-right:14px;box-sizing:border-box; }
  .hours { flex:1;display:grid;grid-template-columns:repeat(4,1fr); }
  .guides { position:absolute;inset:0;pointer-events:none; }
  .guides i { position:absolute;height:100%;border-left:1px solid var(--fra-paper);opacity:.55; }
  .track .now { height:100%;top:0; }
  .reference { position:absolute;inset-block:0;border-left:2px dashed var(--fra-paper);opacity:.85;pointer-events:none; }
  .track.bar:focus-visible { outline:2px solid var(--fra-ink);outline-offset:2px; }
  .day:hover,.amount:hover,.ticks button:hover { text-decoration:underline; }
  .amount:focus-visible,.day:focus-visible { outline-offset:-2px; }
  .compact-scroll { overflow-x:auto;padding:3px; margin:-3px; }
  .compact-scroll .track { touch-action:auto; }
  .ticks { display:flex; }
  .ticks button { min-width:0;text-align:center; }
  .periods { padding:12px 0;border-block:1px solid var(--fra-track);font-size:12px; }
  .periods ul { list-style:none;margin:8px 0;padding:0; }
  .periods li { display:grid;grid-template-columns: 1.15fr 1.3fr .8fr;align-items:center;gap:6px;padding:6px 0; }
  .periods li span:last-child { text-align:right; }
  .periods i { display:inline-block;width:12px;height:10px;border-radius:2px;margin-right:6px; }
  .periods strong { font-size:13px; }
  .footer { padding-top:10px;border-top:1px solid var(--fra-track); }
  .footer b { color:var(--fra-ink); }
  .sky button:focus-visible,.ticks button:focus-visible { outline-offset:-2px; }
  @container(max-width:380px) {
    .row .day,.scale .inset { --fra-day:4.7em; }
    .days { --amount:5.6em; }
    .sky .sub { max-width:51%; }
    .phases { font-size:12px; }
  }
  @container(max-width:290px) {
    .prediction,.phases>div { flex-wrap:wrap; }
    .amount { flex-basis:4.6em; }
    .periods li { grid-template-columns:1fr 1fr; }
    .periods li span:last-child { grid-column:2; text-align:left; }
  }
  @media(prefers-reduced-motion:no-preference) {
    .fly { animation:approach 650ms ease-out; }
    .updated .track { animation:refresh 400ms ease-out; }
    @keyframes approach { from { transform:translateX(-35px);opacity:0; } }
    @keyframes refresh { from { filter:saturate(.3); } }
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
    return `${total}\u00a0min`;
  }
  const hours = Math.floor(total / 60);
  if (hours < 48) {
    const rest = total % 60;
    return rest ? `${hours} h ${rest}\u00a0min` : `${hours} h`;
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
  if (!noiseDirection) return parts[0] === "BR 07" ? "east" : "west";
  return parts.includes(noiseDirection) ? "noise" : "quiet";
}

function findEntity(hass, configured, standard, predicate) {
  if (configured) return hass.states[configured] ? configured : undefined;
  if (hass.states[standard]) return standard;
  // Do not select unrelated entities just because they also expose slots.
  const matches = Object.keys(hass.states).filter(
    (id) =>
      (hass.entities?.[id]?.platform === "fra_betriebsrichtung" ||
        id.includes("fra_betriebsrichtung_")) &&
      predicate(hass.states[id], id),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

// Calendar boundaries follow the browser's local clock, including 23/25-hour days.
function midnight(today, offset) {
  return new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + offset,
  ).getTime();
}

function periodLabel(hass, kind) {
  if (kind === "east") return "BR 07";
  if (kind === "west") return "BR 25";
  return localize(
    hass,
    {
      noise: "noiseActive",
      quiet: "quiet",
      mixed: "legendMixed",
      gap: "noForecast",
    }[kind],
  );
}

function localeText(hass, de, en) {
  return hass.locale?.language?.startsWith("de") ? de : en;
}

// Plan view, deliberately schematic. Only the parallel runways indicate 07/25.
function airfield(west, changed) {
  const bearing = west ? 180 : 0;
  return `<svg class="airfield" aria-hidden="true" viewBox="0 0 196 150" fill="none">
    <g transform="rotate(-20 100 76)">
      <g stroke="currentColor" opacity=".21">
        <circle cx="102" cy="74" r="63" stroke-dasharray="1 4"/>
        <circle cx="102" cy="74" r="48"/>
        <path d="M102 7v9m0 117v9M4 74h191M60 38v35l20 20h82m-43-25V54l22-22M80 68V42H31M86 89v17H56V67"/>
      </g>
      <g stroke="currentColor" stroke-width="5" opacity=".48">
        <path d="M25 35H99M49 63h130M42 88h130M45 49l-30 83"/>
      </g>
      <path d="M25 35H99M49 63h130M42 88h130M45 49l-30 83" stroke="var(--fra-sky)" stroke-dasharray="4 3"/>
      <g font-size="10" font-weight="600" fill="currentColor"><text x="23" y="79">07</text><text x="173" y="79">25</text></g>
      <g transform="rotate(${bearing} 104 75)">
        <path stroke="currentColor" stroke-width="2" d="M139 70l6 5-6 5m9-10 6 5-6 5"/>
        <g transform="translate(104 75)">
          <path class="${changed ? "fly" : ""}" fill="currentColor" stroke="var(--fra-sky)" stroke-width="1.4" stroke-linejoin="round" d="M30 0Q28-4 19-4H8L-5-29H-10L-5-4L-19-3L-25-12H-29L-26 0L-29 12H-25L-19 3L-5 4L-10 29H-5L8 4H19Q28 4 30 0Z"/>
        </g>
      </g>
    </g></svg>`;
}

function phaseText(hass, interval, now) {
  const date = interval.start;
  const day =
    +startOfDay(date) === +startOfDay(new Date(now))
      ? ""
      : formatDay(hass, date) + " · ";
  return day + formatTime(hass, date);
}

function phaseAfter(timeline, kind, now) {
  const i = timeline.findIndex(
    (item) => item.start > now && item.kind === kind,
  );
  if (i < 0) return null;
  let end = timeline[i].end;
  let j = i + 1;
  while (timeline[j]?.kind === kind && +timeline[j].start === +end)
    end = timeline[j++].end;
  return {
    ...timeline[i],
    end,
    open: !timeline[j] || timeline[j].kind === "gap",
  };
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
    const c = this._config;
    return Math.ceil(
      ((c.show_header ? 48 : 0) +
        (c.show_hero ? 210 : 0) +
        (c.show_phases ? 64 : 0) +
        (c.layout === "days" ? c.days * 36 : 68) +
        100) /
        50,
    );
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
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
        config.forecast_entity,
        "sensor.fra_betriebsrichtung_forecast",
        (state, entityId) =>
          entityId.startsWith("sensor.") &&
          Array.isArray(state.attributes.slots),
      ),
      current: findEntity(
        hass,
        config.direction_entity,
        "sensor.fra_betriebsrichtung_current_direction",
        (state, entityId) =>
          entityId.startsWith("sensor.") &&
          (entityId.endsWith("_current_direction") ||
            state.attributes.current_since_start !== undefined ||
            (["BR 07", "BR 25"].includes(state.state) &&
              state.attributes.slots === undefined &&
              state.attributes.device_class !== "timestamp")),
      ),
      noise: findEntity(
        hass,
        config.noise_entity,
        "binary_sensor.fra_betriebsrichtung_aircraft_noise",
        (state, entityId) =>
          entityId.startsWith("binary_sensor.") &&
          state.attributes.noise_direction !== undefined &&
          state.attributes.current_direction !== undefined,
      ),
    };
  }

  _noiseDirection(entities) {
    const configured = this._config.noise_direction;
    const sensor = this._hass.states[entities.noise];
    const automatic =
      sensor && !["unknown", "unavailable"].includes(sensor.state)
        ? sensor.attributes.noise_direction
        : null;
    const direction = configured === "auto" ? automatic : configured;
    return ["BR 07", "BR 25"].includes(direction) ? direction : null;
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
      // The sensor updates its duration on each poll. Never grow the
      // confirmed portion merely because the browser clock advanced.
      const stamp = parseDate(current.last_updated);
      const observedUntil = stamp && stamp < now ? stamp : now;
      if (currentStart < observedUntil) {
        intervals.unshift({
          start: currentStart,
          end: observedUntil,
          direction: current.state,
          kind: classifyDirection(current.state, noiseDirection),
          current: true,
        });
      }
    }

    const history =
      current?.attributes.observed_periods ??
      forecast?.attributes.observed_periods;
    if (this._config.include_current && Array.isArray(history)) {
      for (const period of history) {
        const start = parseDate(period?.start);
        const end = parseDate(period?.end);
        if (
          !start ||
          !end ||
          start >= end ||
          end > now ||
          !["BR 07", "BR 25"].includes(period.direction)
        )
          continue;
        intervals.push({
          start,
          end,
          direction: period.direction,
          kind: classifyDirection(period.direction, noiseDirection),
          current: true,
        });
      }
    }

    // A conflicting overlap is unknown, even when both sources look valid.
    const boundaries = [
      ...new Set(intervals.flatMap((t) => [+t.start, +t.end])),
    ].sort((a, b) => a - b);
    const normalized = [];
    this._confirmedNoise = [];
    for (let i = 1; i < boundaries.length; i++) {
      const left = boundaries[i - 1],
        right = boundaries[i];
      const covering = intervals.filter(
        (t) => t.start <= left && t.end >= right,
      );
      const kinds = new Set(covering.map((t) => t.kind));
      // Observations override forecasts only over their confirmed history.
      const source =
        covering.find((t) => t.current) ??
        (kinds.size === 1 ? covering[0] : { kind: "gap" });
      if (source.current && source.kind === "noise")
        this._confirmedNoise.push([left, right]);
      const previous = normalized.at(-1);
      if (
        previous &&
        previous.kind === source.kind &&
        previous.direction === source.direction
      ) {
        // Avoid a second tiny control where observation and forecast agree.
        // An interval extending into the future always includes forecast data.
        previous.current = previous.current && source.current;
        previous.end = new Date(right);
      } else
        normalized.push({
          ...source,
          start: new Date(left),
          end: new Date(right),
        });
    }
    return normalized;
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
    // Compact segments can be just a few pixels wide. Use one focusable
    // timeline there, with full-size disclosure controls for each date.
    const element = showLabel ? "span" : "button";
    const attrs = showLabel
      ? 'aria-hidden="true"'
      : `type="button" aria-label="${escapeHtml(description)}"`;
    return `<${element} ${attrs} class="${classes.join(" ")}" style="flex: 0 0 ${segment.width.toFixed(3)}%;" data-start="${segment.start}" data-end="${segment.end}" data-kind="${interval.kind}" data-direction="${escapeHtml(interval.direction || "")}">${escapeHtml(label)}</${element}>`;
  }

  _nowMarker(rangeStart, rangeEnd, now) {
    if (!this._config.show_now || now < rangeStart || now > rangeEnd) {
      return "";
    }
    const position = ((now - rangeStart) / (rangeEnd - rangeStart)) * 100;
    return `<div class="now" style="left: ${position.toFixed(3)}%;"></div>`;
  }

  _dayDetails(segments, dayStart, dayEnd) {
    const hass = this._hass;
    const blocks = [];
    for (const segment of segments) {
      const previous = blocks.at(-1);
      if (
        previous &&
        previous.interval.kind === segment.interval.kind &&
        previous.interval.direction === segment.interval.direction &&
        previous.end === segment.start
      ) {
        previous.end = segment.end;
      } else blocks.push({ ...segment });
    }
    const duration = (kind) =>
      blocks.reduce(
        (sum, b) => sum + (b.interval.kind === kind ? b.end - b.start : 0),
        0,
      ) / MINUTE_MS;
    const noise = duration("noise");
    const confirmed = (this._confirmedNoise ?? []).reduce(
      (minutes, [left, right]) =>
        minutes +
        Math.max(0, Math.min(dayEnd, right) - Math.max(dayStart, left)) /
          MINUTE_MS,
      0,
    );
    const unknown = duration("mixed") + duration("gap");
    const total =
      unknown && !noise
        ? localeText(hass, "offen", "unknown")
        : (unknown ? "≥ " : "") + formatDuration(noise);
    const date = new Date(dayStart).toLocaleDateString(hass.locale?.language, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    const clock = (time) =>
      time === dayEnd && hass.locale?.time_format !== "12"
        ? "24:00"
        : formatTime(hass, new Date(time));
    const list = blocks
      .map(
        ({ start, end, interval }) => `<li>
      <span>${clock(start)}–${clock(end)}</span>
      <span><i class="${interval.kind}"></i>${periodLabel(hass, interval.kind)}</span>
      <span>${formatDuration((end - start) / MINUTE_MS)}</span></li>`,
      )
      .join("");
    const summary = this._neutral
      ? ""
      : `${localize(hass, "noiseActive")} · ${total}`;
    const detail = `<section class="periods" id="day-${dayStart}" aria-label="${date}" ${this._openDay === dayStart ? "" : "hidden"}>
      <strong>${date}</strong><ul>${list}</ul>
      ${summary ? `<strong>${summary}</strong>` : ""}
      ${summary && confirmed > 0 ? `<div>${localeText(hass, "Bestätigt", "Confirmed")} · ${formatDuration(confirmed)}</div><div>${localeText(hass, "Aus Prognose", "From forecast")} · ${formatDuration(noise - confirmed)}</div>` : ""}
      ${unknown ? `<div>${localeText(hass, "Offen durch Wechsel oder Datenlücken", "Uncertain due to changes or gaps")} · ${formatDuration(unknown)}</div>` : ""}
      ${dayEnd - dayStart !== DAY_MS ? `<div>${localeText(hass, "Zeitumstellung", "Clock change")} · ${(dayEnd - dayStart) / 3600000} h</div>` : ""}
      </section>`;
    return { total, detail, date, summary };
  }

  _daysHtml(timeline, now) {
    const hass = this._hass;
    const today = startOfDay(new Date(now));
    const lastEnd = timeline.at(-1)?.end ?? now;
    const rows = [];
    const totals = this._config.show_totals && !this._neutral;
    const todayClock = new Date(now);
    for (let i = 0; i < this._config.days; i++) {
      const start = midnight(today, i),
        end = midnight(today, i + 1);
      if (i && start >= lastEnd) break;
      const date = new Date(start);
      const label =
        i === 0
          ? localeText(hass, "Heute", "Today")
          : i === 1
            ? localeText(hass, "Morgen", "Tomorrow")
            : date.toLocaleDateString(hass.locale?.language, {
                weekday: "short",
                day: "numeric",
              });
      const weekend = [0, 6].includes(date.getDay());
      const segments = this._slice(timeline, start, end, now);
      const {
        total,
        detail,
        summary,
        date: full,
      } = this._dayDetails(segments, start, end);
      const expanded = this._openDay === start;
      const toggle = `data-day="${start}" aria-expanded="${expanded}" aria-controls="day-${start}" aria-label="${label} · ${full}${summary ? " · " + summary : ""}"`;
      const reference = new Date(start);
      reference.setHours(todayClock.getHours(), todayClock.getMinutes());
      const marker =
        i === 0
          ? this._nowMarker(start, end, now)
          : this._config.show_now
            ? `<span class="reference" aria-hidden="true" style="left:${(100 * (reference - start)) / (end - start)}%"></span>`
            : "";
      const grid = [6, 12, 18]
        .map((hour) => {
          const tick = new Date(start);
          tick.setHours(hour);
          return `<i style="left:${(100 * (tick - start)) / (end - start)}%"></i>`;
        })
        .join("");
      rows.push(`<div class="row${i === 0 ? " today" : ""}${weekend ? " weekend" : ""}">
        <button class="day" ${toggle}>${label}</button>
        <div class="track">${segments.map((seg) => this._segmentHtml(seg, false)).join("")}<span class="guides">${grid}</span>${marker}</div>
        <button class="amount" ${toggle}>${totals ? total : ""}<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 5l3 3 3-3" stroke="currentColor" fill="none" stroke-width="1.5"/></svg></button>
        </div>${detail}`);
    }
    return `<div class="days ${totals ? "" : "slim"}"><div class="scale"><span class="inset"></span>
      <span class="hours">${["00", "06", "12", "18"].map((h) => `<span>${h}</span>`).join("")}</span>
      <span class="amount">${totals ? localize(hass, "legendNoise") : ""}</span></div>${rows.join("")}</div>`;
  }

  _compactHtml(timeline, now) {
    const today = startOfDay(new Date(now));
    const start = +today;
    // Give the last partial day a full date cell and mark uncovered time as a gap.
    let days = 1;
    while (
      days < this._config.days &&
      midnight(today, days) < timeline.at(-1).end
    )
      days++;
    const end = midnight(today, days);
    const segments = this._slice(timeline, start, end, now);
    const ticks = [],
      details = [];
    for (let i = 0; i < this._config.days; i++) {
      const from = midnight(today, i),
        to = midnight(today, i + 1);
      if (from >= end) break;
      const { detail, summary, date } = this._dayDetails(
        this._slice(timeline, from, to, now),
        from,
        to,
      );
      const width = (100 * (Math.min(end, to) - from)) / (end - start);
      ticks.push(
        `<button data-day="${from}" aria-label="${date}${summary ? " · " + summary : ""}" aria-controls="day-${from}" aria-expanded="${this._openDay === from}" style="flex:1 0 ${width}%">${new Date(from).getDate() === 1 || i === 0 ? new Date(from).toLocaleDateString(this._hass.locale?.language, { day: "numeric", month: "short" }) : new Date(from).getDate()}</button>`,
      );
      details.push(detail);
    }
    return `<div class="compact-scroll"><div style="min-width:${days * 48}px"><div class="track bar" role="group" tabindex="0" aria-label="${localeText(this._hass, "Prognose mit Pfeiltasten erkunden", "Explore forecast with arrow keys")}">${segments.map((seg) => this._segmentHtml(seg, true)).join("")}${this._nowMarker(start, end, now)}</div><div class="ticks">${ticks.join("")}</div></div></div>${details.join("")}`;
  }

  _heroHtml(entities, timeline, noiseDirection, now) {
    const hass = this._hass;
    const current = hass.states[entities.current];
    if (!current) return "";
    const kind = classifyDirection(current.state, noiseDirection);
    const valid = ["BR 07", "BR 25"].includes(current.state);
    const west = current.state === "BR 25";
    const direction = valid ? current.state : localize(hass, "unknown");
    const start = parseDate(current.attributes.current_since_start);
    const minutes =
      start && start <= now
        ? (now - start) / MINUTE_MS
        : current.attributes.current_duration_minutes;
    const duration = Number.isFinite(minutes)
      ? ` · ${localize(hass, "since")} ${formatDuration(minutes)}`
      : "";
    const status = valid && noiseDirection ? periodLabel(hass, kind) : "";
    const mode = west
      ? localeText(hass, "Westbetrieb", "Westbound")
      : localeText(hass, "Ostbetrieb", "Eastbound");
    const changed = valid && this._previous && this._previous !== direction;
    this._previous = valid ? direction : null;
    const active = timeline.find((t) => t.start <= now && now < t.end);
    const conflict =
      active &&
      ["noise", "quiet"].includes(active.kind) &&
      active.kind !== kind;
    const transition = active?.kind === "mixed";
    const gap = !active || active.kind === "gap";
    const next = timeline.find((t) => t.start > now && t.kind !== kind);
    const change =
      !transition && !gap && !conflict && next?.kind !== "gap" ? next : null;
    const hasForecast = timeline.some(
      (t) => !t.current && t.end > now && t.kind !== "gap",
    );
    const progress =
      start && start < now && change
        ? (100 * (now - start)) / (change.start - start)
        : null;
    const headline = transition
      ? localeText(
          hass,
          "Betriebsrichtung im Übergang",
          "Direction in transition",
        )
      : gap && hasForecast
        ? localeText(
            hass,
            "Prognose derzeit offen",
            "Current forecast uncertain",
          )
        : conflict
          ? localeText(hass, "Wechselzeit offen", "Change time unknown")
          : change
            ? localize(
                hass,
                { noise: "noiseFrom", quiet: "quietFrom", mixed: "mixedFrom" }[
                  change.kind
                ],
              )
            : hasForecast &&
                timeline.some((t) => t.kind === "gap" && t.end > now)
              ? localeText(hass, "Prognose mit Lücken", "Gaps in forecast")
              : localize(hass, hasForecast ? "noChange" : "noForecast");
    const relative = change
      ? formatDuration((change.start - now) / MINUTE_MS)
      : "";
    const nextNoise = phaseAfter(timeline, "noise", now);
    const nextQuiet = phaseAfter(timeline, "quiet", now);
    const phaseLine = (phase, label) =>
      phase
        ? `<div><span>${label}</span><b>${phaseText(hass, phase, now)} · ${phase.open ? "≥ " : ""}${formatDuration((phase.end - phase.start) / MINUTE_MS)}</b></div>`
        : "";
    return `<button type="button" class="hero" title="${escapeHtml(current.attributes.label || direction)}">
      <span class="state">${direction}</span>
      ${valid ? `<span class="mode">${mode}</span>${status ? `<span class="sub">${status}${duration}</span>` : ""}` : ""}
      ${valid && this._config.show_runway ? airfield(west, changed) : ""}
      </button>
      ${
        valid && noiseDirection
          ? `<div class="outlook">
      ${conflict ? `<div class="mismatch">${localeText(hass, "Aktueller Betrieb weicht von der Prognose ab.", "Current direction differs from forecast.")}</div>` : ""}
      <div class="prediction"><span>${headline}</span>${change ? `<b>${phaseText(hass, change, now)}</b>` : ""}</div>
      ${change ? `<div class="remaining">${kind === "quiet" && change.kind === "noise" ? localeText(hass, "Noch ruhig für", "Quiet for another") : "In"} ${relative}</div>` : ""}
      ${progress !== null && this._config.show_progress ? `<div class="progress" aria-hidden="true"><i class="${kind}" style="width:${progress}%"></i></div>` : ""}
      </div>`
          : ""
      }
      ${
        this._config.show_phases && (nextNoise || nextQuiet)
          ? `<div class="phases">
      ${[nextNoise, nextQuiet]
        .filter(Boolean)
        .sort((a, b) => a.start - b.start)
        .map((phase) =>
          phaseLine(
            phase,
            phase.kind === "noise"
              ? localeText(hass, "Nächster Fluglärm", "Next noise period")
              : localeText(hass, "Nächste Ruhephase", "Next quiet period"),
          ),
        )
        .join("")}</div>`
          : ""
      }`;
  }

  _headerHtml(entities, noiseDirection) {
    const hass = this._hass;
    const current = entities.current && hass.states[entities.current];
    const kind = current
      ? classifyDirection(current.state, noiseDirection)
      : "quiet";
    const badge =
      this._config.show_hero || !current || !noiseDirection || kind === "gap"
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
        ${
          this._neutral
            ? '<span><i class="east"></i>BR 07</span><span><i class="west"></i>BR 25</span>'
            : `<span><i class="noise"></i>${localize(hass, "legendNoise")}</span>
        <span><i class="quiet"></i>${localize(hass, "legendQuiet")}</span>`
        }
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
    if (["unavailable", "unknown"].includes(forecast.state)) return "";
    if (String(source).includes("betriebsrichtungsprognose.de"))
      parts.push(
        localeText(hass, "Ersatzquelle · Windmodell", "Fallback · wind model"),
      );
    if (updated)
      parts.push(
        localeText(hass, "HA-Stand vor ", "HA state age ") +
          formatDuration((Date.now() - updated) / MINUTE_MS),
      );
    if (source) {
      parts.push(`${localize(hass, "source")}: ${source}`);
    }
    if (lastUpdate) {
      parts.push(String(lastUpdate).replace(/ (\d\d:\d\d)$/, "\u00a0$1"));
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

    const missing = ["direction_entity", "forecast_entity", "noise_entity"]
      .map((key) => this._config[key])
      .filter((id) => id && !hass.states[id])
      .map((id) =>
        localize(hass, "missing").replace("{entity}", () => escapeHtml(id)),
      )
      .join(" ");
    if (!resolved.forecast && !resolved.current) {
      this.shadowRoot.innerHTML = `
        <style>${STYLES}</style>
        <ha-card><div class="empty">${missing || localize(hass, "setup")}</div></ha-card>
      `;
      return;
    }

    const noiseDirection = this._noiseDirection(resolved);
    this._neutral = !noiseDirection;
    const hint = this._neutral
      ? localeText(
          hass,
          "Lärmrichtung unbekannt. Wähle BR 07 oder BR 25 im Karteneditor.",
          "Noise direction unknown. Select BR 07 or BR 25 in the card editor.",
        )
      : "";
    const timeline = this._timeline(resolved, noiseDirection, new Date(now));
    const hasForecast = timeline.some(
      (item) => !item.current && item.end > now && item.kind !== "gap",
    );
    const hasHistory =
      this._config.include_current &&
      timeline.some((t) => t.current && t.end > startOfDay(new Date(now)));
    const chart =
      hasForecast || hasHistory
        ? this._config.layout === "days"
          ? this._daysHtml(timeline, now)
          : this._compactHtml(timeline, now)
        : "";
    const body = hasForecast
      ? chart
      : `<div class="empty">${localize(hass, "unavailable")}</div>${chart}`;

    const signature = JSON.stringify(
      hass.states[resolved.forecast]?.attributes.slots,
    );
    const update = this._signature && this._signature !== signature;
    this._signature = signature;
    const scrollLeft =
      this.shadowRoot.querySelector(".compact-scroll")?.scrollLeft || 0;
    const selected = this.shadowRoot.querySelector(
      ".track.bar .selected",
    )?.dataset;
    const focused = this.shadowRoot.activeElement;
    const focusIndex = focused
      ? [...this.shadowRoot.querySelectorAll("button, .track.bar")].indexOf(
          focused,
        )
      : -1;
    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card class="${update ? "updated" : ""}">
        <div class="${this._config.show_hero && resolved.current ? "sky" : ""}">
        ${this._config.show_header ? this._headerHtml(resolved, noiseDirection) : ""}
        ${
          this._config.show_hero
            ? this._heroHtml(resolved, timeline, noiseDirection, now)
            : ""
        }
        </div>
        ${missing || hint ? `<div class="empty" role="status">${missing} ${hint}</div>` : ""}
        ${body}
        ${this._config.show_legend && (hasForecast || hasHistory) ? this._legendHtml() : ""}
        ${this._config.show_footer ? this._footerHtml(resolved) : ""}
        <div class="tooltip" role="status"></div>
      </ha-card>
    `;
    this._attachHandlers(resolved);
    const scroller = this.shadowRoot.querySelector(".compact-scroll");
    if (scroller) {
      scroller.scrollLeft = scrollLeft;
      if (selected) {
        const segments = [...scroller.querySelectorAll(".seg")];
        const same = segments.find(
          ({ dataset }) =>
            dataset.start === selected.start && dataset.end === selected.end,
        );
        // The minute marker splits one interval into two moving parts.
        const midpoint = (+selected.start + +selected.end) / 2;
        const retained =
          same ??
          segments.find(
            ({ dataset }) =>
              dataset.kind === selected.kind &&
              dataset.direction === selected.direction &&
              (dataset.start === selected.start ||
                dataset.end === selected.end) &&
              +dataset.start <= midpoint &&
              midpoint < +dataset.end,
          );
        retained?.classList.add("selected");
      }
    }
    if (focusIndex >= 0)
      this.shadowRoot
        .querySelectorAll("button, .track.bar")
        [focusIndex]?.focus({ preventScroll: true });
  }

  _attachHandlers(entities) {
    const root = this.shadowRoot;
    const tooltip = root.querySelector(".tooltip");

    root.querySelectorAll("[data-day]").forEach((button) => {
      button.addEventListener("click", () => {
        const day = Number(button.dataset.day);
        this._openDay = this._openDay === day ? null : day;
        root
          .querySelectorAll("[data-day]")
          .forEach((control) =>
            control.setAttribute(
              "aria-expanded",
              String(Number(control.dataset.day) === this._openDay),
            ),
          );
        root
          .querySelectorAll(".periods")
          .forEach(
            (panel) => (panel.hidden = panel.id !== "day-" + this._openDay),
          );
      });
    });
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

    const scrollArea = root.querySelector(".compact-scroll");
    scrollArea?.addEventListener("scroll", () => {
      if (!tooltip?.classList.contains("visible")) return;
      const target = scrollArea.querySelector(".seg.selected");
      if (!target) return hideTooltip();
      const bounds = scrollArea.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      if (rect.right <= bounds.left || rect.left >= bounds.right)
        return hideTooltip();
      showTooltip({ target });
    });
    const card = root.querySelector("ha-card");
    card?.addEventListener("keydown", (event) => {
      if (event.key === "Escape") hideTooltip();
    });
    tooltip?.addEventListener("pointerleave", (event) => {
      if (!event.relatedTarget?.closest?.(".seg")) hideTooltip();
    });
    root.querySelectorAll(".track").forEach((track) => {
      const compact = track.classList.contains("bar");
      const choose = (target, reveal = false) => {
        if (!target) return;
        track.querySelector(".selected")?.classList.remove("selected");
        target.classList.add("selected");
        if (reveal)
          target.scrollIntoView({ block: "nearest", inline: "nearest" });
        showTooltip({ target });
      };
      track.addEventListener("focusin", (event) => {
        if (compact)
          choose(
            track.querySelector(".seg.selected") ||
              track.querySelector(".seg:not(.past)") ||
              track.querySelector(".seg"),
            track.matches(":focus-visible"),
          );
        else showTooltip(event);
      });
      track.addEventListener("focusout", () => {
        track.querySelector(".selected")?.classList.remove("selected");
        hideTooltip();
      });
      track.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const buttons = [...track.querySelectorAll(".seg")];
        const delta = event.key === "ArrowLeft" ? -1 : 1;
        if (compact) {
          const items = buttons;
          choose(
            items[items.indexOf(track.querySelector(".selected")) + delta],
            true,
          );
        } else buttons[buttons.indexOf(event.target) + delta]?.focus();
      });
      const point = (event) => {
        if (compact) choose(event.target.closest(".seg"));
        else showTooltip(event);
      };
      // Replacing the DOM can fire pointerover under a stationary mouse.
      // Only deliberate movement should replace the restored selection.
      if (!compact) track.addEventListener("pointerover", point);
      track.addEventListener("pointerleave", (event) => {
        if (event.pointerType === "mouse" && event.relatedTarget !== tooltip)
          hideTooltip();
      });
      track.addEventListener("click", point);
      track.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "touch") {
          if (
            compact &&
            (!event.target.closest(".selected") ||
              !tooltip?.classList.contains("visible"))
          )
            point(event);
          return;
        }
        const target = root.elementFromPoint(event.clientX, event.clientY);
        if (track.contains(target)) point({ target });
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
    const multiDay = +startOfDay(from) !== +startOfDay(to);
    const withYear = from.getFullYear() !== to.getFullYear();
    const endDay = multiDay ? formatDay(hass, to, withYear) + ", " : "";
    const caption = ["east", "west"].includes(kind)
      ? direction
      : heading + kindLabel;
    return `${caption} · ${formatDay(hass, from, withYear)}, ${formatTime(hass, from)}–${endDay}${formatTime(hass, to)}`;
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
      { name: "icon", selector: { icon: {} } },
      ...["direction_entity", "forecast_entity", "noise_entity"].map(
        (name) => ({
          name,
          selector: {
            entity: {
              domain: name === "noise_entity" ? "binary_sensor" : "sensor",
            },
          },
        }),
      ),
      {
        name: "layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              {
                value: "days",
                label: localeText(this._hass, "Tage", "Days (one row per day)"),
              },
              {
                value: "compact",
                label: localeText(
                  this._hass,
                  "Kompakt",
                  "Compact (single bar)",
                ),
              },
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
              {
                value: "auto",
                label: localeText(
                  this._hass,
                  "Automatisch",
                  "Auto (from integration)",
                ),
              },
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
          ...["show_runway", "show_progress", "show_phases", "show_totals"].map(
            (name) => ({ name, selector: { boolean: {} } }),
          ),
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
        localeText(
          this._hass,
          {
            title: "Titel",
            icon: "Symbol",
            direction_entity: "Betriebsrichtung",
            forecast_entity: "Prognose",
            noise_entity: "Fluglärm",
            layout: "Ansicht",
            days: "Tage",
            noise_direction: "Lärmrichtung",
            show_header: "Titelzeile",
            show_hero: "Aktueller Betrieb",
            show_runway: "Landebahnen",
            show_progress: "Fortschritt",
            show_phases: "Nächste Phasen",
            show_totals: "Tagesbilanz",
            show_legend: "Legende",
            show_now: "Zeitmarke",
            show_footer: "Datenquelle",
            include_current: "Aktuelle Phase einbeziehen",
          }[schema.name] || "",
          schema.name
            .replace(/_/g, " ")
            .replace(/^./, (char) => char.toUpperCase()),
        );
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
