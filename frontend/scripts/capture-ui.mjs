import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1568, height: 1003 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  const consoleErrors = [];
  const failed = [];
  const navigationAborts = [];
  page.on("requestfailed", (request) => {
    const item = { url: request.url(), error: request.failure()?.errorText };
    if (item.error === "net::ERR_ABORTED" && request.url().includes("_rsc="))
      navigationAborts.push(item);
    else failed.push(item);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.type() === "error")
      consoleErrors.push({
        text: message.text(),
        location: message.location(),
      });
  });
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push({ url: r.url(), status: r.status() });
  });
  await page.goto("http://127.0.0.1:3000/?demo=1", { timeout: 120000 });
  await page
    .getByRole("button", { name: "Начать без выбора", exact: true })
    .click();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({
    path: "artifacts/desktop-empty.png",
    fullPage: true,
  });
  // Visual fixture only: one saved cat card, current crystal card as in selected mock.
  await page.evaluate(() => {
    const key = "next-game:profile:v1";
    const p = JSON.parse(localStorage.getItem(key));
    p.answers = { cat: true };
    p.seen = ["cat", "crystals"];
    p.active = "crystals";
    p.events = [
      {
        id: "visual-feedback",
        type: "feedback",
        game_id: "cat",
        interested: true,
        at: "2026-12-12T10:00:00Z",
      },
    ];
    localStorage.setItem(key, JSON.stringify(p));
  });
  await page.reload();
  await page.getByTestId("game-card").waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) => img.decode().catch(() => {})),
    );
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: "artifacts/desktop.png", fullPage: true });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.screenshot({ path: "artifacts/laptop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "artifacts/mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1568, height: 1003 });
  await page.getByTestId("save-game").click();
  await page.waitForTimeout(140);
  await page.screenshot({ path: "artifacts/save-flight.png", fullPage: true });
  await page.waitForTimeout(170);
  await page.screenshot({ path: "artifacts/save-landing.png", fullPage: true });
  await writeFile(
    "artifacts/browser-errors.json",
    JSON.stringify(
      { errors, consoleErrors, failed, navigationAborts },
      null,
      2,
    ),
  );
  process.stdout.write(JSON.stringify({ errors, consoleErrors, failed }));
} finally {
  await browser.close();
}
