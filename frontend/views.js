class FraViews extends FraTimeline {
  _forecastLabel(entities) {
    const hass = this._hass;
    const attrs = hass.states[entities.forecast]?.attributes;
    const source = attrs?.forecast_source ?? attrs?.source;
    const model = String(source).includes("betriebsrichtungsprognose.de");
    const validCurrent = ["BR 07", "BR 25"].includes(
      hass.states[entities.current]?.state,
    );
    if (!model && validCurrent) return "";
    const label = model
      ? localeText(hass, "Prognose aus dem Windmodell", "Wind model forecast")
      : localeText(hass, "Nur Prognose", "Forecast only");
    return `<div class="quality"><strong>${label}</strong></div>`;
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
    const mixed = noiseDirection && phaseAfter(timeline, "mixed", now);
    const possible =
      mixed && (!nextNoise || mixed.start < nextNoise.start) ? mixed : null;
    const nextQuiet = phaseAfter(timeline, "quiet", now);
    const phaseLine = (phase, label) =>
      phase
        ? `<div><span>${label}</span><b>${phaseText(hass, phase, now)} · ${phase.open ? "≥ " : ""}${formatDuration((phase.end - phase.start) / MINUTE_MS)}</b></div>`
        : "";
    return `<button type="button" class="hero" title="${escapeHtml(current.attributes.label || direction)}">
      ${valid ? "" : `<span class="mode">${localeText(hass, "Aktuelle Betriebsrichtung", "Current operation")}</span>`}
      <span class="state">${direction}</span>
      ${valid ? `<span class="mode">${mode}</span>${status ? `<span class="sub">${status}${duration}</span>` : ""}` : ""}
      ${valid && this._config.show_runway ? airfield(west, changed) : ""}
      </button>
      ${hasForecast ? this._forecastLabel(entities) : ""}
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
        this._config.show_phases && (possible || nextNoise || nextQuiet)
          ? `<div class="phases">
      ${[possible, nextNoise, nextQuiet]
        .filter(Boolean)
        .sort((a, b) => a.start - b.start)
        .map((phase) =>
          phase.kind === "mixed"
            ? `<div><span>${localeText(hass, "Fluglärm möglich ab", "Noise possible from")}</span><b>${phaseText(hass, phase, now)}</b></div>`
            : phaseLine(
                phase,
                phase.kind === "noise"
                  ? possible
                    ? localeText(
                        hass,
                        "Fluglärm prognostiziert ab",
                        "Noise forecast from",
                      )
                    : localeText(hass, "Nächster Fluglärm", "Next noise period")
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

  _historyHtml(now) {
    if (
      !this._config.show_history ||
      !this._config.include_current ||
      this._neutral
    )
      return "";
    const hass = this._hass;
    const today = startOfDay(new Date(now));
    if (!this._observations.some(({ right }) => right > midnight(today, -6))) {
      return `<div class="quality">${localeText(hass, "Keine bestätigten Daten für die letzten 7 Tage", "No confirmed data for the last 7 days")}</div>`;
    }
    const rows = [];
    for (let i = -6; i <= 0; i++) {
      const start = midnight(today, i),
        end = midnight(today, i + 1);
      const span = end - start;
      let noise = 0,
        covered = 0;
      for (const { left, right, kind } of this._observations) {
        const elapsed = Math.max(
          0,
          Math.min(right, end) - Math.max(left, start),
        );
        covered += elapsed;
        if (kind === "noise") noise += elapsed;
      }
      const day = new Date(start).toLocaleDateString(hass.locale?.language, {
        weekday: "short",
        day: "numeric",
      });
      const amount = covered ? formatDuration(noise / MINUTE_MS) : "–";
      const percent =
        covered >= span
          ? 100
          : Math.min(99, Math.round((100 * covered) / span));
      rows.push(
        `<div class="week-row"><span>${day}</span><div class="track" aria-hidden="true"><span class="noise" style="width:${(100 * noise) / span}%"></span><span class="quiet" style="width:${(100 * (covered - noise)) / span}%"></span></div><b>${amount} · ${percent}%</b></div>`,
      );
    }
    const open = this.shadowRoot.querySelector(".week")?.open;
    return `<details class="week" ${open ? "open" : ""}><summary>${localeText(hass, "Fluglärm · 7 Tage", "Aircraft noise · 7 days")}</summary><div class="week-caption">${localeText(hass, "Bestätigter Fluglärm · Abdeckung des Tages", "Confirmed noise · day coverage")}</div>${rows.join("")}</details>`;
  }

  _qualityHtml(entities, timeline, now) {
    if (!this._config.show_quality) return "";
    const hass = this._hass,
      forecast = hass.states[entities.forecast];
    const attr = forecast?.attributes ?? {};
    const count = Number(attr.verified_samples),
      matches = Number(attr.matching_samples);
    const active = timeline.find((t) => t.start <= now && now < t.end);
    const visibleEnd = midnight(startOfDay(new Date(now)), this._config.days);
    const last = timeline.at(-1)?.end;
    const partialDay = last && last < visibleEnd && +startOfDay(last) !== +last;
    const status =
      !forecast ||
      ["unavailable", "unknown"].includes(forecast.state) ||
      !timeline.some((t) => !t.current && t.end > now && t.kind !== "gap")
        ? localeText(hass, "Keine Zeitprognose", "No timed forecast")
        : !active || active.kind === "gap"
          ? localeText(hass, "Prognoselücke", "Forecast gap")
          : partialDay ||
              timeline.some(
                (t) => t.kind === "gap" && t.end > now && t.start < visibleEnd,
              )
            ? localeText(hass, "Prognose mit Lücken", "Gaps in forecast")
            : localeText(hass, "Prognose verfügbar", "Forecast available");
    const result =
      count > 0 &&
      Number.isInteger(count) &&
      Number.isInteger(matches) &&
      matches >= 0 &&
      matches <= count
        ? `<span>${localeText(hass, "Treffer in 7 Tagen", "7-day matches")} · ${matches}/${count} (${Math.round((matches * 100) / count)}%)</span>`
        : "";
    const marker = this._observations.some(
      ({ right }) => right > startOfDay(new Date(now)),
    )
      ? localeText(
          hass,
          " · Unterstrichen = bestätigt",
          " · Underline = confirmed",
        )
      : "";
    return `<div class="quality"><strong>${status}</strong>${marker}${result}</div>`;
  }

  _footerHtml(entities) {
    const hass = this._hass;
    const forecast = entities.forecast && hass.states[entities.forecast];
    if (!forecast) {
      return "";
    }
    const attr = forecast.attributes;
    const source = attr.forecast_source ?? attr.source;
    const lastUpdate = attr.forecast_source
      ? attr.forecast_last_update
      : attr.last_update;
    const success = parseDate(forecast.attributes.last_success);
    const updated = success ?? parseDate(forecast.last_updated);
    const stale = updated && Date.now() - updated.getTime() > 6 * 3600000;
    const parts = [];
    if (["unavailable", "unknown"].includes(forecast.state)) return "";
    if (attr.forecast_source) {
      const row = (label, provider, stamp) =>
        label +
        " · " +
        provider +
        (stamp
          ? " ·\u00a0" + String(stamp).replace(/ (\d\d:\d\d)$/, "\u00a0$1")
          : "");
      if (
        this._config.include_current &&
        attr.current_source &&
        (attr.current_source !== source || attr.current_last_update)
      )
        parts.push(
          row(
            localeText(hass, "Betrieb", "Operation"),
            attr.current_source,
            attr.current_last_update,
          ),
        );
      parts.push(
        row(localeText(hass, "Prognose", "Forecast"), source, lastUpdate),
      );
    } else {
      if (String(source).includes("betriebsrichtungsprognose.de"))
        parts.push(localeText(hass, "Ersatzquelle", "Fallback"));
      if (source) parts.push(String(source));
      if (lastUpdate)
        parts.push(
          localeText(hass, "Quellenstand ", "Published ") +
            String(lastUpdate).replace(/ (\d\d:\d\d)$/, "\u00a0$1"),
        );
    }
    if (updated) {
      const age = (Date.now() - updated) / MINUTE_MS;
      const label = success
        ? localeText(
            hass,
            "Letzter erfolgreicher Abruf",
            "Last successful fetch",
          )
        : localeText(hass, "HA-Stand", "HA state");
      parts.push(
        label +
          " " +
          (age < 1
            ? localeText(hass, "gerade eben", "just now")
            : localeText(hass, "vor ", "") +
              formatDuration(age) +
              localeText(hass, "", " ago")),
      );
    }
    if (!parts.length) {
      return "";
    }
    return `<div class="footer${stale ? " stale" : ""}">${
      stale ? `${localize(hass, "stale")} · ` : ""
    }${parts.map((part) => `<span>${escapeHtml(part)}</span>`).join("")}</div>`;
  }
}
