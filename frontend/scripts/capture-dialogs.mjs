import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
try {
  await page.goto("http://127.0.0.1:3000");
  const capture = async (name) => {
    await page.waitForTimeout(200);
    await page.getByRole("dialog").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `artifacts/${name}.png` });
  };
  await capture("dialog-onboarding");
  await page
    .getByRole("button", { name: "Начать без выбора", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Открыть настройки" }).click();
  await capture("dialog-settings");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("dialog-settings-mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Сбросить профиль" }).click();
  await capture("dialog-reset");
  await page.getByRole("button", { name: "Оставить мою колоду" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByTestId("play-game").click();
  await capture("dialog-game");
} finally {
  await browser.close();
}
