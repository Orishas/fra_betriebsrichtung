// Install Playwright and its Chromium browser, then run node tests/browser.mjs.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch(
  process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {},
);
try {
  for (const width of [390, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 940 },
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
    await card.locator(".day").first().press("Enter");
    await card.locator(".seg").first().focus();
    await page.keyboard.press("ArrowRight");
    assert(await card.locator(".tooltip").isVisible());
    await page.keyboard.press("Escape");
    assert(!(await card.locator(".tooltip").isVisible()));
    await page.selectOption("#sample", { index: 1 });
    assert.match(await card.locator(".hero").innerText(), /Ostbetrieb/);
    await page.click("#theme");
    await snap("east");
    await page.click("#layout");
    await audit();
    await snap("compact");
    await page.selectOption("#sample", { index: 2 });
    assert.match(await card.locator(".footer").innerText(), /Ersatzquelle/);
    await page.selectOption("#sample", { index: 3 });
    assert(await card.locator(".stale").isVisible());
    await page.selectOption("#sample", { index: 4 });
    assert(await card.locator(".empty").isVisible());
    assert(!(await card.locator(".airfield").count()));
    await page.selectOption("#sample", { index: 0 });
    await card.evaluate((c) => {
      c.style.width = "270px";
      c.setConfig({ days: 10 });
    });
    assert(
      await card
        .locator("ha-card")
        .evaluate((el) => el.clientWidth === el.scrollWidth),
    );
    assert.deepEqual(errors, []);
    console.log(width, "ok");
    await page.close();
  }
} finally {
  await browser.close();
}
