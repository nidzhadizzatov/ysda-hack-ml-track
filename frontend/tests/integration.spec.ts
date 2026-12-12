import { test, expect } from "@playwright/test";
test.skip(
  !process.env.RUN_INTEGRATION_TESTS,
  "Requires Node API and Python model",
);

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
