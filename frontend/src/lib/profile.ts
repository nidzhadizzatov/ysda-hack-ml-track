import { GAMES, GENRES, type Genre } from "./catalog";

export type GameEvent = {
  id: string;
  type: "impression" | "feedback" | "launch";
  game_id: string;
  at: string;
  interested?: boolean;
  source?: "quiz" | "results";
};
export type Profile = {
  version: 1;
  revision?: number;
  id: string;
  genres: Genre[];
  answers: Record<string, boolean>;
  seen: string[];
  active: string | null;
  onboarded: boolean;
  events: GameEvent[];
  recommendation?: {
    game_id: string;
    score: number;
    reason: string;
    components: Record<string, number>;
    similar_ids?: string[];
    weights: Record<string, number>;
    training_pairs: number;
  };
  phase?: "quiz" | "results";
  questionLimit?: number;
  finalRecommendations?: NonNullable<Profile["recommendation"]>[];
};

export const STORAGE_KEY = "next-game:profile:v1";
export function freshProfile(): Profile {
  return {
    version: 1,
    id: crypto.randomUUID(),
    genres: [],
    answers: {},
    seen: [],
    active: null,
    onboarded: false,
    events: [],
  };
}

// A transparent genre-based preview adapter; the team's Python model will replace this.
export function nextCandidate(profile: Profile): string | null {
  const weights = Object.fromEntries(
    GENRES.map((g) => [g.id, profile.genres.includes(g.id) ? 2 : 0]),
  ) as Record<Genre, number>;
  for (const [id, liked] of Object.entries(profile.answers)) {
    GAMES.find((g) => g.id === id)?.genres.forEach((genre) => {
      weights[genre] += liked ? 1 : -0.5;
    });
  }
  return (
    GAMES.filter((g) => !profile.seen.includes(g.id))
      .map((game, order) => ({
        id: game.id,
        order,
        score: game.genres.reduce((sum, genre) => sum + weights[genre], 0),
      }))
      .sort((a, b) => b.score - a.score || a.order - b.order)[0]?.id ?? null
  );
}

export function addEvent(
  profile: Profile,
  type: GameEvent["type"],
  game_id: string,
  interested?: boolean,
): Profile {
  return {
    ...profile,
    events: [
      ...profile.events,
      {
        id: crypto.randomUUID(),
        type,
        game_id,
        at: new Date().toISOString(),
        ...(interested === undefined ? {} : { interested }),
      },
    ],
  };
}

export function selectNext(profile: Profile): Profile {
  if (profile.active) return profile;
  const id = nextCandidate(profile);
  if (!id) return profile;
  return addEvent(
    { ...profile, active: id, seen: [...profile.seen, id] },
    "impression",
    id,
  );
}

export function answer(profile: Profile, interested: boolean): Profile {
  if (!profile.active) return profile;
  return selectNext(
    addEvent(
      {
        ...profile,
        answers: { ...profile.answers, [profile.active]: interested },
        active: null,
      },
      "feedback",
      profile.active,
      interested,
    ),
  );
}

export function readProfile(): Profile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshProfile();
    const p = JSON.parse(raw) as Profile;
    const validIds = new Set(GAMES.map((g) => g.id));
    if (
      p.version !== 1 ||
      typeof p.id !== "string" ||
      !Array.isArray(p.genres) ||
      !Array.isArray(p.seen) ||
      !Array.isArray(p.events) ||
      !p.answers ||
      typeof p.answers !== "object" ||
      Array.isArray(p.answers) ||
      typeof p.onboarded !== "boolean"
    )
      return freshProfile();
    if (
      p.seen.some((id) => !validIds.has(id)) ||
      Object.entries(p.answers).some(
        ([id, value]) => !validIds.has(id) || typeof value !== "boolean",
      ) ||
      p.genres.some((id) => !GENRES.some((g) => g.id === id)) ||
      (p.active !== null && !validIds.has(p.active))
    )
      return freshProfile();
    return p;
  } catch {
    return freshProfile();
  }
}
