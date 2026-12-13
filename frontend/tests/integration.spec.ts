import { test, expect } from "@playwright/test";
test.skip(
  !process.env.RUN_INTEGRATION_TESTS,
  "Requires Node API and Python model",
);

test("catalog covers are served as JPEG and unknown files are rejected", async ({
  request,
}) => {
  const catalog = await (await request.get("/api/catalog")).json();
  expect(catalog.games.length).toBe(1557);
  expect(
    catalog.games.every((game: { image: string }) =>
      /^\/covers\/\d+\.jpg\?v=[a-f0-9]{12}$/.test(game.image),
    ),
  ).toBe(true);
  const response = await request.get(catalog.games[0].image);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/jpeg");
  expect(response.headers()["cache-control"]).toContain("max-age=");
  const bytes = await response.body();
  expect([...bytes.subarray(0, 2)]).toEqual([255, 216]);
  const optimized = await request.get(
    `/_next/image?url=${encodeURIComponent(catalog.games[0].image)}&w=128&q=85`,
  );
  expect(optimized.status()).toBe(200);
  expect(optimized.headers()["content-type"]).toMatch(/^image\//);
  expect((await request.get("/covers/not-an-image.jpg")).status()).toBe(404);
  expect((await request.get("/covers/999999999.jpg")).status()).toBe(404);
});

test("ten quiz answers produce five stable recommendations and allow saving a result", async ({
  page,
}) => {
  await page.goto("/");
  const onboarding = page.getByRole("dialog", { name: "Выбор любимых жанров" });
  await onboarding.getByRole("button", { name: "20 игр", exact: true }).click();
  await expect(
    onboarding.getByRole("button", { name: "20 игр", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await onboarding.getByRole("button", { name: "10 игр", exact: true }).click();
  await onboarding
    .getByRole("button", { name: "Начать без выбора", exact: true })
    .click();
  await expect(page.getByTestId("game-card")).toBeVisible();
  const id = await page.evaluate(() =>
    localStorage.getItem("next-game:remote-profile-id:v1"),
  );
  let state = await (
    await page.request.post("/api/session", { data: { profile_id: id } })
  ).json();
  expect(state.questionLimit).toBe(10);
  for (let i = 0; i < 9; i++) {
    const response = await page.request.post("/api/action", {
      data: {
        profile_id: id,
        event_id: crypto.randomUUID(),
        kind: "feedback",
        game_id: state.active,
        interested: false,
      },
    });
    expect(response.status()).toBe(200);
    state = await response.json();
  }
  await page.reload();
  await expect(page.locator(".quiz-progress")).toHaveText("Оценено 9 из 10");
  await page.getByTestId("save-game").click();
  await expect(
    page.getByRole("heading", { name: "Вот во что сыграть", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("game-card")).toHaveCount(0);
  await expect(page.locator(".result-card")).toHaveCount(5);
  const titles = await page.locator(".result-card h2").allTextContents();
  await page.locator(".result-save").first().click();
  await expect(page.locator(".result-save").first()).toHaveText(
    "В твоей колоде",
  );
  await expect(
    page.getByText("Учли 10 ответов. Выбери игру или сохрани на потом.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".result-card")).toHaveCount(5);
  expect(await page.locator(".result-card h2").allTextContents()).toEqual(
    titles,
  );
  await page
    .getByRole("button", { name: "Показать ещё игры", exact: true })
    .click();
  await expect(page.locator(".result-card")).toHaveCount(10);
  expect(
    (await page.locator(".result-card h2").allTextContents()).slice(0, 5),
  ).toEqual(titles);
  await page.reload();
  await expect(page.locator(".result-card")).toHaveCount(10);
  await page.getByRole("button", { name: /Уточнить ещё 10 играми/ }).click();
  await expect(page.getByTestId("game-card")).toBeVisible();
  await expect(page.locator(".quiz-progress")).toHaveText("Оценено 10 из 20");
});

test("real catalog, feedback, repeat visit, explanation and real launch URL", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("https://yandex.ru/games/app/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>Launch target</title>",
    }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "Начать без выбора", exact: true })
    .click();
  const card = page.getByTestId("game-card");
  await expect(card).toBeVisible();
  const title = await card.getAttribute("aria-label");
  const cover = card.locator(".game-cover-mark img");
  await expect(cover).toBeVisible();
  await expect
    .poll(() =>
      cover.evaluate(
        (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
      ),
    )
    .toBe(true);
  const imageURL = await cover.getAttribute("src");
  expect(imageURL).toContain("%2Fcovers%2F");
  await expect(
    page.getByRole("button", { name: "Почему эта игра", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Почему эта игра", exact: true })
    .click();
  const explanation = page.getByRole("dialog", { name: "Почему эта игра" });
  await explanation.getByText("Подробнее о расчёте").click();
  await expect(explanation.getByRole("table")).toBeVisible();
  await explanation.getByRole("button", { name: "Вернуться к игре" }).click();
  await page.getByTestId("save-game").click();
  await expect(page.locator(".saved-stack-button .physical-card")).toHaveCount(
    1,
  );
  await expect
    .poll(() =>
      page
        .locator(".saved-stack-button img")
        .evaluate(
          (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
        ),
    )
    .toBe(true);
  const savedURL = await page
    .locator(".saved-stack-button img")
    .getAttribute("src");
  expect(new URL(savedURL!, "http://localhost").searchParams.get("url")).toBe(
    new URL(imageURL!, "http://localhost").searchParams.get("url"),
  );
  await expect(card).not.toHaveAttribute("aria-label", title!);
  const next = await card.getAttribute("aria-label");
  await page.reload();
  await expect(card).toHaveAttribute("aria-label", next!);
  await page
    .getByRole("button", { name: "Твоя колода 1", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: title!, exact: true }),
  ).toBeVisible();
  const popupPromise = page.waitForEvent("popup");
  await page.locator(".collection-card .play-button").click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL(/https:\/\/yandex\.ru\/games\/app\/\d+/);
  await popup.close();
  const id = await page.evaluate(() =>
    localStorage.getItem("next-game:remote-profile-id:v1"),
  );
  await expect
    .poll(async () => {
      const r = await page.request.post("/api/session", {
        data: { profile_id: id },
      });
      return r
        .json()
        .then(
          (p) =>
            p.events.filter((e: { type: string }) => e.type === "launch")
              .length,
        );
    })
    .toBe(1);
  expect(errors).toEqual([]);
});

test("final picks explain themselves through saved games and appear on the taste map", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Гоночные игры", exact: true })
    .click();
  await page.getByRole("button", { name: "Раздать карты" }).click();
  await expect(page.getByTestId("game-card")).toBeVisible();
  const id = await page.evaluate(() =>
    localStorage.getItem("next-game:remote-profile-id:v1"),
  );
  let state = await (
    await page.request.post("/api/session", { data: { profile_id: id } })
  ).json();
  for (let i = 0; i < 10; i++) {
    const response = await page.request.post("/api/action", {
      data: {
        profile_id: id,
        event_id: crypto.randomUUID(),
        kind: "feedback",
        game_id: state.active,
        interested: i % 5 !== 4,
      },
    });
    state = await response.json();
  }
  // The final top is ranked without the diversity bonus used during the quiz.
  expect(state.phase).toBe("results");
  expect(
    state.finalRecommendations.every(
      (item: { components: Record<string, number> }) =>
        item.components["Разнообразие"] === 0,
    ),
  ).toBe(true);
  await page.reload();
  await page.locator(".tile-reason").first().click();
  const dialog = page.getByRole("dialog", { name: "Почему эта игра" });
  const similar = dialog.locator(".why-similar li");
  await expect(similar.first()).toBeVisible();
  const saved = await page.evaluate(
    async (ids) => {
      const { games } = await (await fetch("/api/catalog")).json();
      return games
        .filter((game: { id: string }) => ids.includes(game.id))
        .map((game: { title: string }) => game.title);
    },
    Object.entries(state.answers)
      .filter(([, liked]) => liked)
      .map(([game]) => game),
  );
  for (const title of await similar
    .locator("span:last-child")
    .allTextContents())
    expect(saved).toContain(title);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "На карте вкуса" }).click();
  const map = page.getByTestId("taste-map");
  await expect(map).toHaveAttribute("data-ready", "true");
  await expect(map).toHaveAttribute(
    "aria-label",
    "Карта 1557 игр. В колоде 8, пропущено 2, рекомендаций 5.",
  );
  // The canvas is really painted, not just mounted.
  await expect
    .poll(() =>
      map.evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas
          .getContext("2d")!
          .getImageData(0, 0, canvas.width, canvas.height);
        return data.filter((value, i) => i % 4 === 3 && value > 0).length;
      }),
    )
    .toBeGreaterThan(5000);
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1366, height: 900 },
    { width: 320, height: 640 },
  ]) {
    await page.setViewportSize(viewport);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport.width);
    await expect
      .poll(() =>
        map.evaluate(
          (canvas: HTMLCanvasElement) =>
            canvas.height ===
            Math.round(
              canvas.clientHeight * Math.min(devicePixelRatio || 1, 2),
            ),
        ),
      )
      .toBe(true);
  }
});

test("network failure preserves the card and retry records one response", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Начать без выбора", exact: true })
    .click();
  const card = page.getByTestId("game-card");
  await expect(card).toBeVisible();
  const title = await card.getAttribute("aria-label");
  await page.route("**/api/action", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: '{"error":"offline"}',
    }),
  );
  await page.getByTestId("skip-game").click();
  await expect(page.locator(".api-error")).toBeVisible();
  await expect(card).toHaveAttribute("aria-label", title!);
  await expect(page.locator(".saved-stack-button .physical-card")).toHaveCount(
    0,
  );
  await page.unroute("**/api/action");
  await page.getByTestId("skip-game").click();
  await expect(card).not.toHaveAttribute("aria-label", title!);
  const id = await page.evaluate(() =>
    localStorage.getItem("next-game:remote-profile-id:v1"),
  );
  const response = await page.request.post("/api/session", {
    data: { profile_id: id },
  });
  expect(
    (await response.json()).events.filter(
      (event: { type: string }) => event.type === "feedback",
    ),
  ).toHaveLength(1);
});
