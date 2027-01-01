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
  // Label both occurrences of a repeated local time, including half-hour
  // transitions. Derive the offset change from nearby instants.
  const hour = 3600000;
  const repeated = [-1, 1].some((sign) => {
    const delta =
      new Date(+date + sign * 2 * hour).getTimezoneOffset() -
      date.getTimezoneOffset();
    if (!delta || Math.sign(delta) !== sign) return false;
    const other = new Date(+date + delta * MINUTE_MS);
    return other.getTimezoneOffset() === date.getTimezoneOffset() + delta;
  });
  const label = date.toLocaleTimeString(language, options);
  if (!repeated) return label;
  const zone = new Intl.DateTimeFormat(language, { timeZoneName: "short" })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName");
  return label + " " + zone.value;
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
