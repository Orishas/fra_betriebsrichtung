// Install Playwright and its Chromium browser, then run node tests/browser.mjs.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch(
  process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {},
);
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 940 },
      timezoneId: "Europe/Berlin",
      reducedMotion: "reduce",
      hasTouch: width < 800,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(pathToFileURL(process.cwd() + "/tests/preview.html").href);
    const card = page.locator("fra-betriebsrichtung-card");
    const snap = async (label) =>
      card.screenshot({
        animations: "disabled",
        ...(process.env.SHOTS
          ? { path: process.env.SHOTS + "/" + label + width + ".png" }
          : {}),
      });
    await page.addScriptTag({
      path: process.env.AXE || "node_modules/axe-core/axe.min.js",
    });
    const audit = async () => {
      const issues = await page.evaluate(async () =>
        (
          await axe.run(document.querySelector("fra-betriebsrichtung-card"), {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => [
          v.id,
          v.nodes.slice(0, 2).map((n) => n.target),
        ]),
      );
      assert.deepEqual(issues, []);
    };
    await audit();
    const light = await snap("light");
    await page.click("#theme");
    await audit();
    const dark = await snap("night");
    assert(!light.equals(dark));
    await page.click("#theme");
    const difference = await page.evaluate(
      async (images) => {
        const [first, second] = await Promise.all(
          images.map(async (data) => {
            const image = new Image();
            image.src = "data:image/png;base64," + data;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, image.width, image.height).data;
          }),
        );
        if (first.length !== second.length) return 1;
        let changed = 0;
        for (let i = 0; i < first.length; i++)
          if (Math.abs(first[i] - second[i]) > 8) changed++;
        return changed / first.length;
      },
      [light, await snap("again")].map((buffer) => buffer.toString("base64")),
    );
    assert(
      difference < 0.001,
      "Theme round trip changed the card: " + difference,
    );
    assert.equal(await card.locator(".row").count(), 5);
    assert.equal(await card.locator(".day").first().innerText(), "Heute");
    await card.locator(".day").first().press("Enter");
    assert.match(await card.locator(".periods").first().innerText(), /14:00/);
    await audit();
    await snap("detail");
    await card.evaluate((c) => {
      const attr =
        c._hass.states["sensor.fra_betriebsrichtung_forecast"].attributes;
      attr.verified_samples = 8;
      attr.matching_samples = 7;
      const cur =
        c._hass.states["sensor.fra_betriebsrichtung_current_direction"];
      cur.attributes.observed_periods = Array.from({ length: 6 }, (_, i) => ({
        start: new Date(2026, 6, 3 + i, 0).toISOString(),
        end: new Date(2026, 6, 3 + i, 6 + i * 3).toISOString(),
        direction: i % 2 ? "BR 07" : "BR 25",
      }));
      c.setConfig({ show_history: true });
    });
    await card.locator(".week summary").press("Enter");
    assert.equal(await card.locator(".week-row").count(), 7);
    assert.match(await card.locator(".quality").innerText(), /7\/8/);
    await audit();
    assert(
      await card
        .locator(".week-row .track .noise")
        .nth(1)
        .evaluate((el) => el.clientHeight > 0 && el.clientWidth > 0),
    );
    await snap("week");
    await card.evaluate((c) => c.setConfig({ show_history: true, days: 2 }));
    assert(
      await card
        .locator(".week summary")
        .evaluate((el) => el.matches(":focus") && el.parentNode.open),
    );
    await card.evaluate((c) => c.setConfig({ show_history: false }));
    await card.locator(".day").first().press("Enter");
    await card.locator(".track[data-track], button.seg").first().focus();
    await page.keyboard.press("ArrowRight");
    assert(await card.locator(".tooltip").isVisible());
    await page.keyboard.press("Escape");
    assert(!(await card.locator(".tooltip").isVisible()));
    await page.selectOption("#sample", { index: 1 });
    assert.match(await card.locator(".hero").innerText(), /Ostbetrieb/);
    await page.click("#theme");
    await snap("east");
    await card.locator(".day").first().click();
    const details = card.locator(".periods").first();
    assert.match(await details.innerText(), /Bestätigt/);
    assert.match(await details.innerText(), /Aus Prognose/);
    await audit();
    await snap("history");
    await card.locator(".day").first().click();
    await page.click("#layout");
    await audit();
    await snap("compact");
    await page.selectOption("#sample", { index: 5 });
    const phases = await card.locator(".phases").innerText();
    assert.match(phases, /Fluglärm möglich ab\s*11:00/);
    assert.match(phases, /Fluglärm prognostiziert ab\s*14:00/);
    assert.match(
      await card.locator(".footer").innerText(),
      /Quellenstand[\s\S]*Letzter erfolgreicher Abruf/,
    );
    await audit();
    await snap("transition");
    await card.evaluate((c) => {
      Object.assign(
        c._hass.states["sensor.fra_betriebsrichtung_forecast"].attributes,
        {
          current_source: "Umwelthaus",
          current_last_update: "09.07.2026 10:00",
          forecast_source: "betriebsrichtungsprognose.de",
          last_update: "09.07.2026 10:00",
        },
      );
      c._render();
    });
    const footer = card.locator(".footer");
    assert.match(
      await footer.innerText(),
      /Betrieb · Umwelthaus ·\s09.07.2026\s10:00/,
    );
    assert.match(
      await footer.innerText(),
      /Prognose · betriebsrichtungsprognose.de/,
    );
    assert.doesNotMatch(await footer.innerText(), /Quellenstand/);
    assert(await footer.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await audit();
    await snap("sources");
    await card.evaluate((c) => {
      c._hass.states[
        "sensor.fra_betriebsrichtung_forecast"
      ].attributes.forecast_last_update = "09.07.2026 10:15";
      c._render();
    });
    assert.match(
      await footer.innerText(),
      /Prognose · betriebsrichtungsprognose.de ·\s09.07.2026\s10:15/,
    );
    assert(await footer.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await audit();
    await snap("dated-sources");
    await card.evaluate((c) => {
      const attr =
        c._hass.states["sensor.fra_betriebsrichtung_forecast"].attributes;
      delete attr.current_last_update;
      delete attr.forecast_last_update;
      c._render();
    });
    assert.doesNotMatch(await footer.innerText(), /10:00|10:15|undefined|null/);
    await snap("undated");
    await card.evaluate((c) => {
      const attr =
        c._hass.states["sensor.fra_betriebsrichtung_forecast"].attributes;
      attr.forecast_source = "Umwelthaus";
      attr.forecast_last_update = "09.07.2026 10:15";
      c._render();
    });
    assert.match(
      await footer.innerText(),
      /Prognose · Umwelthaus ·\s09.07.2026\s10:15/,
    );
    assert.doesNotMatch(await footer.innerText(), /Betrieb ·|10:00/);
    await audit();
    await snap("provider");
    await page.selectOption("#sample", { index: 2 });
    assert.match(await card.locator(".footer").innerText(), /Ersatzquelle/);
    await page.selectOption("#sample", { index: 3 });
    assert(await card.locator(".stale").isVisible());
    await page.selectOption("#sample", { index: 4 });
    assert(await card.locator(".empty").isVisible());
    assert(!(await card.locator(".airfield").count()));
    await page.selectOption("#sample", { index: 0 });
    // A compact pointer selection becomes the keyboard navigation origin.
    const bar = card.locator(".track.bar");
    const last = bar.locator(".seg").last();
    if (width < 800) await last.tap();
    else await last.click();
    assert(await last.evaluate((el) => el.classList.contains("selected")));
    const selectedDescription = () =>
      card.evaluate((c) =>
        c._segmentDescription(c.shadowRoot.querySelector(".selected").dataset),
      );
    assert.equal(
      await card.locator(".tooltip").innerText(),
      await selectedDescription(),
    );
    await page.keyboard.press("ArrowLeft");
    assert(!(await last.evaluate((el) => el.classList.contains("selected"))));
    assert.equal(
      await card.locator(".tooltip").innerText(),
      await selectedDescription(),
    );

    // A refresh must preserve a keyboard selection and its accessible tooltip.
    await bar.focus();
    await page.keyboard.press("ArrowRight");
    const beforeRefresh = await selectedDescription();
    await card.evaluate((c) => {
      c._hass.states["sensor.fra_betriebsrichtung_forecast"].last_updated =
        new Date(Date.now() + 60000).toISOString();
      c._renderIfChanged();
    });
    assert.equal(await selectedDescription(), beforeRefresh);
    assert.equal(await card.locator(".tooltip").innerText(), beforeRefresh);
    assert(await bar.evaluate((el) => el.matches(":focus")));

    // Select the past side of the moving marker, then advance one minute.
    const past = bar.locator(".seg.past").last();
    // Leave the desktop pointer over a different segment during the redraw.
    if (width === 1440) await last.hover();
    await past.evaluate((el) => el.click());
    const pastStart = await past.getAttribute("data-start");
    await card.evaluate((c) => {
      const later = Date.now() + 60000;
      Date.now = () => later;
      c._renderIfChanged();
    });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    assert.equal(
      await bar
        .locator(".selected.past")
        .getAttribute("data-start", { timeout: 2000 }),
      pastStart,
    );

    // Ten days with only one hour of coverage on the final day.
    await card.evaluate((c) => {
      c.style.width = "270px";
      const today = new Date(Date.now());
      const at = (i, h = 0) =>
        new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() + i,
          h,
        ).toISOString();
      c._hass.states["sensor.fra_betriebsrichtung_forecast"].attributes.slots =
        Array.from({ length: 10 }, (_, i) => ({
          start: at(i),
          end: i === 9 ? at(9, 1) : at(i + 1),
          direction: i % 2 ? "BR 07" : "BR 25",
        }));
      c.setConfig({ layout: "compact", days: 10 });
    });
    const checkAlignment = () =>
      card.evaluate((c) => {
        const root = c.shadowRoot;
        const bounds = (el) => el.getBoundingClientRect();
        const bar = root.querySelector(".bar");
        const ticks = root.querySelector(".ticks");
        const controls = [...ticks.querySelectorAll("button")];
        return (
          controls.length === 10 &&
          Math.abs(bounds(bar).width - bounds(ticks).width) < 1 &&
          controls.every((button) => {
            const segment = bar.querySelector(
              '[data-start="' + button.dataset.day + '"]',
            );
            return (
              segment &&
              Math.abs(bounds(segment).x - bounds(button).x) < 1 &&
              bounds(button).width >= 24
            );
          })
        );
      });
    assert(await checkAlignment());
    await card.locator(".ticks button").last().focus();
    assert(
      await card.locator(".compact-scroll").evaluate((el) => el.scrollLeft > 0),
    );
    assert(await checkAlignment());
    assert.match(
      await card.locator(".quality").last().innerText(),
      /Prognose mit Lücken/,
    );
    assert.match(
      await card.locator(".ticks button").last().innerText(),
      /18.*7/,
    );
    await audit();
    await snap("ten-days");
    await page.keyboard.press("Shift+Tab");
    await card.locator(".track.bar").focus();
    for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    assert(await card.locator(".tooltip.visible").count());
    assert.equal(
      await card.locator(".tooltip").innerText(),
      await selectedDescription(),
    );
    await card.evaluate((c) => {
      c.style.width = "";
      delete c._hass.states[
        "binary_sensor.fra_betriebsrichtung_aircraft_noise"
      ];
      c.setConfig({ days: 3 });
    });
    assert.match(await card.locator(".empty").innerText(), /Lärmrichtung/);
    assert.equal(await card.locator(".prediction, .phases").count(), 0);
    await audit();
    await snap("neutral");
    await card.evaluate((c) => {
      c.style.width = "270px";
      c.setConfig({ days: 10 });
    });
    assert(
      await card
        .locator("ha-card")
        .evaluate((el) => el.clientWidth === el.scrollWidth),
    );
    await card.evaluate((c) => {
      c.style.width = "";
      const states = c._hass.states;
      const forecast = states["sensor.fra_betriebsrichtung_forecast"];
      const cur = states["sensor.fra_betriebsrichtung_current_direction"];
      forecast.attributes.noise_direction = "BR 07";
      forecast.attributes.observed_periods = [
        {
          start: new Date(2026, 6, 8, 2).toISOString(),
          end: new Date(2026, 6, 8, 9).toISOString(),
          direction: "BR 07",
        },
      ];
      forecast.attributes.source = "betriebsrichtungsprognose.de";
      cur.state = "unavailable";
      cur.attributes = {};
      c.setConfig({ show_history: true });
    });
    assert.equal(await card.locator(".week-row").count(), 7);
    assert.equal(await card.locator(".prediction, .badge").count(), 0);
    await card.locator(".week summary").click();
    await audit();
    assert.match(await card.locator("ha-card").innerText(), /Windmodell/);
    assert.match(await card.locator("ha-card").innerText(), /7 h · 29%/);
    await snap("fallback");
    await card.evaluate((c) =>
      c.setConfig({ include_current: false, show_history: true }),
    );
    assert.equal(await card.locator(".hero, .badge, .week").count(), 0);
    assert.ok(await card.locator(".row").count());
    await audit();
    await snap("forecast");
    for (const [month, day, length] of [
      [2, 29, 23],
      [9, 25, 25],
    ]) {
      await card.evaluate(
        (c, [month, day]) => {
          const local = (offset) => new Date(2026, month, day + offset);
          Date.now = () => +local(-1);
          const f = c._hass.states["sensor.fra_betriebsrichtung_forecast"];
          f.attributes.slots = [
            {
              start: local(-1).toISOString(),
              end: local(2).toISOString(),
              direction: "BR 07",
            },
          ];
          f.attributes.source = "Umwelthaus";
          c.setConfig({ days: 3, include_current: false, show_footer: false });
        },
        [month, day],
      );
      assert.equal(await card.locator(".scale").count(), 3);
      assert.match(
        await card.locator(".clock-change").innerText(),
        new RegExp(length + " Stunden"),
      );
      for (const row of await card.locator(".row").all()) {
        const delta = await row.evaluate((el) => {
          const track = el.querySelector(".track").getBoundingClientRect();
          const start = new Date(Number(el.querySelector(".day").dataset.day));
          const duration =
            (new Date(
              start.getFullYear(),
              start.getMonth(),
              start.getDate() + 1,
            ) -
              start) /
            3600000;
          const labels =
            el.previousElementSibling.querySelectorAll(".hours span");
          return Array.from(el.querySelectorAll(".guides i"), (tick, i) =>
            Math.max(
              Math.abs(
                tick.getBoundingClientRect().left -
                  track.left -
                  (track.width * (duration - 24 + 6 * (i + 1))) / duration,
              ),
              Math.abs(
                tick.getBoundingClientRect().left -
                  labels[i + 1].getBoundingClientRect().left,
              ),
            ),
          );
        });
        assert.equal(delta.length, 3);
        assert(
          delta.every((px) => px <= 1),
          JSON.stringify(delta),
        );
      }
      await audit();
      await snap("dst" + length + "-");
    }
    await card.evaluate((c) => {
      Date.now = () => +new Date(2026, 9, 25);
      const f = c._hass.states["sensor.fra_betriebsrichtung_forecast"];
      f.attributes.slots = [
        {
          start: "2026-10-25T02:30:00+02:00",
          end: "2026-10-25T02:30:00+01:00",
          direction: "BR 07",
        },
      ];
      c.setConfig({ days: 1, include_current: false, show_footer: false });
    });
    const repeated = card.locator(".row [data-track]");
    await repeated.focus();
    await page.keyboard.press("ArrowRight");
    const label = await card.locator(".tooltip").innerText();
    const zones = label.match(/02:30 (\S+)–02:30 (\S+)/);
    assert.ok(zones, label);
    assert.notEqual(zones[1], zones[2]);
    await card.evaluate((c) => c._render());
    assert.equal(await card.locator(".tooltip").innerText(), label);
    await snap("repeat-");
    await card.locator(".row .day").click();
    assert.ok((await card.locator(".periods").innerText()).includes(zones[0]));
    await snap("interval-");
    await audit();
    await card.evaluate((c) =>
      c.setConfig({
        days: 1,
        layout: "compact",
        include_current: false,
        show_footer: false,
      }),
    );
    await card.locator(".track.bar").focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await card.locator(".tooltip").innerText(), label);
    assert(
      (await card.locator(".tooltip").boundingBox()).y >=
        (await card.locator(".ticks").boundingBox()).y,
    );
    await audit();
    await snap("compact-repeat-");
    await card.evaluate((c) => {
      const at = (n) => +new Date(2026, 6, 9, 0, n);
      Date.now = () => at(216);
      c._hass.states["sensor.fra_betriebsrichtung_forecast"].attributes.slots =
        [
          {
            start: new Date(at(0)).toISOString(),
            end: new Date(at(1440)).toISOString(),
            direction: "BR 07",
          },
        ];
      c.setConfig({
        layout: "days",
        days: 1,
        include_current: false,
        show_footer: false,
      });
    });
    const rowTrack = card.locator(".row .track");
    if (width === 320) {
      await rowTrack.locator("span.seg").first().waitFor();
      await card.locator(".row .day").tap();
      assert.match(await card.locator(".periods").innerText(), /00:00–24:00/);
      await card.locator(".row .day").tap();
      await rowTrack.focus();
      await page.keyboard.press("ArrowLeft");
      await audit();
      await snap("narrow");
      await page.setViewportSize({ width: 390, height: 940 });
      await card.locator("button.seg.past:focus").waitFor();
      assert((await card.locator("button.seg.past").boundingBox()).width >= 24);
      await page.setViewportSize({ width: 320, height: 940 });
      await card.locator("[data-track]:focus .past.selected").waitFor();
      await audit();
    }
    const minMinutes = Math.ceil(
      (24 * 1440) / Math.floor((await rowTrack.boundingBox()).width),
    );
    for (const minute of [minMinutes - 1, 1440 - minMinutes]) {
      await card.evaluate((c, m) => {
        const at = (n) => +new Date(2026, 6, 9, 0, n);
        Date.now = () => at(m);
        const f = c._hass.states["sensor.fra_betriebsrichtung_forecast"];
        f.attributes.slots = [
          {
            start: new Date(at(0)).toISOString(),
            end: new Date(at(1440)).toISOString(),
            direction: "BR 07",
          },
        ];
        c.setConfig({
          layout: "days",
          days: 1,
          include_current: false,
          show_footer: false,
        });
      }, minute);
      const row = card.locator(".row");
      await row
        .locator(minute === minMinutes - 1 ? "[data-track]" : "button.seg.past")
        .focus();
      if (minute === minMinutes - 1) await page.keyboard.press("ArrowLeft");
      await card.evaluate((c) => {
        const next = Date.now() + 60000;
        Date.now = () => next;
        c._renderIfChanged();
      });
      const chosen =
        minute === minMinutes - 1
          ? "button.seg.past:focus"
          : "[data-track]:focus .seg.past.selected";
      assert.equal(await row.locator(chosen).count(), 1);
      assert(await card.locator(".tooltip").isVisible());
      if (width === 1440) {
        const keyboardLabel = await card.locator(".tooltip").innerText();
        await row.locator(".seg:not(.past)").hover();
        await page.mouse.move(1, 1);
        assert(await card.locator(".tooltip").isVisible());
        assert.equal(await card.locator(".tooltip").innerText(), keyboardLabel);
      }
      await snap("focus" + minute + "-");
      await page.keyboard.press("ArrowRight");
      assert.equal(
        await row.locator(".seg:not(.past):is(:focus,.selected)").count(),
        1,
      );
      await audit();
    }
    if (width === 320) {
      await card.evaluate((c) => {
        const at = (n) => new Date(2026, 6, 9, 0, n).toISOString();
        Date.now = () => Date.parse(at(180));
        const f = c._hass.states["sensor.fra_betriebsrichtung_forecast"];
        f.attributes.slots = [
          { start: at(0), end: at(216), direction: "BR 07" },
          { start: at(216), end: at(221), direction: "BR 25" },
          { start: at(221), end: at(1440), direction: "BR 07" },
        ];
        c.setConfig({
          layout: "days",
          days: 1,
          include_current: false,
          show_footer: false,
        });
      });
      await card.locator(".row .day").tap();
      assert.match(await card.locator(".periods").innerText(), /03:36–03:41/);
      await audit();
    }
    assert.deepEqual(errors, []);
    console.log(width, "ok");
    await page.close();
  }
} finally {
  await browser.close();
}
