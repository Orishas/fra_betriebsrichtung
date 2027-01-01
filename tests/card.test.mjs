/**
 * Dashboard card tests. Run with: node --test tests/
 *
 * The card is plain DOM, so a tiny stub is enough — no jsdom, no build step.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const cardPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "custom_components",
  "fra_betriebsrichtung",
  "www",
  "fra-betriebsrichtung-card.js",
);

const rendered = { html: "" };

globalThis.HTMLElement = class {
  attachShadow() {
    this.shadowRoot = {
      set innerHTML(value) {
        rendered.html = value;
      },
      get innerHTML() {
        return rendered.html;
      },
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    return this.shadowRoot;
  }

  get isConnected() {
    return true;
  }

  dispatchEvent() {}
};
globalThis.customElements = { get: () => undefined, define: () => {} };
globalThis.window = {
  customCards: [],
  setInterval: () => 0,
  clearInterval: () => {},
};
globalThis.document = { createElement: () => ({}) };
globalThis.CustomEvent = class {};

const Card = new Function(
  `${readFileSync(cardPath, "utf8")}\nreturn FraBetriebsrichtungCard;`,
)();

const hoursFromNow = (hours) =>
  new Date(Date.now() + hours * 3600000).toISOString();

function render(states, config = {}) {
  rendered.html = "";
  const card = new Card();
  card.setConfig({ type: "custom:fra-betriebsrichtung-card", ...config });
  card.hass = { locale: { language: "de", time_format: "24" }, states };
  card._render();
  return rendered.html;
}

function forecastStates(slots, extra = {}) {
  const now = new Date().toISOString();
  return {
    "sensor.fra_betriebsrichtung_forecast": {
      state: "BR 25",
      last_updated: now,
      attributes: {
        slots,
        source: "Umwelthaus",
        last_update: "Donnerstag, 6 Uhr",
      },
    },
    "sensor.fra_betriebsrichtung_current_direction": {
      state: "BR 25",
      last_updated: now,
      attributes: {
        label: "BR 25 West",
        current_since_start: hoursFromNow(-40),
        current_duration_minutes: 2400,
      },
    },
    "binary_sensor.fra_betriebsrichtung_aircraft_noise": {
      state: "on",
      last_updated: now,
      attributes: { noise_direction: "BR 25", current_direction: "BR 25" },
    },
    ...extra,
  };
}

const kinds = (html) =>
  [...html.matchAll(/data-kind="(\w+)"/g)].map((match) => match[1]);

/** Segments of one track, as {kind, width} — tracks are rendered in day order. */
const trackSegments = (html, index) => {
  const track = html.split('<div class="track')[index + 1] || "";
  return [
    ...track.matchAll(/flex: 0 0 ([\d.]+)%[\s\S]*?data-kind="(\w+)"/g),
  ].map((match) => ({ width: Number(match[1]), kind: match[2] }));
};

/** Midnight-anchored ISO timestamp, N days from today at the given hour. */
const atDay = (days, hour) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  date.setHours(hour);
  return date.toISOString();
};

test("segment width follows slot duration, not slot count", () => {
  const html = render(
    forecastStates([
      { direction: "BR 25", start: atDay(1, 0), end: atDay(1, 6) },
      { direction: "BR 07", start: atDay(1, 6), end: atDay(2, 0) },
    ]),
  );
  const segments = trackSegments(html, 1);
  assert.deepEqual(
    segments.map((segment) => segment.kind),
    ["noise", "quiet"],
  );
  assert.ok(
    Math.abs(segments[0].width - 25) < 0.01,
    "6 h slot covers a quarter",
  );
  assert.ok(
    Math.abs(segments[1].width - 75) < 0.01,
    "18 h slot covers the rest",
  );
});

test("missing slots become a visible gap instead of stretching neighbours", () => {
  const html = render(
    forecastStates([
      { direction: "BR 25", start: atDay(1, 0), end: atDay(1, 6) },
      { direction: "BR 07", start: atDay(1, 12), end: atDay(2, 0) },
    ]),
  );
  const segments = trackSegments(html, 1);
  assert.deepEqual(
    segments.map((segment) => segment.kind),
    ["noise", "gap", "quiet"],
  );
  assert.deepEqual(
    segments.map((segment) => Math.round(segment.width)),
    [25, 25, 50],
  );
});

test("transition slots are classified as a change, not as noise", () => {
  const html = render(
    forecastStates([
      {
        direction: "BR 07/BR 25",
        start: hoursFromNow(-1),
        end: hoursFromNow(7),
      },
    ]),
  );
  assert.ok(kinds(html).includes("mixed"));
});

test("noise direction is taken from the integration, not from card config", () => {
  const states = forecastStates([
    { direction: "BR 07", start: hoursFromNow(-1), end: hoursFromNow(7) },
  ]);
  states[
    "binary_sensor.fra_betriebsrichtung_aircraft_noise"
  ].attributes.noise_direction = "BR 07";
  assert.ok(kinds(render(states)).includes("noise"));

  states[
    "binary_sensor.fra_betriebsrichtung_aircraft_noise"
  ].attributes.noise_direction = "BR 25";
  assert.ok(kinds(render(states)).includes("quiet"));
});

test("the now marker is rendered once, on today's row", () => {
  const html = render(
    forecastStates([
      { direction: "BR 25", start: hoursFromNow(-1), end: hoursFromNow(30) },
    ]),
  );
  assert.equal((html.match(/class="now"/g) || []).length, 1);
});

test("both layouts render without undefined values", () => {
  for (const layout of ["days", "compact"]) {
    const html = render(
      forecastStates([
        { direction: "BR 25", start: hoursFromNow(-2), end: hoursFromNow(6) },
        { direction: "BR 07", start: hoursFromNow(6), end: hoursFromNow(30) },
      ]),
      { layout },
    );
    assert.ok(
      !/undefined|NaN|Invalid Date/.test(html),
      `${layout} layout is clean`,
    );
  }
});

test("a slot without ISO timestamps is skipped instead of breaking the card", () => {
  const html = render(
    forecastStates([{ from: "06:00", to: "14:00", direction: "BR 07" }]),
  );
  assert.ok(!/undefined|NaN|Invalid Date/.test(html));
});

test("without integration entities the card explains what to do", () => {
  const html = render({ "light.kitchen": { state: "on", attributes: {} } });
  assert.match(html, /FRA Betriebsrichtung/);
  assert.equal(kinds(html).length, 0);
});

test("stale forecast data is flagged", () => {
  const states = forecastStates([
    { direction: "BR 25", start: hoursFromNow(-2), end: hoursFromNow(6) },
  ]);
  states["sensor.fra_betriebsrichtung_forecast"].last_updated =
    hoursFromNow(-30);
  assert.match(render(states), /footer stale/);
});

test("invalid configuration is rejected", () => {
  const card = new Card();
  assert.throws(() => card.setConfig({ layout: "spiral" }), /layout/);
  assert.throws(() => card.setConfig({ days: 0 }), /days/);
});

test("missing readings never claim quiet conditions", () => {
  const states = forecastStates([]);
  states["sensor.fra_betriebsrichtung_current_direction"].state = "unavailable";
  const html = render(states);
  assert.match(html, /Unbekannt/);
  assert.doesNotMatch(html, /Ruhig seit|Kein Wechsel in Sicht/);
  assert.deepEqual(kinds(html), []);
});

test("a forecast starting at noon leaves the morning empty", () => {
  const html = render(
    forecastStates([
      { direction: "BR 07", start: atDay(1, 12), end: atDay(1, 18) },
    ]),
    { include_current: false },
  );
  assert.deepEqual(trackSegments(html, 1), [
    { kind: "gap", width: 50 },
    { kind: "quiet", width: 25 },
    { kind: "gap", width: 25 },
  ]);
});

test("direction and forecast controls are native buttons with time labels", () => {
  const html = render(
    forecastStates([
      { direction: "BR 07", start: atDay(1, 0), end: atDay(1, 18) },
    ]),
  );
  assert.match(html, /<button [^>]*class="hero"/);
  assert.match(html, /<button [^>]*class="name"/);
  assert.match(html, /aria-label="[^"]*BR 07[^"]*00:00–18:00/);
});

test("custom labels and source text stay literal", () => {
  const states = forecastStates([]);
  states["sensor.fra_betriebsrichtung_current_direction"].attributes.label =
    "<West>";
  states["sensor.fra_betriebsrichtung_forecast"].attributes.source = "A & B";
  const html = render(states, { title: "<FRA>" });
  assert.match(html, /&lt;FRA&gt;/);
  assert.match(html, /&lt;West&gt;/);
  assert.match(html, /A &amp; B/);
});

test("the noise status remains visible when its duration is unknown", () => {
  const states = forecastStates([]);
  delete states["sensor.fra_betriebsrichtung_current_direction"].attributes
    .current_duration_minutes;
  delete states["sensor.fra_betriebsrichtung_current_direction"].attributes
    .current_since_start;
  assert.match(render(states), /class="sub">Fluglärm</);
});

test("unavailable forecasts do not reuse old slots", () => {
  const states = forecastStates([
    { direction: "BR 07", start: atDay(1, 0), end: atDay(2, 0) },
  ]);
  states["sensor.fra_betriebsrichtung_forecast"].state = "unavailable";
  assert.ok(!kinds(render(states)).includes("quiet"));
});

test("the day grid respects both Frankfurt clock changes", () => {
  const prior = process.env.TZ;
  try {
    process.env.TZ = "Europe/Berlin";
    for (const [month, day, hours] of [
      [2, 29, 23],
      [9, 25, 25],
    ]) {
      const start = new Date(2026, month, day);
      const end = new Date(2026, month, day + 1);
      const card = new Card();
      card._hass = { locale: { language: "de", time_format: "24" } };
      const html = card._daysHtml(
        [{ start, end, kind: "noise", direction: "BR 07" }],
        +start,
      );
      assert.match(
        html,
        new RegExp("Zeitumstellung · Tag mit " + hours + " Stunden"),
      );
      assert.match(html, new RegExp("Fluglärm · " + hours + " h"));
      assert.equal((html.match(/class="day"/g) || []).length, 1);
    }
  } finally {
    if (prior === undefined) delete process.env.TZ;
    else process.env.TZ = prior;
  }
});

test("incompatible directions leave only their overlap unknown", () => {
  const states = forecastStates([
    { start: atDay(1, 0), end: atDay(1, 12), direction: "BR 07" },
    { start: atDay(1, 6), end: atDay(2, 0), direction: "BR 25" },
  ]);
  assert.deepEqual(trackSegments(render(states), 1), [
    { kind: "quiet", width: 25 },
    { kind: "gap", width: 25 },
    { kind: "noise", width: 50 },
  ]);
});

test("runway, phases, progress and totals are configurable", () => {
  const states = forecastStates([
    { start: hoursFromNow(-2), end: hoursFromNow(3), direction: "BR 25" },
    { start: hoursFromNow(3), end: hoursFromNow(12), direction: "BR 07" },
  ]);
  const html = render(states);
  assert.match(html, /Westbetrieb/);
  assert.match(html, /class="progress"/);
  assert.match(html, /class="airfield"/);
  assert.match(html, /class="phases"/);
  assert.doesNotMatch(
    render(states, {
      show_runway: false,
      show_progress: false,
      show_phases: false,
      show_totals: false,
    }),
    /class="(airfield|progress|phases)"/,
  );
});

test("a gap leaves remaining quiet time unknown", () => {
  const html = render(
    forecastStates([
      { direction: "BR 07", start: hoursFromNow(3), end: hoursFromNow(12) },
    ]),
    { noise_direction: "BR 07" },
  );
  assert.doesNotMatch(html, /Noch ruhig für|class="progress"/);
});

test("fallback provenance is visible", () => {
  const states = forecastStates([]);
  states["sensor.fra_betriebsrichtung_forecast"].attributes.source =
    "Umwelthaus; betriebsrichtungsprognose.de";
  assert.match(render(states), /Ersatzquelle/);
});

test("missing noise settings preserve operating directions without guessing exposure", () => {
  const states = forecastStates([
    { start: atDay(1, 0), end: atDay(2, 0), direction: "BR 07" },
  ]);
  delete states["binary_sensor.fra_betriebsrichtung_aircraft_noise"];
  const html = render(states);
  assert.match(html, /class="state">BR 25/);
  assert.match(html, /Lärmrichtung/);
  assert.doesNotMatch(html, /Ruhig|Fluglärm|class="phases"|class="prediction"/);
  assert.ok(kinds(html).includes("east"));
  assert.match(
    render(states, { noise_direction: "BR 25" }),
    /class="sub">Fluglärm/,
  );
});

test("explicit missing IDs never fall back to a different sensor", () => {
  const states = forecastStates([
    { start: atDay(1, 0), end: atDay(2, 0), direction: "BR 07" },
  ]);
  for (const key of ["direction_entity", "forecast_entity", "noise_entity"]) {
    const html = render(states, { [key]: "sensor.fehlend" });
    assert.match(html, /sensor\.fehlend nicht gefunden/);
    if (key === "forecast_entity") assert.ok(!kinds(html).includes("quiet"));
    if (key === "noise_entity")
      assert.doesNotMatch(html, /class="sub">Fluglärm/);
  }
});

test("ambiguous noise detection and unavailable noise sensors require a choice", () => {
  const states = forecastStates([]);
  const noise = states["binary_sensor.fra_betriebsrichtung_aircraft_noise"];
  delete states["binary_sensor.fra_betriebsrichtung_aircraft_noise"];
  states["binary_sensor.fra_betriebsrichtung_alt"] = noise;
  states["binary_sensor.fra_betriebsrichtung_neu"] = noise;
  assert.match(render(states), /Lärmrichtung/);
  assert.match(
    render(states, { noise_entity: "binary_sensor.fra_betriebsrichtung_alt" }),
    /class="sub">Fluglärm/,
  );
  noise.state = "unavailable";
  assert.match(
    render(states, { noise_entity: "binary_sensor.fra_betriebsrichtung_alt" }),
    /Lärmrichtung/,
  );
});

test("multi-day tooltip identifies both dates, even for equal clock times", () => {
  const card = new Card();
  card._hass = { locale: { language: "de", time_format: "24" } };
  const describe = (end) =>
    card._segmentDescription({
      start: +new Date(2026, 6, 12, 12),
      end: +end,
      kind: "quiet",
      direction: "BR 25",
    });
  assert.match(
    describe(new Date(2026, 6, 13, 12)),
    /12\.7\..*12:00.*13\.7\..*12:00/,
  );
  assert.match(describe(new Date(2026, 6, 12, 15)), /12:00–15:00/);
});

test("observed hours replace contradictory history only up to now", () => {
  const now = new Date(2026, 6, 12, 12);
  const at = (hour) => new Date(2026, 6, 12, hour).toISOString();
  const states = forecastStates([
    { start: at(0), end: at(15), direction: "BR 07" },
    { start: at(15), end: at(24), direction: "BR 25" },
  ]);
  states[
    "sensor.fra_betriebsrichtung_current_direction"
  ].attributes.current_since_start = at(8);
  states["sensor.fra_betriebsrichtung_current_direction"].last_updated = at(12);
  const card = new Card();
  card._hass = { states, locale: { language: "de" } };
  const timeline = () => card._timeline(card._entities(), "BR 25", now);
  assert.match(card._daysHtml(timeline(), +now), /Fluglärm · 13 h/);
  assert.deepEqual(
    timeline().map((t) => [t.start.getHours(), t.kind]),
    [
      [0, "quiet"],
      [8, "noise"],
      [12, "quiet"],
      [15, "noise"],
    ],
  );
  states["sensor.fra_betriebsrichtung_current_direction"].last_updated = at(11);
  assert.match(card._daysHtml(timeline(), +now), /Fluglärm · 12 h/);
  card.setConfig({ include_current: false });
  assert.match(card._daysHtml(timeline(), +now), /Fluglärm · 9 h/);
});

test("legacy and renamed current sensors need no optional start time", () => {
  const states = forecastStates([]);
  const current = states["sensor.fra_betriebsrichtung_current_direction"];
  delete states["sensor.fra_betriebsrichtung_current_direction"];
  delete current.attributes.current_since_start;
  const legacy = "sensor.fra_fra_betriebsrichtung_current_direction";
  states[legacy] = current;
  const card = new Card();
  card._hass = { states };
  assert.equal(card._entities().current, legacy);
  delete states[legacy];
  states["sensor.richtung"] = current;
  card._hass.entities = {
    "sensor.richtung": { platform: "fra_betriebsrichtung" },
  };
  assert.equal(card._entities().current, "sensor.richtung");
  states["sensor.richtung"].attributes = { slots: [] };
  assert.equal(card._entities().current, undefined);
});

test("the outlook explains a transition or missing coverage now", () => {
  for (const [direction, expected] of [
    ["BR 07 / BR 25", /Übergang/],
    [null, /Prognose derzeit offen/],
  ]) {
    const states = forecastStates([
      ...(direction
        ? [{ direction, start: hoursFromNow(-1), end: hoursFromNow(2) }]
        : []),
      { direction: "BR 25", start: hoursFromNow(2), end: hoursFromNow(8) },
    ]);
    const html = render(states);
    assert.match(html, expected);
    assert.doesNotMatch(html, /Kein Wechsel in Sicht/);
  }
});

test("completed observations survive the next switch and respect card options", () => {
  const at = (h) => new Date(2026, 6, 12, h).toISOString();
  const states = forecastStates([
    { start: at(0), end: at(24), direction: "BR 07" },
  ]);
  const current = states["sensor.fra_betriebsrichtung_current_direction"];
  current.state = "BR 07";
  current.attributes.current_since_start = at(12);
  current.last_updated = at(13);
  current.attributes.observed_periods = [
    { start: at(8), end: at(12), direction: "BR 25" },
  ];
  const card = new Card();
  card._hass = { states, locale: { language: "de" } };
  const now = new Date(at(13));
  const html = () =>
    card._daysHtml(card._timeline(card._entities(), "BR 25", now), +now);
  assert.match(html(), /Fluglärm · 4 h/);
  assert.match(html(), /Bestätigt · 4 h/);
  assert.match(html(), /Aus Prognose · 0\smin/);
  states["sensor.fra_betriebsrichtung_forecast"].attributes.observed_periods =
    current.attributes.observed_periods;
  current.state = "unavailable";
  current.attributes.observed_periods = [];
  assert.match(html(), /Bestätigt · 4 h/);
  card.setConfig({ include_current: false });
  assert.doesNotMatch(html(), /Fluglärm · 4 h/);
});

test("no countdown across a future forecast gap", () => {
  const html = render(
    forecastStates([
      { start: hoursFromNow(-2), end: hoursFromNow(1), direction: "BR 25" },
      { start: hoursFromNow(4), end: hoursFromNow(8), direction: "BR 07" },
    ]),
  );
  assert.match(html, /Prognose mit Lücken/);
  assert.doesNotMatch(html, /class="remaining"/);
});

test("today's history remains accessible without future slots", () => {
  const states = forecastStates([]);
  const cur = states["sensor.fra_betriebsrichtung_current_direction"];
  cur.attributes.observed_periods = [
    { start: hoursFromNow(-3), end: hoursFromNow(-1), direction: "BR 25" },
  ];
  const html = render(states);
  assert.match(html, /class="periods"/);
  assert.match(html, /Keine Prognose/);
  assert.doesNotMatch(html, /class="progress"/);
});

test("forecast-only mode excludes current readings including the compact badge", () => {
  for (const show_hero of [true, false]) {
    const html = render(
      forecastStates([
        { direction: "BR 07", start: hoursFromNow(-1), end: hoursFromNow(3) },
      ]),
      { include_current: false, show_hero, show_history: true },
    );
    assert.doesNotMatch(
      html,
      /class="hero|class="badge|Westbetrieb|class="week"|weicht von der Prognose/,
    );
    assert.match(html, /Nur Prognose/);
    assert.ok(kinds(html).includes("quiet"));
  }
});

test("fallback preserves automatic weekly history without confirming a current direction", () => {
  const states = forecastStates([
    { direction: "BR 07", start: hoursFromNow(-1), end: hoursFromNow(3) },
  ]);
  for (const id of [
    "sensor.fra_betriebsrichtung_current_direction",
    "binary_sensor.fra_betriebsrichtung_aircraft_noise",
  ]) {
    states[id] = { state: "unavailable", attributes: {} };
  }
  const attr = states["sensor.fra_betriebsrichtung_forecast"].attributes;
  attr.noise_direction = "BR 25";
  attr.observed_periods = [
    { start: atDay(-1, 4), end: atDay(-1, 11), direction: "BR 25" },
  ];
  const html = render(states, { show_history: true });
  assert.match(html, /class="week"/);
  const hours = (Date.parse(atDay(0, 0)) - Date.parse(atDay(-1, 0))) / 3600000;
  const total = new RegExp(`7 h · ${Math.round(700 / hours)}%`);
  assert.match(html, total);
  assert.match(html, /Unbekannt/);
  assert.doesNotMatch(html, /Westbetrieb|Lärmrichtung unbekannt/);
  assert.doesNotMatch(
    render(states, { show_history: true, noise_direction: "BR 07" }),
    total,
  );
});

test("the model label survives hidden metadata and empty weeks have one hint", () => {
  const states = forecastStates([
    { start: hoursFromNow(-1), end: hoursFromNow(4), direction: "BR 07" },
  ]);
  states["sensor.fra_betriebsrichtung_current_direction"].state = "unavailable";
  states["sensor.fra_betriebsrichtung_forecast"].attributes.source =
    "betriebsrichtungsprognose.de";
  const html = render(states, {
    show_quality: false,
    show_footer: false,
    show_history: true,
  });
  assert.match(html, /Prognose aus dem Windmodell/);
  assert.match(html, /Keine bestätigten Daten für die letzten 7 Tage/);
  assert.doesNotMatch(html, /class="week-row"/);
});

test("mixed phases distinguish a possible start from a single direction", () => {
  const states = forecastStates([
    {
      direction: "BR 07 / BR 25",
      start: hoursFromNow(1),
      end: hoursFromNow(3),
    },
    { direction: "BR 25", start: hoursFromNow(3), end: hoursFromNow(6) },
  ]);
  assert.match(
    render(states),
    /Fluglärm möglich ab[\s\S]*Fluglärm prognostiziert ab/,
  );
  const forecast = states["sensor.fra_betriebsrichtung_forecast"];
  forecast.attributes.slots.pop();
  assert.match(render(states), /Fluglärm möglich ab/);
  assert.doesNotMatch(render(states), /Fluglärm prognostiziert ab/);
  forecast.attributes.last_success = hoursFromNow(-7);
  assert.match(
    render(states),
    /footer stale[\s\S]*Quellenstand[\s\S]*Letzter erfolgreicher Abruf vor 7 h/,
  );
  forecast.last_updated = hoursFromNow(-7);
  forecast.attributes.last_success = hoursFromNow(-1);
  assert.doesNotMatch(render(states), /footer stale/);
});

test("the two Berlin 02:30 boundaries carry different zone labels", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "Europe/Berlin";
    const card = new Card();
    card._hass = { locale: { language: "de", time_format: "24" } };
    const { detail } = card._dayDetails(
      [
        {
          start: Date.parse("2026-10-25T02:30:00+02:00"),
          end: Date.parse("2026-10-25T02:30:00+01:00"),
          interval: { kind: "noise" },
        },
      ],
      +new Date(2026, 9, 25),
      +new Date(2026, 9, 26),
    );
    const match = detail.match(/02:30 ([^<]+)–02:30 ([^<]+)</);
    assert.ok(match);
    assert.notEqual(match[1], match[2]);
    const description = card._segmentDescription({
      start: Date.parse("2026-10-25T02:30:00+02:00"),
      end: Date.parse("2026-10-25T02:30:00+01:00"),
      kind: "noise",
      direction: "BR 07",
    });
    assert.ok(description.includes(match[0].slice(0, -1)), description);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
