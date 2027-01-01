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
          { name: "show_history", selector: { boolean: {} } },
          { name: "show_quality", selector: { boolean: {} } },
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
            show_history: "Wochenverlauf",
            show_quality: "Prognosequalität",
            show_footer: "Datenquelle",
            include_current: "Aktuellen Betrieb und Verlauf anzeigen",
          }[schema.name] || "",
          schema.name === "include_current"
            ? "Show current operation and history"
            : schema.name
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
