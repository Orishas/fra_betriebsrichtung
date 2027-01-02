class FraBetriebsrichtungCard extends FraViews {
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
    if (typeof ResizeObserver !== "undefined") {
      this._trackObserver = new ResizeObserver(([entry]) => {
        if (!this.isConnected || !entry?.target.isConnected) return;
        const width = Math.floor(entry.contentRect.width);
        if (!width || width === this._trackWidth) return;
        this._trackWidth = width;
        this._render();
      });
    }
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
    this._trackObserver?.disconnect();
    this._stopTimer();
  }

  getCardSize() {
    const c = this._config;
    return Math.ceil(
      ((c.show_header ? 48 : 0) +
        (c.include_current && c.show_hero ? 210 : 0) +
        (c.include_current && c.show_hero && c.show_phases ? 64 : 0) +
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
    const forecast = this._hass.states[entities.forecast];
    const automatic =
      sensor && !["unknown", "unavailable"].includes(sensor.state)
        ? sensor.attributes.noise_direction
        : forecast &&
            !["unknown", "unavailable"].includes(forecast.state) &&
            (!this._config.noise_entity || sensor)
          ? forecast.attributes.noise_direction
          : null;
    const direction = configured === "auto" ? automatic : configured;
    return ["BR 07", "BR 25"].includes(direction) ? direction : null;
  }

  /** Build one continuous, gap-aware timeline of intervals. */

  _render(entities) {
    const hass = this._hass;
    if (!hass) {
      return;
    }
    this._trackObserver?.disconnect();
    const selectedEntities = entities || this._entities();
    const resolved = this._config.include_current
      ? selectedEntities
      : { ...selectedEntities, current: undefined };
    const now = Date.now();

    const missing = ["direction_entity", "forecast_entity", "noise_entity"]
      .filter(
        (key) => key !== "direction_entity" || this._config.include_current,
      )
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
    const focused = this.shadowRoot.activeElement;
    const day = focused?.matches(".seg, [data-track]")
      ? focused.closest(".row")?.querySelector(".day").dataset.day
      : null;
    const selected = focused?.matches(".seg")
      ? focused.dataset
      : this.shadowRoot.querySelector(
          ".track:focus .selected, .track.bar .selected",
        )?.dataset;
    const focusTarget = focused?.matches("summary")
      ? ".week summary"
      : focused?.dataset.day
        ? `${focused.classList.contains("day") ? ".day" : focused.classList.contains("amount") ? ".amount" : "button"}[data-day="${focused.dataset.day}"]`
        : [".track.bar", ".name", ".hero"].find((selector) =>
            focused?.matches(selector),
          );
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
        ${hasForecast && (!resolved.current || !this._config.show_hero) ? this._forecastLabel(resolved) : ""}
        ${body}
        ${this._config.show_legend && (hasForecast || hasHistory) ? this._legendHtml() : ""}
        ${this._qualityHtml(resolved, timeline, now)}
        ${this._historyHtml(now)}
        ${this._config.show_footer ? this._footerHtml(resolved) : ""}
        <div class="tooltip" role="status"></div>
      </ha-card>
    `;
    this._attachHandlers(resolved);
    // All day rows share the same columns, even when the totals are hidden.
    const dayTrack = this.shadowRoot.querySelector(".row .track");
    if (dayTrack && this.isConnected) this._trackObserver?.observe(dayTrack);
    const scroller = this.shadowRoot.querySelector(".compact-scroll");
    if (scroller) scroller.scrollLeft = scrollLeft;
    // A row can switch between a single tab stop and individual buttons
    // as the minute marker moves. Restore by local day and interval.
    const dayButton =
      day && this.shadowRoot.querySelector(`.day[data-day="${day}"]`);
    const activeTrack = day
      ? dayButton?.parentElement.querySelector(".track")
      : scroller;
    if (activeTrack && selected) {
      const segments = [...activeTrack.querySelectorAll(".seg")];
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
      if (day) {
        const target =
          retained ??
          segments.find(
            ({ dataset }) =>
              +dataset.start <= midpoint && midpoint < +dataset.end,
          );
        if (activeTrack.hasAttribute("data-track")) {
          target?.classList.add("selected");
          activeTrack.focus({ preventScroll: true });
        } else (target ?? dayButton).focus({ preventScroll: true });
        return;
      }
      retained?.classList.add("selected");
    }
    if (focusTarget)
      this.shadowRoot
        .querySelector(focusTarget)
        ?.focus({ preventScroll: true });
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
      const row = segment.closest(".row, .compact-scroll");
      // Keep time labels and the header visible during keyboard exploration.
      const inline = row && row.querySelector(":focus-visible");
      tooltip.classList.toggle("inline", Boolean(inline));
      if (inline?.hasAttribute("data-track") && !this._arrowsUsed)
        tooltip.dataset.hint = localeText(
          this._hass,
          "Mit ← und → Zeiträume wechseln",
          "Use ← and → to explore periods",
        );
      else delete tooltip.dataset.hint;
      if (inline) {
        if (row.nextElementSibling !== tooltip) row.after(tooltip);
        tooltip.classList.add("visible");
        return;
      }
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
        tooltip.classList.remove("visible", "inline");
      }
    };

    const endHover = () => {
      if (!tooltip?.classList.contains("visible")) return;
      const target = root.querySelector(
        ".seg:focus-visible, .track:focus-visible .selected",
      );
      if (target) showTooltip({ target });
      else hideTooltip();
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
      if (!event.relatedTarget?.closest?.(".seg")) endHover();
    });
    root.querySelectorAll(".track:not(.week-row .track)").forEach((track) => {
      const compact = track.matches(".bar, [data-track]");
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
        this._arrowsUsed = true;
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
        if (
          compact &&
          !(
            event.type === "pointermove" &&
            event.pointerType === "mouse" &&
            track.matches(":focus-visible")
          )
        )
          choose(event.target.closest(".seg"));
        else showTooltip(event);
      };
      // Replacing the DOM can fire pointerover under a stationary mouse.
      // Only deliberate movement should replace the restored selection.
      if (!compact) track.addEventListener("pointerover", point);
      track.addEventListener("pointerleave", (event) => {
        if (event.pointerType === "mouse" && event.relatedTarget !== tooltip)
          endHover();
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
    const ranges = [];
    for (const { left, right } of this._observations ?? []) {
      const a = Math.max(+from, left),
        b = Math.min(+to, right);
      if (b <= a) continue;
      if (ranges.at(-1)?.[1] === a) ranges.at(-1)[1] = b;
      else ranges.push([a, b]);
    }
    const clock = (ms) =>
      (multiDay ? formatDay(hass, new Date(ms), withYear) + " " : "") +
      formatTime(hass, new Date(ms));
    const confirmed = localeText(hass, "Bestätigt", "Confirmed");
    const note =
      kind === "gap"
        ? ""
        : !ranges.length
          ? localeText(hass, "Prognose", "Forecast")
          : ranges.length === 1 &&
              ranges[0][0] === +from &&
              ranges[0][1] === +to
            ? confirmed
            : confirmed +
              " " +
              ranges.map(([a, b]) => clock(a) + "–" + clock(b)).join(", ") +
              localeText(hass, ", sonst Prognose", ", otherwise forecast");
    return `${caption} · ${formatDay(hass, from, withYear)}, ${formatTime(hass, from)}–${endDay}${formatTime(hass, to)}${note ? " · " + note : ""}`;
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
