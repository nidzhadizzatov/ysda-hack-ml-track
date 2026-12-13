import { test, expect, type Route } from "@playwright/test";

test("fireflies replace the loading frame and respect reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let catalog: Route | undefined;
  await page.route("**/api/catalog", (route) => {
    catalog = route;
  });
  await page.goto("/");
  const loader = page.getByRole("status", { name: "Собираем твою колоду" });
  await expect(loader).toBeVisible();
  await expect(loader.locator(".firefly-swarm i")).toHaveCount(16);
  await expect
    .poll(() =>
      loader
        .locator("i")
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
    )
    .toBe("none");
  await expect(page.locator(".card-placeholder")).toHaveCount(0);
  await page.screenshot({ path: "artifacts/firefly-loader.png" });
  await expect.poll(() => Boolean(catalog)).toBe(true);
  await catalog!.continue();
  await expect(
    page.getByRole("dialog", { name: "Выбор любимых жанров" }),
  ).toBeVisible();
});

test("the next card waits for its image and arrives with a decoded cover", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".modal-skip").click();
  const card = page.getByTestId("game-card");
  await expect(card).toBeVisible();
  const title = await card.getAttribute("aria-label");
  const held: Route[] = [];
  let blocking = true;
  await page.route("**/_next/image?**", (route) => {
    if (blocking && route.request().url().includes("%2Fcovers%2F"))
      held.push(route);
    else return route.continue();
  });
  await page.evaluate((title) => {
    const samples: boolean[] = [];
    (window as unknown as { coverSamples: boolean[] }).coverSamples = samples;
    const observer = new MutationObserver(() => {
      const card = document.querySelector('[data-testid="game-card"]');
      if (card && card.getAttribute("aria-label") !== title) {
        observer.disconnect();
        requestAnimationFrame(() => {
          const image = card.querySelector(
            ".game-cover-mark img",
          ) as HTMLImageElement;
          samples.push(Boolean(image?.complete && image.naturalWidth > 0));
        });
      }
    });
    observer.observe(document.querySelector(".active-card-area")!, {
      childList: true,
      subtree: true,
    });
  }, title);
  await page.getByTestId("skip-game").click();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await expect(card).toHaveAttribute("aria-label", title!);
  blocking = false;
  // Routing disables Chromium's HTTP cache. Restore normal browser caching
  // before releasing the delayed response, so the warmed resource can be reused.
  await page.unroute("**/_next/image?**");
  await expect(card).not.toHaveAttribute("aria-label", title!);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { coverSamples: boolean[] }).coverSamples,
      ),
    )
    .toEqual([true]);

  const next = await card.getAttribute("aria-label");
  await page.unroute("**/_next/image?**");
  await page.route("**/_next/image?**", (route) =>
    route.request().url().includes("%2Fcovers%2F")
      ? route.abort()
      : route.continue(),
  );
  await expect(page.getByTestId("skip-game")).toBeEnabled();
  await page.getByTestId("skip-game").click();
  await expect(card).not.toHaveAttribute("aria-label", next!);
  await expect(card.locator(".cover-missing")).toBeVisible();
  await expect(page.locator(".api-error")).toHaveCount(0);
});
