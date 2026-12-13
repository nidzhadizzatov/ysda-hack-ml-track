export type Genre = string;
export type Game = {
  id: string;
  title: string;
  description: string;
  genres: Genre[];
  image: string;
  imageKind?: "icon" | "cover";
  launchUrl?: string;
  age?: string;
  reason?: string;
  components?: Record<string, number>;
  similarIds?: string[];
  accent: "violet" | "gold";
};

export const GENRES: { id: Genre; title: string }[] = [
  { id: "puzzle", title: "Головоломки" },
  { id: "adventure", title: "Приключения" },
  { id: "arcade", title: "Аркады" },
  { id: "racing", title: "Гонки" },
];

// Clearly fictional fixtures for frontend review, not a real launch catalog.
export const GAMES: Game[] = [
  {
    id: "crystals",
    title: "Хранитель кристаллов",
    description: "Соединяйте кристаллы и открывайте тайны древнего сада.",
    genres: ["puzzle", "adventure"],
    image: "/assets/crystal-garden.png",
    accent: "violet",
  },
  {
    id: "cat",
    title: "Кот в походе",
    description:
      "Соберите рюкзак и отправьтесь навстречу маленьким большим приключениям.",
    genres: ["adventure", "arcade"],
    image: "/assets/cat-adventure.png",
    accent: "gold",
  },
  {
    id: "garden",
    title: "Секретный сад",
    description:
      "Разгадайте загадки забытого сада и верните ему волшебные краски.",
    genres: ["puzzle"],
    image: "/assets/crystal-garden.png",
    accent: "violet",
  },
  {
    id: "trail",
    title: "Лесная тропа",
    description:
      "Исследуйте солнечный лес, находите тайники и помогайте новым друзьям.",
    genres: ["adventure"],
    image: "/assets/cat-adventure.png",
    accent: "gold",
  },
  {
    id: "spark",
    title: "Поймай искру",
    description:
      "Ловите светящиеся кристаллы и собирайте длинные цепочки комбо.",
    genres: ["arcade", "puzzle"],
    image: "/assets/crystal-garden.png",
    accent: "violet",
  },
  {
    id: "run",
    title: "Пушистый экспресс",
    description:
      "Мчитесь по лесным дорожкам, обходите препятствия и собирайте звёзды.",
    genres: ["racing", "arcade"],
    image: "/assets/cat-adventure.png",
    accent: "gold",
  },
];

export function genreTitle(id: Genre) {
  return GENRES.find((g) => g.id === id)?.title ?? id;
}
export function findGame(id: string | null) {
  return GAMES.find((game) => game.id === id);
}

export function configureCatalog(
  games: Game[],
  genres: { id: string; title: string }[],
) {
  GAMES.splice(0, GAMES.length, ...games);
  GENRES.splice(0, GENRES.length, ...genres);
}
