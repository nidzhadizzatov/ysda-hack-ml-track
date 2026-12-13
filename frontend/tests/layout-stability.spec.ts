import { test, expect } from "@playwright/test";
for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 1366, height: 768 },
  { width: 320, height: 640 },
]) {
  test(`stable dialog and genre geometry at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const dialog = page.getByRole("dialog", { name: "Выбор любимых жанров" });
    await expect(dialog).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const rect = async (locator: any) => {
      const b = await locator.boundingBox();
      if (!b) throw Error("Missing bounds");
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    };
    const before = await rect(dialog);
    const chips = dialog.locator(".genre-option");
    const boxes = await chips.evaluateAll((els) =>
      els.map((e) => {
        const b = e.getBoundingClientRect();
        return [b.x, b.y, b.width, b.height];
      }),
    );
    for (let i = 0; i < 3; i++) {
      await chips.nth(i).click();
      expect(await rect(dialog)).toEqual(before);
      expect(
        await chips.evaluateAll((els) =>
          els.map((e) => {
            const b = e.getBoundingClientRect();
            return [b.x, b.y, b.width, b.height];
          }),
        ),
      ).toEqual(boxes);
    }
    await expect(chips).toHaveCount(24);
    await page.screenshot({
      path: `artifacts/stable-genres-${viewport.width}.png`,
    });
    const last = chips.last();
    const lastBefore = await rect(last);
    await last.click();
    const lastAfter = await rect(last);
    expect(lastAfter.width).toBe(lastBefore.width);
    expect(lastAfter.height).toBe(lastBefore.height);
    expect(await rect(dialog)).toEqual(before);
    await dialog.getByRole("button", { name: "20 игр", exact: true }).click();
    expect(await rect(dialog)).toEqual(before);
    await dialog.locator(".modal-skip").click();
    await page.locator(".settings-nav").click();
    const settings = page.getByRole("dialog", {
      name: "Настройки",
      exact: true,
    });
    await expect(settings).toBeVisible();
    expect((await rect(settings)).width).toBe(before.width);
    await page.keyboard.press("Escape");
    await page.locator(".player-trigger").click();
    const profile = page.getByRole("dialog", { name: "Профиль игрока" });
    await expect(profile).toBeVisible();
    expect((await rect(profile)).width).toBe(before.width);
    await expect(
      profile.getByRole("button", { name: "Сохранить профиль", exact: true }),
    ).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({
      path: `artifacts/stable-profile-${viewport.width}.png`,
    });
    const profileBefore = await rect(profile);
    await profile.getByLabel("Имя игрока").fill("   ");
    await profile
      .getByRole("button", { name: "Сохранить профиль", exact: true })
      .click();
    expect(await rect(profile)).toEqual(profileBefore);
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Карта вкуса", exact: true })
      .click();
    await expect(page.getByTestId("taste-map")).toHaveAttribute(
      "data-ready",
      "true",
    );
    const select = page.locator(".map-genre .g-select-control");
    const selectBefore = await rect(select);
    await select.hover();
    await page.mouse.down();
    await page.waitForTimeout(150);
    expect(await rect(select)).toEqual(selectBefore);
    await page.mouse.up();
    await page.getByRole("option", { name: "Симуляторы", exact: true }).click();
    expect(await rect(select)).toEqual(selectBefore);
  });
}
