import { test, expect, type Page } from "@playwright/test";

async function enter(page: Page) {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Начать без выбора", exact: true })
    .click();
  await expect(page.getByTestId("game-card")).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Выбор любимых жанров" }),
  ).toBeHidden();
  await page.getByTestId("game-card").click({ trial: true });
}

test("save, collection and active card survive a reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await enter(page);
  await page.getByTestId("save-game").click();
  await expect(page.getByTestId("game-card")).not.toHaveAttribute(
    "aria-label",
    "Хранитель кристаллов",
  );
  const next = await page.getByTestId("game-card").getAttribute("aria-label");
  await page.reload();
  await expect(page.getByTestId("game-card")).toHaveAttribute(
    "aria-label",
    next!,
  );
  await page
    .getByRole("button", { name: "Твоя колода 1", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Хранитель кристаллов" }),
  ).toBeVisible();
  await expect(page.locator(".collection-card")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("keyboard rejects without repeats and reset clears saved state", async ({
  page,
}) => {
  await enter(page);
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    await expect(page.getByTestId("skip-game")).toBeEnabled();
    seen.push(
      (await page.getByTestId("game-card").getAttribute("aria-label"))!,
    );
    await page.locator("h1").click();
    await page.keyboard.press("ArrowLeft");
    if (i < 5)
      await expect(page.getByTestId("game-card")).not.toHaveAttribute(
        "aria-label",
        seen[i],
      );
  }
  expect(new Set(seen).size).toBe(6);
  await expect(
    page.getByRole("heading", { name: "Все карты открыты" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Начать заново", exact: true })
    .click();
  await page.getByRole("button", { name: "Сбросить и начать заново" }).click();
  await page.getByRole("button", { name: "Начать без выбора" }).click();
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("next-game:profile:v1")!),
  );
  expect(state.answers).toEqual({});
  expect(
    state.events.filter((e: { type: string }) => e.type === "feedback"),
  ).toHaveLength(0);
});

test("mouse drag to the right saves a card once", async ({ page }) => {
  await enter(page);
  const box = await page.getByTestId("game-card").boundingBox();
  if (!box) throw new Error("Card not rendered");
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 220, box.y + 105, {
    steps: 16,
  });
  await page.mouse.up();
  await expect(page.locator(".personal-deck-label")).toContainText("1");
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("next-game:profile:v1")!),
  );
  expect(
    state.events.filter((e: { type: string }) => e.type === "feedback"),
  ).toHaveLength(1);
});

test("genre settings preserve answers and persist reduced motion", async ({
  page,
}) => {
  await enter(page);
  await page.getByTestId("save-game").click();
  await page.getByRole("button", { name: "Открыть настройки" }).click();
  await page.getByRole("button", { name: "Гонки", exact: true }).click();
  await page.getByRole("switch", { name: "Меньше движения" }).click();
  await page.getByRole("button", { name: "Сохранить предпочтения" }).click();
  await page.reload();
  await expect(page.locator(".app-shell")).toHaveClass(/reduced-motion/);
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("next-game:profile:v1")!),
  );
  expect(state.genres).toEqual(["racing"]);
  expect(state.answers.crystals).toBe(true);
});

test("desktop, laptop and mobile layouts keep controls usable", async ({
  page,
}) => {
  await enter(page);
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.getByTestId("save-game").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("save-game")).toBeVisible();
    await expect(page.getByTestId("skip-game")).toBeVisible();
    const sizes = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(sizes.width).toBeLessThanOrEqual(sizes.viewport);
    if (viewport.width >= 1000) {
      const card = await page.getByTestId("game-card").boundingBox();
      const controls = await page.locator(".decision-controls").boundingBox();
      expect(card).not.toBeNull();
      expect(controls).not.toBeNull();
      expect(controls!.y).toBeGreaterThanOrEqual(card!.y + card!.height - 2);
    }
  }
});

test("launch fixture explains preview rather than opening an unrelated game", async ({
  page,
}) => {
  await enter(page);
  await page.getByTestId("play-game").click();
  await expect(
    page.getByText("ДЕМОНСТРАЦИОННАЯ ИГРА", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Вернуться к подбору" }).click();
  await expect(page.getByTestId("game-card")).toHaveAttribute(
    "aria-label",
    "Хранитель кристаллов",
  );
});

test("initial genres affect the first card and keyboard works after a button click", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Гонки", exact: true }).click();
  await page.getByRole("button", { name: "Раздать карты" }).click();
  await expect(page.getByTestId("game-card")).toHaveAttribute(
    "aria-label",
    "Пушистый экспресс",
  );
  await page.getByTestId("save-game").click();
  await expect(page.getByTestId("skip-game")).toBeEnabled();
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem("next-game:profile:v1")!,
          ).events.filter(
            (event: { type: string }) => event.type === "feedback",
          ).length,
      ),
    )
    .toBe(2);
});

test("new deck loses a physical card and official logos link to their sources", async ({
  page,
}) => {
  await enter(page);
  await expect(
    page.getByTestId("new-deck").locator(".physical-card"),
  ).toHaveCount(5);
  await expect(page.locator(".card-edge-effect")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Яндекс", exact: true }),
  ).toHaveAttribute("href", "https://ya.ru/");
  await expect(
    page.getByRole("link", { name: "Яндекс Игры", exact: true }),
  ).toHaveAttribute("href", "https://yandex.ru/games/");
  await page.getByTestId("save-game").click();
  await expect(
    page.getByTestId("new-deck").locator(".physical-card"),
  ).toHaveCount(4);
  await expect(page.locator(".saved-stack-button .physical-card")).toHaveCount(
    1,
  );
  await expect(page.getByTestId("skip-game")).toBeEnabled();
  await page.getByTestId("skip-game").click();
  await expect(
    page.getByTestId("new-deck").locator(".physical-card"),
  ).toHaveCount(3);
});

test("right drag lands on the saved pile before the next card is dealt", async ({
  page,
}) => {
  await enter(page);
  const target = await page.locator(".saved-stack-button").boundingBox();
  const card = page.getByTestId("game-card");
  const box = await card.boundingBox();
  if (!target || !box) throw new Error("Card or landing pile missing");
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 220, box.y + 105, {
    steps: 16,
  });
  await card.evaluate((element) => {
    const samples: { x: number; y: number; width: number }[] = [];
    (window as unknown as { landingSamples: typeof samples }).landingSamples =
      samples;
    const start = performance.now();
    function sample() {
      if (
        element.isConnected &&
        element.getAttribute("data-departing") === "true"
      ) {
        const r = element.getBoundingClientRect();
        samples.push({
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          width: r.width,
        });
      }
      if (performance.now() - start < 1100) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await page.mouse.up();
  await expect(page.locator(".saved-stack-button .physical-card")).toHaveCount(
    1,
  );
  await expect(page.getByTestId("skip-game")).toBeEnabled();
  const samples = await page.evaluate(
    () =>
      (
        window as unknown as {
          landingSamples: { x: number; y: number; width: number }[];
        }
      ).landingSamples,
  );
  expect(samples.length).toBeGreaterThan(5);
  const last = samples.at(-1)!;
  expect(Math.abs(last.x - target.x - target.width / 2)).toBeLessThan(25);
  expect(Math.abs(last.y - target.y - target.height / 2)).toBeLessThan(25);
  expect(Math.abs(last.width - target.width)).toBeLessThan(25);
  await expect(page.locator(".saved-stack-button .physical-card")).toHaveCount(
    1,
  );
});

test("dialogs contain focus, cancel genre edits and fit a narrow screen", async ({
  page,
}) => {
  await enter(page);
  const trigger = page.getByRole("button", { name: "Открыть настройки" });
  await trigger.click();
  const settings = page.getByRole("dialog", { name: "Настройки", exact: true });
  await settings.getByRole("button", { name: "Гонки", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(
    settings.getByRole("button", { name: "Гонки", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 320, height: 640 },
  ]) {
    await page.setViewportSize(viewport);
    await settings
      .getByRole("button", { name: "Сохранить предпочтения" })
      .scrollIntoViewIfNeeded();
    const rect = await settings.boundingBox();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(viewport.width);
    await expect(
      settings.getByRole("button", { name: "Сохранить предпочтения" }),
    ).toBeInViewport();
    await page.keyboard.press("Tab");
    expect(
      await settings.evaluate((node) => node.contains(document.activeElement)),
    ).toBe(true);
  }
  await settings.getByRole("button", { name: "Сбросить профиль" }).click();
  const reset = page.getByRole("dialog", { name: "Сброс профиля" });
  await expect(
    reset.getByRole("button", { name: "Оставить мою колоду" }),
  ).toBeFocused();
});
