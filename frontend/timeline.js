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

class FraTimeline extends HTMLElement {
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
      current?.attributes.observed_periods?.length &&
      current.state !== "unavailable"
        ? current.attributes.observed_periods
        : (forecast?.attributes.observed_periods ??
          current?.attributes.observed_periods);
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
    this._observations = [];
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
      if (source.current)
        this._observations.push({ left, right, kind: source.kind });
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

  _segmentHtml(segment, showLabel, grouped = showLabel) {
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
    const markers = (this._observations ?? [])
      .map(({ left, right }) => {
        const from = Math.max(left, segment.start),
          to = Math.min(right, segment.end);
        if (from >= to) return "";
        const scale = 100 / (segment.end - segment.start);
        return `<i class="confirmed-mark" aria-hidden="true" style="left:${(from - segment.start) * scale}%;width:${(to - from) * scale}%"></i>`;
      })
      .join("");
    const element = grouped ? "span" : "button";
    const attrs = grouped
      ? 'aria-hidden="true"'
      : `type="button" aria-label="${escapeHtml(description)}"`;
    return `<${element} ${attrs} class="${classes.join(" ")}" style="flex: 0 0 ${segment.width.toFixed(3)}%;" data-start="${segment.start}" data-end="${segment.end}" data-kind="${interval.kind}" data-direction="${escapeHtml(interval.direction || "")}">${escapeHtml(label)}${markers}</${element}>`;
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
    const hours = (dayEnd - dayStart) / 3600000;
    const change =
      hours === 24
        ? ""
        : localeText(
            hass,
            `Zeitumstellung · Tag mit ${hours} Stunden`,
            `Clock change · ${hours}-hour day`,
          );
    const clock = (time) => {
      if (time === dayEnd && hass.locale?.time_format !== "12") return "24:00";
      return formatTime(hass, new Date(time));
    };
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
      ${change ? `<div>${change}</div>` : ""}
      </section>`;
    return {
      total,
      detail,
      date: change ? date + " · " + change : date,
      summary,
      change,
    };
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
        change,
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
      const ticks = [0, 6, 12, 18].map((hour) => {
        const tick = new Date(start);
        tick.setHours(hour);
        return { hour, left: (100 * (tick - start)) / (end - start) };
      });
      const grid = ticks
        .slice(1)
        .map(({ left }) => `<i style="left:${left}%"></i>`)
        .join("");
      const changed = end - start !== DAY_MS;
      if (change)
        rows.push(`<div class="clock-change">${label} · ${change}</div>`);
      if (i === 0 || changed || start - midnight(today, i - 1) !== DAY_MS) {
        const labels = ticks
          .map(
            ({ hour, left }) =>
              `<span style="left:${left}%">${String(hour).padStart(2, "0")}</span>`,
          )
          .join("");
        rows.push(
          `<div class="scale"><span class="inset"></span><span class="hours">${labels}</span><span class="amount">${totals ? localize(hass, "legendNoise") : ""}</span></div>`,
        );
      }
      // Use one keyboard target until the measured row fits every button.
      const grouped = segments.some(
        (seg) => (seg.width * (this._trackWidth ?? 160)) / 100 < 24,
      );
      const navigation = grouped
        ? ` data-track="${start}" role="group" tabindex="0" aria-label="${full} · ${localeText(hass, "Prognose mit Pfeiltasten erkunden", "Explore forecast with arrow keys")}"`
        : "";
      rows.push(`<div class="row${i === 0 ? " today" : ""}${weekend ? " weekend" : ""}">
        <button class="day" ${toggle}>${label}</button>
        <div class="track"${navigation}>${segments.map((seg) => this._segmentHtml(seg, false, grouped)).join("")}<span class="guides">${grid}</span>${marker}</div>
        <button class="amount" ${toggle}>${totals ? total : ""}<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 5l3 3 3-3" stroke="currentColor" fill="none" stroke-width="1.5"/></svg></button>
        </div>${detail}`);
    }
    return `<div class="days ${totals ? "" : "slim"}">${rows.join("")}</div>`;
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
      const dateLabel =
        days > 5
          ? new Date(from).toLocaleDateString(this._hass.locale?.language, {
              day: "numeric",
              month: "numeric",
            })
          : new Date(from).getDate() === 1 || i === 0
            ? new Date(from).toLocaleDateString(this._hass.locale?.language, {
                day: "numeric",
                month: "short",
              })
            : new Date(from).getDate();
      ticks.push(
        `<button data-day="${from}" aria-label="${dateLabel} · ${date}${summary ? " · " + summary : ""}" aria-controls="day-${from}" aria-expanded="${this._openDay === from}" style="flex:1 0 ${width}%">${dateLabel}</button>`,
      );
      details.push(detail);
    }
    return `<div class="compact-scroll"><div style="min-width:${days * 48}px"><div class="track bar" role="group" tabindex="0" aria-label="${localeText(this._hass, "Prognose mit Pfeiltasten erkunden", "Explore forecast with arrow keys")}">${segments.map((seg) => this._segmentHtml(seg, true)).join("")}${this._nowMarker(start, end, now)}</div><div class="ticks">${ticks.join("")}</div></div></div>${details.join("")}`;
  }
}
