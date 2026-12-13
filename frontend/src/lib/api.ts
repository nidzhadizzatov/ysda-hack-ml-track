import { configureCatalog, type Game } from "./catalog";
import type { Profile } from "./profile";
import { prepareProfileCovers } from "./cover-ready";
const KEY = "next-game:remote-profile-id:v1";
let profileId: string | undefined;
let initializing: Promise<Profile> | undefined;
const UNAVAILABLE =
  "Не удалось загрузить рекомендации. Попробуй подключиться ещё раз.";
async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(35000),
  }).catch(() => {
    // The browser's own network errors are in English ("Failed to fetch").
    throw new Error(UNAVAILABLE);
  });
  if (!response.ok) throw new Error(UNAVAILABLE);
  return response.json();
}
export function connectApi(): Promise<Profile> {
  if (!initializing)
    initializing = connect().finally(() => {
      initializing = undefined;
    });
  return initializing;
}
async function connect(): Promise<Profile> {
  const catalog = await request<{
    games: Game[];
    genres: { id: string; title: string }[];
  }>("catalog");
  if (!Array.isArray(catalog.games) || !catalog.games.length)
    throw new Error("Каталог игр пока недоступен.");
  configureCatalog(catalog.games, catalog.genres);
  try {
    const saved = localStorage.getItem(KEY);
    profileId = saved && /^[a-fA-F0-9-]{36}$/.test(saved) ? saved : undefined;
  } catch {
    /* Server-issued ID stays in memory. */
  }
  const profile = await request<Profile>(
    "session",
    profileId ? { profile_id: profileId } : {},
  );
  profileId = profile.id;
  try {
    localStorage.setItem(KEY, profile.id);
  } catch {
    /* Browser persistence is unavailable. */
  }
  await prepareProfileCovers(profile);
  return profile;
}
export type TasteMapData = {
  ids: string[];
  points: [number, number][];
  /** The profile after the starting genres and after every answer. */
  trail: [number, number][];
  variance: [number, number];
  weights: { name: string; start: number; now: number }[];
};
export async function loadTasteMap(): Promise<TasteMapData> {
  if (!profileId) throw new Error("Профиль ещё загружается.");
  return request<TasteMapData>("map", { profile_id: profileId });
}
export async function apiAction(
  kind:
    | "onboard"
    | "genres"
    | "feedback"
    | "reset"
    | "launch"
    | "continue"
    | "more"
    | "favorite",
  data: Record<string, unknown> = {},
): Promise<Profile> {
  if (!profileId) throw new Error("Профиль ещё загружается.");
  const body = {
    profile_id: profileId,
    event_id: crypto.randomUUID(),
    kind,
    ...data,
  };
  // Reuse the event ID if the response was lost after the server committed it.
  let profile: Profile;
  try {
    profile = await request<Profile>("action", body);
  } catch {
    profile = await request<Profile>("action", body);
  }
  await prepareProfileCovers(profile);
  return profile;
}
