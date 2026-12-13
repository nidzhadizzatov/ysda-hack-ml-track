import { test, expect, type Page } from "@playwright/test";

async function enter(page: Page) {
  await page.goto("/?demo=1");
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

test("adding to the pile preserves each earlier card's cover, title and layer", async ({
  page,
}) => {
  await enter(page);
  await page.getByTestId("save-game").click();
  const pile = page.locator(".saved-stack-button");
  const crystals = pile.locator('[data-game-id="crystals"]');
  await expect(crystals).toContainText("Хранитель кристаллов");
  const oldLayer = await crystals.elementHandle();
  const crystalImage = await crystals.locator("img").getAttribute("src");
  await expect(page.getByTestId("skip-game")).toBeEnabled();
  await expect(page.getByTestId("game-card")).toHaveAttribute(
    "aria-label",
    "Кот в походе",
  );
  await page.getByTestId("save-game").click();
  await expect(pile.locator(".physical-card")).toHaveCount(2);
  const cat = pile.locator('[data-game-id="cat"]');
  await expect(cat).toContainText("Кот в походе");
  await expect(cat).toHaveClass(/physical-top/);
  await expect(crystals).not.toHaveClass(/physical-top/);
  await expect(crystals).toContainText("Хранитель кристаллов");
  await expect(crystals.locator("img")).toHaveAttribute("src", crystalImage!);
  expect(await oldLayer!.evaluate((node) => node.isConnected)).toBe(true);
  const catImage = await cat.locator("img").getAttribute("src");
  expect(catImage).not.toBe(crystalImage);
  await page.reload();
  await expect(pile.locator(".physical-card")).toHaveCount(2);
  await expect(crystals.locator("img")).toHaveAttribute("src", crystalImage!);
  await expect(cat.locator("img")).toHaveAttribute("src", catImage!);
  await expect(cat).toHaveClass(/physical-top/);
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
  await page.goto("/?demo=1");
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

test("left throw dissolves continuously and never adds to the saved deck", async ({
  page,
}) => {
  await enter(page);
  const card = page.getByTestId("game-card");
  const title = await card.getAttribute("aria-label");
  const box = await card.boundingBox();
  if (!box) throw new Error("Missing card");
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 200, box.y + 100, {
    steps: 16,
  });
  await card.evaluate((element) => {
    const samples: { x: number; opacity: number; blur: string }[] = [];
    (window as unknown as { discardSamples: typeof samples }).discardSamples =
      samples;
    const start = performance.now();
    const sample = () => {
      if (
        element.isConnected &&
        element.getAttribute("data-departing") === "true"
      ) {
        const bounds = element.getBoundingClientRect();
        const style = getComputedStyle(element.parentElement!);
        samples.push({
          x: bounds.x + bounds.width / 2,
          opacity: Number(style.opacity),
          blur: style.filter,
        });
      }
      if (performance.now() - start < 1100) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.mouse.up();
  await expect(card).not.toHaveAttribute("aria-label", title!);
  await expect(page.getByTestId("skip-game")).toBeEnabled();
  const samples = await page.evaluate(
    () =>
      (
        window as unknown as {
          discardSamples: { x: number; opacity: number; blur: string }[];
        }
      ).discardSamples,
  );
  expect(samples.length).toBeGreaterThan(5);
  expect(samples[0].x - samples.at(-1)!.x).toBeGreaterThan(120);
  expect(samples[0].opacity).toBeGreaterThan(0.8);
  expect(samples.at(-1)!.opacity).toBeLessThan(0.08);
  expect(
    samples.some((sample) => parseFloat(sample.blur.replace("blur(", "")) > 2),
  ).toBe(true);
  expect(
    Math.max(
      ...samples.slice(1).map((sample, index) => sample.x - samples[index].x),
    ),
  ).toBeLessThan(20);
  await expect(page.locator(".saved-stack-button .physical-card")).toHaveCount(
    0,
  );
  const feedback = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("next-game:profile:v1")!).events.filter(
      (event: { type: string }) => event.type === "feedback",
    ),
  );
  expect(feedback).toHaveLength(1);
  expect(feedback[0].interested).toBe(false);
});

test("player name and avatar persist, cancel discards edits, and mobile header fits", async ({
  page,
}) => {
  await enter(page);
  await page
    .getByRole("button", { name: "Открыть профиль: Игрок", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Профиль игрока" });
  await dialog.getByLabel("Имя игрока").fill("Ниджад");
  await dialog
    .getByRole("button", { name: "Аватар: Космонавт", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Фон: Лавандовый", exact: true })
    .click();
  await expect(dialog.locator(".avatar-option")).toHaveCount(4);
  await expect
    .poll(() =>
      dialog
        .locator(".avatar-option img")
        .evaluateAll((images) =>
          images.every(
            (image) =>
              (image as HTMLImageElement).complete &&
              (image as HTMLImageElement).naturalWidth > 0,
          ),
        ),
    )
    .toBe(true);
  await dialog
    .getByRole("button", { name: "Сохранить профиль", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await page.reload();
  const trigger = page.getByRole("button", {
    name: "Открыть профиль: Ниджад",
    exact: true,
  });
  await expect(trigger).toBeVisible();
  await expect(trigger.locator("img")).toHaveAttribute("src", /astronaut/);
  await expect(trigger.locator(".player-avatar")).toHaveCSS(
    "background-color",
    "rgb(228, 230, 247)",
  );
  await trigger.click();
  await dialog.getByLabel("Имя игрока").fill("Другое имя");
  await dialog
    .getByRole("button", { name: "Аватар: Робот", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Фон: Розовый", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(dialog.getByLabel("Имя игрока")).toHaveValue("Ниджад");
  await expect(
    dialog.getByRole("button", { name: "Аватар: Космонавт", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.getByRole("button", { name: "Фон: Лавандовый", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog.getByLabel("Имя игрока").fill("   ");
  await dialog
    .getByRole("button", { name: "Сохранить профиль", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toHaveText("Введи имя игрока");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(trigger).toBeInViewport();
  const brand = await page.locator(".sidebar-brands").boundingBox();
  const actions = await page.locator(".header-actions").boundingBox();
  expect(brand!.x + brand!.width).toBeLessThanOrEqual(actions!.x + 1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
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
