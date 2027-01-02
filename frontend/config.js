// Shared defaults and translations.
const CARD_VERSION = "1.0.6";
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
  show_history: false,
  show_quality: true,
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
    mixedFrom: "Possible direction change",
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
    mixedFrom: "Richtungswechsel möglich",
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
