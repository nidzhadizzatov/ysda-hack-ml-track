import { getImageProps } from "next/image";
import { findGame, type Game } from "./catalog";
import type { Profile } from "./profile";

const ready = new Map<string, Promise<void>>();

/** Load the same responsive resource Cover will use, then decode before dealing. */
export function prepareCover(game: Game): Promise<void> {
  if (!game.image || typeof window === "undefined") return Promise.resolve();
  const sizes =
    game.imageKind === "icon" ? "128px" : "(max-width: 680px) 75vw, 410px";
  const key = `${game.image}:${sizes}:${window.innerWidth}:${window.devicePixelRatio}`;
  const cached = ready.get(key);
  if (cached) return cached;
  const promise = new Promise<void>((resolve) => {
    const img = new window.Image();
    const finish = (success: boolean) => {
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      if (!success) ready.delete(key);
      resolve();
    };
    // A missing image must never block the recommendation flow.
    const timer = setTimeout(() => finish(false), 2500);
    img.onload = () => {
      void img.decode().then(
        () => finish(true),
        () => finish(false),
      );
    };
    img.onerror = () => finish(false);
    const { props } = getImageProps({
      src: game.image,
      fill: true,
      sizes,
      quality: 85,
      alt: "",
    });
    img.sizes = sizes;
    img.srcset = props.srcSet ?? "";
    img.src = props.src;
  });
  ready.set(key, promise);
  if (ready.size > 96) ready.delete(ready.keys().next().value!);
  return promise;
}

export async function prepareProfileCovers(profile: Profile) {
  const results = profile.finalRecommendations ?? [];
  const ids = profile.active
    ? [profile.active]
    : [
        ...new Set(
          [...results.slice(0, 5), ...results.slice(-5)].map(
            (item) => item.game_id,
          ),
        ),
      ];
  await Promise.all(
    ids.map((id) => {
      const game = findGame(id);
      return game ? prepareCover(game) : undefined;
    }),
  );
}
