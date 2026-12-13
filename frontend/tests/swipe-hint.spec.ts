import { test, expect } from "@playwright/test";

async function enter(page: import("@playwright/test").Page) {
  await page.goto("/?demo=1");
  await page
    .getByRole("button", { name: "Начать без выбора", exact: true })
    .click();
  await expect(page.getByTestId("game-card")).toBeVisible();
}

test("first-visit hint allows a real swipe and stays dismissed after reload", async ({
  page,
}) => {
  await enter(page);
  const hint = page.getByRole("complementary", { name: "Как выбирать игры" });
  await expect(hint).toBeVisible();
  const dimmer = page.locator(".swipe-hint-dimmer");
  await expect(dimmer).toBeVisible();
  expect(await dimmer.boundingBox()).toEqual({ x: 0, y: 0, width: 1440, height: 1000 });
  const card = page.getByTestId("game-card");
  const title = await card.getAttribute("aria-label");
  const box = await card.boundingBox();
  if (!box) throw new Error("Missing card");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3);
  await page.mouse.down();
  await expect(hint).toHaveCount(0);
  await expect(dimmer).toHaveCount(0);
  await page.mouse.move(box.x + box.width / 2 + 220, box.y + box.height * 0.3, {
    steps: 12,
  });
  await page.mouse.up();
  await expect(card).not.toHaveAttribute("aria-label", title!);
  await expect(page.locator(".saved-stack-button .physical-card")).toHaveCount(
    1,
  );
  await page.reload();
  await expect(card).toBeVisible();
  await expect(hint).toHaveCount(0);
});

test("mobile reduced-motion hint opens the collection directly and can be skipped", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enter(page);
  const hint = page.getByRole("complementary", { name: "Как выбирать игры" });
  await expect(hint).toBeVisible();
  await expect
    .poll(() =>
      hint
        .locator(".swipe-hint-hand")
        .evaluate((el) => getComputedStyle(el).animationName),
    )
    .toBe("none");
  await hint
    .getByRole("button", { name: "Открыть колоду", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Твоя колода", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(hint).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem("next-game:swipe-hint:v1"));
  await page.reload();
  await expect(hint).toBeVisible();
  await hint.getByRole("button", { name: "Понятно", exact: true }).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("game-card")).toBeVisible();
  await expect(hint).toHaveCount(0);
});

