"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useSpring,
  useIsPresent,
  usePresenceData,
  useTransform,
} from "motion/react";
import { Button, Icon, Provider, Switch } from "@gravity-ui/uikit";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowRotateLeft,
  Check,
  CircleInfo,
  Gear,
  Heart,
  Flame,
  Layers,
  PlayFill,
  Sliders,
  Puzzle,
  SparklesFill,
  Xmark,
} from "@gravity-ui/icons";
import {
  GAMES,
  GENRES,
  findGame,
  genreTitle,
  type Game,
  type Genre,
} from "@/lib/catalog";
import {
  STORAGE_KEY,
  answer,
  freshProfile,
  readProfile,
  selectNext,
  type Profile,
} from "@/lib/profile";
import {
  MagicParticles,
  type ArrivalEffect,
  type DiscardEffect,
} from "./MagicParticles";
import { CardEdgeEffect } from "./CardEdgeEffect";
import { DeckStack } from "./DeckStack";
import { AppDialog } from "./AppDialog";
import { PlayerProfile } from "./PlayerProfile";
import { connectApi, apiAction } from "@/lib/api";

type Screen = "discover" | "collection";
type Flight = {
  x: number;
  y: number;
  save: boolean;
  fromX: number;
  fromY: number;
  landingScale: number;
};

function Cover({ game, className = "" }: { game: Game; className?: string }) {
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => setUnavailable(false), [game.image]);
  if (!game.image || unavailable)
    return (
      <span className={`cover-image cover-missing ${className}`}>
        <Icon data={Puzzle} size={64} />
        <span>Обложка пока недоступна</span>
      </span>
    );
  if (game.imageKind === "icon")
    return (
      <span className={`cover-image cover-game-icon ${className}`}>
        <Image
          className="game-cover-backdrop"
          src={game.image}
          fill
          sizes="(max-width:680px) 75vw, 410px"
          quality={85}
          alt=""
          draggable={false}
          onError={() => setUnavailable(true)}
        />
        <span className="game-cover-mark">
          <Image
            src={game.image}
            fill
            sizes="128px"
            quality={85}
            alt=""
            draggable={false}
            onError={() => setUnavailable(true)}
          />
        </span>
      </span>
    );
  return (
    <span className={`cover-image ${className}`}>
      <Image
        src={game.image}
        fill
        sizes="(max-width: 680px) 75vw, 410px"
        quality={85}
        alt=""
        draggable={false}
        onError={() => setUnavailable(true)}
      />
    </span>
  );
}

function GenrePicker({
  value,
  onChange,
}: {
  value: Genre[];
  onChange: (value: Genre[]) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const common = [
    "Головоломки",
    "Приключения",
    "Аркады",
    "Гоночные игры",
    "Стратегии",
    "Симуляторы",
    "Три в ряд",
    "Для двоих",
  ];
  const sorted = [...GENRES].sort(
    (a, b) =>
      (common.includes(a.id) ? common.indexOf(a.id) : 99) -
      (common.includes(b.id) ? common.indexOf(b.id) : 99),
  );
  const shown = expanded
    ? sorted
    : sorted.filter((genre, index) => index < 8 || value.includes(genre.id));
  return (
    <fieldset className="genre-fieldset">
      <legend>
        Любимые жанры <span>Можно несколько</span>
      </legend>
      <div className="genre-options">
        {shown.map((genre) => (
          <button
            key={genre.id}
            type="button"
            className={`genre-option ${value.includes(genre.id) ? "selected" : ""}`}
            aria-pressed={value.includes(genre.id)}
            onClick={() =>
              onChange(
                value.includes(genre.id)
                  ? value.filter((id) => id !== genre.id)
                  : [...value, genre.id],
              )
            }
          >
            {genre.title}
            <span className="genre-check" aria-hidden="true">
              <Icon data={Check} size={14} />
            </span>
          </button>
        ))}
      </div>
      {GENRES.length > 8 && (
        <button
          type="button"
          className="genres-more"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Свернуть жанры" : `Все жанры · ${GENRES.length}`}
        </button>
      )}
    </fieldset>
  );
}

function GameCard({
  game,
  busy,
  onAnswer,
  onLaunch,
  reduced,
}: {
  game: Game;
  busy: boolean;
  onAnswer: (save: boolean) => void;
  onLaunch: () => void;
  reduced: boolean;
}) {
  const x = useMotionValue(0);
  const tiltX = useSpring(0, { stiffness: 180, damping: 24 });
  const tiltY = useSpring(0, { stiffness: 180, damping: 24 });
  const present = useIsPresent();
  const departure = usePresenceData() as Flight | undefined;
  const rotate = useTransform(x, [-220, 0, 220], [-12, 0, 12]);
  const saveOpacity = useTransform(x, [25, 115], [0, 1]);
  const skipOpacity = useTransform(x, [-115, -25], [1, 0]);
  useEffect(() => {
    if (busy || reduced || !present) {
      tiltX.set(0);
      tiltY.set(0);
    }
    if (!present) {
      const stop = animate(x, departure?.save ? 0 : x.get(), {
        duration: 0.3,
        ease: "easeOut",
      });
      return () => stop.stop();
    }
  }, [present, x, busy, reduced, tiltX, tiltY, departure?.save]);
  return (
    <motion.article
      className="game-card"
      data-testid="game-card"
      data-departing={!present}
      aria-label={game.title}
      style={{
        x,
        rotate,
        rotateX: tiltX,
        rotateY: tiltY,
        transformPerspective: 1100,
      }}
      onPointerMove={(event) => {
        if (reduced || busy || event.pointerType !== "mouse" || event.buttons)
          return;
        const bounds = event.currentTarget.getBoundingClientRect();
        tiltX.set((0.5 - (event.clientY - bounds.top) / bounds.height) * 5);
        tiltY.set(((event.clientX - bounds.left) / bounds.width - 0.5) * 5);
      }}
      onPointerLeave={() => {
        tiltX.set(0);
        tiltY.set(0);
      }}
      onDragStart={() => {
        tiltX.set(0);
        tiltY.set(0);
      }}
      drag={busy ? false : "x"}
      dragMomentum={false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.8}
      onDragEnd={(_, info) => {
        if (Math.abs(info.offset.x) > 105 || Math.abs(info.velocity.x) > 650)
          onAnswer(info.offset.x > 0);
        else animate(x, 0, { type: "spring", stiffness: 280, damping: 26 });
      }}
      whileDrag={
        reduced ? { cursor: "grabbing" } : { cursor: "grabbing", scale: 1.015 }
      }
      whileHover={reduced || busy ? undefined : { y: -3 }}
      transition={{ type: "spring", stiffness: 240, damping: 28 }}
    >
      <div className="game-card-frame">
        <div className="card-art">
          <Cover game={game} />
          <div className="art-shade" />
        </div>
        <div className="card-copy">
          <h2 title={game.title}>{game.title}</h2>
          <div className="card-genres">
            {game.genres.map((genre) => (
              <span key={genre}>{genreTitle(genre)}</span>
            ))}
            {game.age && <span>{game.age}</span>}
          </div>
          <p>{game.description}</p>
          <button
            type="button"
            className="play-button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onLaunch}
            disabled={busy}
            data-testid="play-game"
          >
            <Icon data={PlayFill} size={22} />
            Играть
          </button>
        </div>
      </div>
      <CardEdgeEffect
        offset={x}
        reduced={reduced}
        departing={!present}
        discarding={!present && departure?.save === false}
      />
      <motion.div
        className="swipe-stamp save"
        style={{ opacity: saveOpacity }}
        aria-hidden="true"
      >
        <Icon data={Heart} size={25} /> В колоду
      </motion.div>
      <motion.div
        className="swipe-stamp skip"
        style={{ opacity: skipOpacity }}
        aria-hidden="true"
      >
        Пропустить
      </motion.div>
    </motion.article>
  );
}

export function GameApp() {
  return (
    <Provider theme="dark" lang="ru">
      <AppContent />
    </Provider>
  );
}

function AppContent() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [screen, setScreen] = useState<Screen>("discover");
  const [settings, setSettings] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [draftGenres, setDraftGenres] = useState<Genre[]>([]);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [launchGame, setLaunchGame] = useState<Game | null>(null);
  const [busy, setBusy] = useState(false);
  const [flight, setFlight] = useState<Flight>({
    x: 0,
    y: 0,
    save: false,
    fromX: -300,
    fromY: 160,
    landingScale: 0.45,
  });
  const [pendingSave, setPendingSave] = useState<string | null>(null);
  const deckScale = useMotionValue(1);
  const [discardEffect, setDiscardEffect] = useState<DiscardEffect | null>(
    null,
  );
  const [arrivalEffect, setArrivalEffect] = useState<ArrivalEffect | null>(
    null,
  );
  const [quiet, setQuiet] = useState(false);
  const [draftQuiet, setDraftQuiet] = useState(false);
  const [toast, setToast] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [apiError, setApiError] = useState("");
  const [demoMode, setDemoMode] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [explanationGame, setExplanationGame] = useState<Game | null>(null);
  const remoteMode = useRef(true);
  const preferenceLock = useRef(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [questionLimit, setQuestionLimit] = useState(10);
  const [resultBusy, setResultBusy] = useState<string | null>(null);
  const [systemReduced, setSystemReduced] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setSystemReduced(preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);
  const reduced = Boolean(systemReduced || quiet);
  const currentRef = useRef<Profile | null>(null);
  const busyRef = useRef(false);
  const cardAreaRef = useRef<HTMLDivElement>(null);
  const savedRef = useRef<HTMLButtonElement>(null);
  const newDeckRef = useRef<HTMLDivElement>(null);
  const arrivalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetCancelRef = useRef<HTMLButtonElement>(null);

  const update = useCallback((next: Profile) => {
    if (
      remoteMode.current &&
      currentRef.current?.id === next.id &&
      (next.revision ?? 0) < (currentRef.current.revision ?? 0)
    )
      return;
    for (const recommended of [
      ...(next.finalRecommendations ?? []),
      ...(next.recommendation ? [next.recommendation] : []),
    ]) {
      const game = findGame(recommended.game_id);
      if (game) {
        game.reason = recommended.reason;
        game.components = recommended.components;
      }
    }
    currentRef.current = next;
    setProfile(next);
    if (remoteMode.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    const demo = new URLSearchParams(location.search).get("demo") === "1";
    remoteMode.current = !demo;
    setDemoMode(demo);
    if (demo) {
      const stored = readProfile();
      update(selectNext(stored));
      setDraftGenres(stored.genres);
      setOnboarding(!stored.onboarded);
      setConnecting(false);
    } else {
      connectApi()
        .then((stored) => {
          if (disposed) return;
          update(stored);
          setDraftGenres(stored.genres);
          setQuestionLimit(stored.questionLimit ?? 10);
          setOnboarding(!stored.onboarded);
        })
        .catch((error) => {
          if (!disposed) setApiError(error.message);
        })
        .finally(() => {
          if (!disposed) setConnecting(false);
        });
    }
    try {
      setQuiet(localStorage.getItem("next-game:quiet") === "true");
    } catch {
      /* use system preference */
    }
    return () => {
      disposed = true;
      if (lockTimer.current) clearTimeout(lockTimer.current);
      if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
    };
  }, [update]);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 2600);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const completeArrival = useCallback(() => {
    if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
    setPendingSave(null);
    if (!reduced) {
      animate(deckScale, [1, 0.975, 1.025, 1], { duration: 0.42 });
      const target = savedRef.current?.getBoundingClientRect();
      if (target)
        setArrivalEffect({
          id: performance.now(),
          x: target.x + target.width / 2,
          y: target.y + target.height * 0.4,
        });
    }
    setToast("Игра добавлена в твою колоду");
  }, [reduced, deckScale]);

  const respond = useCallback(
    async (save: boolean) => {
      const p = currentRef.current;
      if (!p?.active || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      // The parent owns flight coordinates; the child owns the drag offset.
      const sourceElement =
        cardAreaRef.current?.querySelector<HTMLElement>(".card-motion");
      const source = sourceElement?.getBoundingClientRect();
      const target = savedRef.current?.getBoundingClientRect();
      const origin = newDeckRef.current?.getBoundingClientRect();
      setFlight({
        save,
        fromX:
          origin && source && origin.width
            ? origin.x + origin.width / 2 - source.x - source.width / 2
            : -150,
        fromY:
          origin && source && origin.width
            ? origin.y + origin.height / 2 - source.y - source.height / 2
            : 80,
        x:
          save && source && target
            ? target.x + target.width / 2 - source.x - source.width / 2
            : -Math.min(380, window.innerWidth * 0.65),
        y:
          save && source && target
            ? target.y + target.height / 2 - source.y - source.height / 2
            : 30,
        landingScale:
          target && sourceElement
            ? target.width / sourceElement.offsetWidth
            : 0.45,
      });
      let nextProfile: Profile;
      try {
        setApiError("");
        nextProfile = remoteMode.current
          ? await apiAction("feedback", { game_id: p.active, interested: save })
          : answer(p, save);
      } catch (error) {
        setApiError((error as Error).message);
        busyRef.current = false;
        setBusy(false);
        return;
      }
      if (save) setPendingSave(p.active);
      else if (!reduced && source)
        setDiscardEffect({
          id: performance.now(),
          x: source.x + source.width / 2,
          y: source.y + source.height / 2,
          height: source.height,
        });
      update(nextProfile);
      if (save)
        arrivalTimer.current = setTimeout(
          completeArrival,
          // Fallback when navigation removes the arena during a flight.
          reduced ? 180 : 800,
        );
      lockTimer.current = setTimeout(
        () => {
          busyRef.current = false;
          setBusy(false);
        },
        reduced ? 180 : 1200,
      );
    },
    [reduced, update, completeArrival],
  );

  const launch = useCallback(
    (game: Game) => {
      if (remoteMode.current && game.launchUrl) {
        window.open(game.launchUrl, "_blank", "noopener,noreferrer");
        void apiAction("launch", { game_id: game.id })
          .then(update)
          .catch((error) => setApiError(error.message));
        return;
      }
      setLaunchGame(game);
    },
    [update],
  );

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        screen !== "discover" ||
        settings ||
        onboarding ||
        launchGame ||
        resetConfirm ||
        explanationGame ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const target = event.target as HTMLElement;
      if (
        target.closest(
          'input,select,textarea,[contenteditable="true"],[role="dialog"]',
        )
      )
        return;
      if (event.key === "Enter" && target.closest("button,a")) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        respond(false);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        respond(true);
      }
      if (event.key === "Enter") {
        const game = findGame(currentRef.current?.active ?? null);
        if (game) {
          event.preventDefault();
          launch(game);
        }
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [
    screen,
    settings,
    onboarding,
    launchGame,
    resetConfirm,
    explanationGame,
    respond,
    launch,
  ]);

  const active = findGame(profile?.active ?? null);
  const favorites = GAMES.filter((game) => profile?.answers[game.id] === true);
  const deckFavorites = favorites
    .filter((game) => game.id !== pendingSave)
    .sort((a, b) => {
      const events = profile?.events ?? [];
      return (
        events.findLastIndex(
          (e) => e.game_id === a.id && e.type === "feedback",
        ) -
        events.findLastIndex((e) => e.game_id === b.id && e.type === "feedback")
      );
    });
  const remaining = profile ? GAMES.length - profile.seen.length : 0;
  const quizAnswered =
    profile?.events.filter(
      (event) => event.type === "feedback" && event.source !== "results",
    ).length ?? 0;
  const resultGames = (profile?.finalRecommendations ?? [])
    .map((item) => findGame(item.game_id))
    .filter((game): game is Game => Boolean(game));

  async function saveResult(game: Game) {
    if (resultBusy) return;
    setResultBusy(game.id);
    setApiError("");
    try {
      update(await apiAction("favorite", { game_id: game.id }));
      setToast("Игра добавлена в твою колоду");
    } catch (error) {
      setApiError((error as Error).message);
    } finally {
      setResultBusy(null);
    }
  }
  async function refineMore() {
    if (preferenceLock.current) return;
    preferenceLock.current = true;
    setSavingPreferences(true);
    setApiError("");
    try {
      update(await apiAction("continue"));
    } catch (error) {
      setApiError((error as Error).message);
    } finally {
      preferenceLock.current = false;
      setSavingPreferences(false);
    }
  }

  function openSettings() {
    setDraftGenres(profile?.genres ?? []);
    setDraftQuiet(quiet);
    setSettings(true);
  }
  async function applyGenres(firstVisit: boolean) {
    const p = currentRef.current;
    if (!p) return;
    if (preferenceLock.current) return;
    preferenceLock.current = true;
    setSavingPreferences(true);
    try {
      setApiError("");
      update(
        remoteMode.current
          ? await apiAction("genres", { genres: draftGenres })
          : { ...p, genres: draftGenres, onboarded: true },
      );
    } catch (error) {
      setApiError((error as Error).message);
      return;
    } finally {
      preferenceLock.current = false;
      setSavingPreferences(false);
    }
    setQuiet(draftQuiet);
    try {
      localStorage.setItem("next-game:quiet", String(draftQuiet));
    } catch {
      /* tab-only setting */
    }
    setSettings(false);
    setOnboarding(false);
    if (!firstVisit) setToast("Предпочтения обновлены");
  }
  async function finishOnboarding(skip: boolean) {
    const p = currentRef.current;
    if (!p) return;
    if (preferenceLock.current) return;
    preferenceLock.current = true;
    setSavingPreferences(true);
    // Onboarding runs before any answer; reselect first card using initial genres.
    try {
      setApiError("");
      update(
        remoteMode.current
          ? await apiAction("onboard", {
              genres: skip ? [] : draftGenres,
              question_limit: questionLimit,
            })
          : selectNext({
              ...p,
              genres: skip ? [] : draftGenres,
              onboarded: true,
              active: null,
              seen: [],
              events: [],
            }),
      );
    } catch (error) {
      setApiError((error as Error).message);
      return;
    } finally {
      preferenceLock.current = false;
      setSavingPreferences(false);
    }
    setOnboarding(false);
  }
  async function reset() {
    if (preferenceLock.current) return;
    preferenceLock.current = true;
    setSavingPreferences(true);
    let nextProfile: Profile;
    try {
      setApiError("");
      nextProfile = remoteMode.current
        ? await apiAction("reset")
        : selectNext(freshProfile());
    } catch (error) {
      setApiError((error as Error).message);
      return;
    } finally {
      preferenceLock.current = false;
      setSavingPreferences(false);
    }
    if (lockTimer.current) clearTimeout(lockTimer.current);
    if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
    setPendingSave(null);
    busyRef.current = false;
    setBusy(false);
    setLaunchGame(null);
    update(nextProfile);
    setQuestionLimit(nextProfile.questionLimit ?? 10);
    setResetConfirm(false);
    setSettings(false);
    setScreen("discover");
    setDraftGenres([]);
    setOnboarding(true);
    setToast("");
  }
  function exportEvents() {
    const blob = new Blob([JSON.stringify(profile?.events ?? [], null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "next-game-events.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div
      className={`app-shell ${reduced ? "reduced-motion" : ""} ${demoMode ? "" : "live-catalog"}`}
    >
      <a className="skip-link" href="#main">
        К содержимому
      </a>
      <aside className="sidebar">
        <div className="sidebar-brands" aria-label="Яндекс и Яндекс Игры">
          <a
            href="https://ya.ru/"
            target="_blank"
            rel="noreferrer"
            aria-label="Яндекс"
          >
            <img
              src="/brand/yandex-symbol.png"
              alt="Яндекс"
              width={54}
              height={54}
            />
          </a>
          <a
            href="https://yandex.ru/games/"
            target="_blank"
            rel="noreferrer"
            aria-label="Яндекс Игры"
          >
            <img
              src="/brand/games-symbol.png"
              alt="Яндекс Игры"
              width={64}
              height={54}
            />
          </a>
        </div>
        <nav className="primary-nav" aria-label="Основная навигация">
          <button
            className={`nav-item ${screen === "discover" ? "active" : ""}`}
            onClick={() => setScreen("discover")}
            aria-current={screen === "discover" ? "page" : undefined}
            aria-label="Подбор"
          >
            <Icon data={SparklesFill} size={22} />
            <span>Подбор</span>
          </button>
          <button
            className={`nav-item ${screen === "collection" ? "active" : ""}`}
            onClick={() => setScreen("collection")}
            aria-current={screen === "collection" ? "page" : undefined}
            aria-label={`Твоя колода ${favorites.length}`}
          >
            <Icon data={Flame} size={22} />
            <span>Твоя колода</span>
            {favorites.length > 0 && (
              <span className="nav-count">{favorites.length}</span>
            )}
          </button>
        </nav>
        <div className="sidebar-bottom">
          <button
            className="nav-item settings-nav"
            onClick={openSettings}
            aria-label="Открыть настройки"
          >
            <Icon data={Gear} size={22} />
            <span>Настройки</span>
          </button>
        </div>
      </aside>

      <main id="main" className="main-content">
        <header className="page-header">
          <button
            className="project-identity"
            onClick={() => setScreen("discover")}
            aria-label="Следующая игра — подбор"
          >
            <span>Проект хакатона Яндекс Игр</span>
            <strong>Следующая игра</strong>
          </button>
          <div className="header-actions">
            <button
              className="preferences-shortcut"
              onClick={openSettings}
              aria-label="Настроить свой вкус"
            >
              <Icon data={Sliders} size={20} />
              <span>Твой вкус</span>
            </button>
            <PlayerProfile reduced={reduced} />
          </div>
        </header>
        {storageError && (
          <div role="alert" className="storage-warning">
            Браузер не разрешил сохранить профиль. Предпочтения доступны только
            до закрытия страницы.
          </div>
        )}
        {apiError && (
          <div role="alert" className="api-error">
            {apiError}
            <button onClick={() => location.reload()}>
              Повторить подключение
            </button>
          </div>
        )}
        {screen === "discover" && profile?.phase === "results" && !busy ? (
          <section
            className="collection-view results-view"
            aria-label="Итоговые рекомендации"
          >
            <div className="collection-heading">
              <div>
                <div className="eyebrow">ТВОЯ ПОДБОРКА</div>
                <h1>Вот во что сыграть</h1>
                <p>
                  Учли {quizAnswered} ответов. Выбери игру или сохрани на потом.
                </p>
              </div>
              <button
                className="text-button"
                onClick={refineMore}
                disabled={
                  savingPreferences || Boolean(resultBusy) || remaining === 0
                }
              >
                Уточнить ещё 10 играми <Icon data={ArrowRight} size={16} />
              </button>
            </div>
            <div className="collection-grid results-grid">
              {resultGames.map((game) => (
                <motion.article
                  key={game.id}
                  className="collection-card result-card"
                  initial={reduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <Cover game={game} />
                  <div className="collection-copy">
                    <span className="collection-genre">
                      {game.genres.map(genreTitle).join(" · ")}
                    </span>
                    <h2>{game.title}</h2>
                    <p>{game.description}</p>
                    <button
                      className="play-button"
                      onClick={() => launch(game)}
                    >
                      <Icon data={PlayFill} size={18} />
                      Играть
                    </button>
                    <button
                      className="result-save"
                      onClick={() => saveResult(game)}
                      disabled={
                        Boolean(resultBusy) || profile.answers[game.id] === true
                      }
                      aria-label={`Добавить в колоду: ${game.title}`}
                    >
                      <Icon
                        data={profile.answers[game.id] === true ? Check : Heart}
                        size={18}
                      />
                      {profile.answers[game.id] === true
                        ? "В твоей колоде"
                        : "В колоду"}
                    </button>
                    <button
                      className="why-game"
                      onClick={() => setExplanationGame(game)}
                    >
                      <Icon data={CircleInfo} size={16} />
                      Почему эта игра
                    </button>
                  </div>
                </motion.article>
              ))}
            </div>
            {!resultGames.length && (
              <p>
                Все доступные игры уже просмотрены. Сохранённые игры ждут в
                твоей колоде.
              </p>
            )}
          </section>
        ) : screen === "discover" ? (
          <>
            <div className="page-heading">
              <h1>Во что сыграем?</h1>
              {!demoMode && profile?.onboarded && (
                <div className="quiz-progress" role="status">
                  Оценено <b>{quizAnswered}</b> из {profile.questionLimit ?? 10}
                </div>
              )}
            </div>
            <section className="arena" aria-label="Персональный подбор игр">
              <div className="stage-art">
                <Image
                  src="/assets/magic-stage.png"
                  fill
                  sizes="100vw"
                  quality={85}
                  priority
                  alt=""
                  draggable={false}
                />
              </div>
              <MagicParticles
                arrival={arrivalEffect}
                discard={discardEffect}
                reduced={reduced}
              />
              <div
                className={`new-deck-area ${remaining === 0 ? "depleted" : ""}`}
                aria-label={`Новые игры: ${remaining}`}
              >
                <div
                  className="new-stack"
                  ref={newDeckRef}
                  data-testid="new-deck"
                >
                  <DeckStack count={remaining} reduced={reduced} />
                </div>
                <span className="deck-label">
                  Новые игры
                  <span className="deck-small-count">{remaining}</span>
                </span>
              </div>
              <div
                className="active-card-area"
                ref={cardAreaRef}
                aria-busy={busy}
              >
                <AnimatePresence
                  mode="wait"
                  custom={flight}
                  onExitComplete={() => {
                    if (pendingSave) completeArrival();
                  }}
                >
                  {active ? (
                    <motion.div
                      className="card-motion"
                      key={active.id}
                      custom={flight}
                      initial={
                        reduced
                          ? { opacity: 0 }
                          : {
                              opacity: 0,
                              x: flight.fromX,
                              y: flight.fromY,
                              rotate: -24,
                              scale: 0.42,
                            }
                      }
                      animate={{
                        opacity: 1,
                        x: 0,
                        y: 0,
                        rotate: -4,
                        scale: 1,
                        filter: "blur(0px)",
                      }}
                      exit="leave"
                      variants={{
                        leave: (f: Flight) =>
                          reduced
                            ? { opacity: 0 }
                            : !f.save
                              ? {
                                  x: [0, f.x * 0.22, f.x * 0.7, f.x],
                                  y: [0, -20, -25, -12],
                                  scale: [1, 0.98, 0.85, 0.7],
                                  rotate: [-4, -10, -20, -24],
                                  opacity: [1, 0.95, 0.45, 0],
                                  filter: [
                                    "blur(0px)",
                                    "blur(0px)",
                                    "blur(2px)",
                                    "blur(7px)",
                                  ],
                                  transition: {
                                    duration: 0.6,
                                    times: [0, 0.25, 0.65, 1],
                                    ease: [0.22, 0.61, 0.36, 1],
                                  },
                                }
                              : {
                                  x: [0, f.x * 0.4, f.x],
                                  y: [0, f.save ? -55 : 5, f.y],
                                  scale: [
                                    1,
                                    0.84,
                                    f.save ? f.landingScale : 0.75,
                                  ],
                                  rotate: [
                                    -4,
                                    f.save ? -14 : -18,
                                    f.save ? 0 : -30,
                                  ],
                                  opacity: f.save ? [1, 1, 1] : [1, 1, 0],
                                  transition: {
                                    opacity: {
                                      duration: 0.56,
                                      times: [0, 0.85, 1],
                                      ease: "linear",
                                    },
                                  },
                                },
                      }}
                      transition={{
                        duration: reduced ? 0.12 : 0.56,
                        ease: [0.4, 0, 0.2, 1],
                      }}
                    >
                      <GameCard
                        game={active}
                        busy={busy}
                        onAnswer={respond}
                        onLaunch={() => launch(active)}
                        reduced={reduced}
                      />
                    </motion.div>
                  ) : profile?.onboarded && profile.phase !== "results" ? (
                    <motion.div
                      className="exhausted"
                      key="exhausted"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                      <span className="empty-emblem">
                        <Icon data={Check} size={36} />
                      </span>
                      <h2>Все карты открыты</h2>
                      <p>
                        {favorites.length
                          ? "Самое интересное уже в твоей колоде. Самое время поиграть."
                          : "Пока ничего не приглянулось? Попробуй начать с других жанров."}
                      </p>
                      <Button
                        size="xl"
                        view="action"
                        onClick={() =>
                          favorites.length
                            ? setScreen("collection")
                            : openSettings()
                        }
                      >
                        {favorites.length
                          ? "Открыть колоду"
                          : "Настроить подбор"}
                      </Button>
                      <button
                        className="text-button"
                        onClick={() => setResetConfirm(true)}
                      >
                        Начать заново
                      </button>
                    </motion.div>
                  ) : (
                    <div className="stage-loading" role="status">
                      {profile?.phase === "results"
                        ? "Готовим твою подборку…"
                        : "Раскладываем карты…"}
                    </div>
                  )}
                </AnimatePresence>
              </div>
              <div className="saved-deck-area">
                <motion.button
                  ref={savedRef}
                  className={`saved-stack-button ${deckFavorites.length ? "has-cards" : "empty"}`}
                  onClick={() => setScreen("collection")}
                  aria-label={`Открыть твою колоду: ${deckFavorites.length} игр`}
                  whileHover={reduced ? undefined : { y: -9, rotate: 2 }}
                  style={{ scale: deckScale }}
                  transition={{ duration: 0.5 }}
                >
                  <DeckStack cards={deckFavorites} reduced={reduced} personal />
                </motion.button>
                <div className="personal-deck-label">
                  Твоя колода <span>· {deckFavorites.length}</span>
                </div>
                <button
                  className="open-deck"
                  onClick={() => setScreen("collection")}
                >
                  Открыть <Icon data={ArrowRight} size={17} />
                </button>
              </div>
            </section>
            <div className="decision-controls" aria-label="Оценка игры">
              <button
                className="decision skip-decision"
                disabled={!active || busy}
                onClick={() => respond(false)}
                data-testid="skip-game"
              >
                <Icon data={Xmark} size={24} />
                <span>Пропустить</span>
                <kbd>←</kbd>
              </button>
              <button
                className="decision save-decision"
                disabled={!active || busy}
                onClick={() => respond(true)}
                data-testid="save-game"
              >
                <Icon data={Heart} size={23} />
                <span>В колоду</span>
                <kbd>→</kbd>
              </button>
            </div>
            <div className="stage-footer">
              <span className="gesture-hint">
                Карты можно перетаскивать мышью
              </span>
              <span className="fixture-note">
                {demoMode
                  ? "Демонстрационная подборка"
                  : connecting
                    ? "Подключаем рекомендации"
                    : "Каталог Яндекс Игр"}{" "}
                · {GAMES.length} игр
              </span>
              {active?.reason && (
                <button
                  className="why-game"
                  onClick={() => setExplanationGame(active)}
                >
                  <Icon data={CircleInfo} size={16} />
                  Почему эта игра
                </button>
              )}
            </div>
          </>
        ) : (
          <section className="collection-view">
            <div className="collection-heading">
              <div>
                <div className="eyebrow">ТВОИ МАЛЕНЬКИЕ ОТКРЫТИЯ</div>
                <h1>
                  Твоя колода<span className="heading-dot">.</span>
                </h1>
                <p>
                  {favorites.length
                    ? `${favorites.length} ${favorites.length === 1 ? "игра сохранена" : favorites.length < 5 ? "игры сохранены" : "игр сохранено"}. Выбирай, во что сыграть.`
                    : "Здесь будут игры, которые тебе понравились."}
                </p>
              </div>
              <button
                className="secondary-button"
                onClick={() => setScreen("discover")}
              >
                <Icon data={ArrowLeft} size={18} />К подбору
              </button>
            </div>
            {favorites.length ? (
              <div className="collection-grid">
                {favorites.map((game, i) => (
                  <motion.article
                    key={game.id}
                    className="collection-card"
                    initial={reduced ? false : { opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.05, 0.25) }}
                  >
                    <Cover game={game} />
                    <div className="collection-copy">
                      <span className="collection-genre">
                        {game.genres.map(genreTitle).join(" · ")}
                      </span>
                      <h2>{game.title}</h2>
                      <p>{game.description}</p>
                      <button
                        className="play-button"
                        onClick={() => launch(game)}
                      >
                        <Icon data={PlayFill} size={18} />
                        Играть
                      </button>
                    </div>
                  </motion.article>
                ))}
              </div>
            ) : (
              <div className="collection-empty">
                <Icon data={Layers} size={62} />
                <h2>У каждой колоды есть первая карта</h2>
                <p>Добавь игру кнопкой «В колоду» или свайпом вправо.</p>
                <Button
                  view="action"
                  size="xl"
                  onClick={() => setScreen("discover")}
                >
                  Найти свою игру
                </Button>
              </div>
            )}
          </section>
        )}
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            className="app-toast"
            role="status"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
          >
            <Icon data={Check} size={18} />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <AppDialog
        open={onboarding}
        onClose={() => finishOnboarding(true)}
        label="Выбор любимых жанров"
        closeLabel="Пропустить выбор жанров"
        reduced={reduced}
      >
        <div className="modal-kicker">Твоя подборка</div>
        <h2>Во что любишь играть?</h2>
        <p>
          Выбери жанры, а мы предложим первые игры. Потом подборку можно
          изменить.
        </p>
        <GenrePicker value={draftGenres} onChange={setDraftGenres} />
        {!demoMode && (
          <div className="question-picker">
            <span>Сколько игр оценим?</span>
            <div role="group" aria-label="Количество игр для подбора">
              {[10, 20].map((limit) => (
                <button
                  type="button"
                  key={limit}
                  aria-pressed={questionLimit === limit}
                  onClick={() => setQuestionLimit(limit)}
                >
                  {limit} игр
                </button>
              ))}
            </div>
            <small>После ответов покажем 5 рекомендаций.</small>
          </div>
        )}
        {apiError && (
          <p role="alert" className="request-error">
            {apiError}
          </p>
        )}
        <div className="dialog-footer stacked">
          <button
            className="modal-primary"
            disabled={savingPreferences}
            onClick={() => finishOnboarding(false)}
          >
            Раздать карты <Icon data={ArrowRight} size={19} />
          </button>
          <button className="modal-skip" onClick={() => finishOnboarding(true)}>
            Начать без выбора
          </button>
        </div>
      </AppDialog>

      <AppDialog
        open={settings}
        onClose={() => setSettings(false)}
        label="Настройки"
        closeLabel="Закрыть настройки"
        className="settings-modal"
        reduced={reduced}
      >
        <h2>Настройки подбора</h2>
        {apiError && (
          <p role="alert" className="request-error">
            {apiError}
          </p>
        )}
        <p>Выбери, что тебе нравится. Игры в твоей колоде сохранятся.</p>
        <GenrePicker value={draftGenres} onChange={setDraftGenres} />
        <div className="settings-row">
          <div>
            <strong>Меньше движения</strong>
            <span>Спокойные переходы без частиц</span>
          </div>
          <Switch
            checked={draftQuiet}
            onUpdate={setDraftQuiet}
            controlProps={{ "aria-label": "Меньше движения" }}
          />
        </div>
        <div className="settings-secondary">
          <button onClick={exportEvents}>
            <Icon data={ArrowDownToLine} size={16} />
            Журнал действий
          </button>
          <button
            className="reset-action"
            onClick={() => {
              setSettings(false);
              setResetConfirm(true);
            }}
          >
            <Icon data={ArrowRotateLeft} size={16} />
            Сбросить профиль
          </button>
        </div>
        <p className="privacy-note">
          Настройки и колода сохраняются в этом браузере.
        </p>
        <div className="dialog-footer">
          <button
            className="modal-secondary"
            onClick={() => setSettings(false)}
          >
            Отмена
          </button>
          <button
            className="modal-primary"
            disabled={savingPreferences}
            onClick={() => applyGenres(false)}
          >
            Сохранить предпочтения
          </button>
        </div>
      </AppDialog>

      <AppDialog
        open={resetConfirm}
        onClose={() => setResetConfirm(false)}
        label="Сброс профиля"
        className="compact-modal"
        reduced={reduced}
        initialFocus={resetCancelRef}
      >
        <h2>Начать сначала?</h2>
        {apiError && (
          <p role="alert" className="request-error">
            {apiError}
          </p>
        )}
        <p>
          Удалим твою колоду, выбранные жанры и историю действий. Восстановить
          их не получится.
        </p>
        <div className="dialog-footer stacked">
          <button
            className="modal-danger"
            disabled={savingPreferences}
            onClick={reset}
          >
            Сбросить и начать заново
          </button>
          <button
            className="modal-secondary"
            ref={resetCancelRef}
            onClick={() => setResetConfirm(false)}
          >
            Оставить мою колоду
          </button>
        </div>
      </AppDialog>

      <AppDialog
        open={Boolean(launchGame)}
        onClose={() => setLaunchGame(null)}
        label="Предпросмотр запуска"
        closeLabel="Закрыть предпросмотр"
        className="launch-modal"
        reduced={reduced}
      >
        {launchGame && (
          <>
            <Cover game={launchGame} className="launch-cover" />
            <div className="modal-kicker">
              <Icon data={CircleInfo} size={18} />
              ДЕМОНСТРАЦИОННАЯ ИГРА
            </div>
            <h2>{launchGame.title}</h2>
            <p>
              Это тестовая карточка для проверки интерфейса. Настоящие игры и
              ссылки запуска подключим вместе с каталогом команды.
            </p>
            <button
              className="modal-primary"
              onClick={() => setLaunchGame(null)}
            >
              Вернуться к подбору
            </button>
          </>
        )}
      </AppDialog>
      <AppDialog
        open={Boolean(explanationGame)}
        onClose={() => setExplanationGame(null)}
        label="Почему эта игра"
        reduced={reduced}
      >
        <h2>Почему эта игра</h2>
        <p className="explanation-title">{explanationGame?.title}</p>
        <p>{explanationGame?.reason}</p>
        <details className="score-details">
          <summary>Подробнее о расчёте</summary>
          <p>
            Вклад факторов в итоговую оценку. Это не вероятность того, что игра
            понравится.
          </p>
          <table>
            <thead>
              <tr>
                <th>Фактор</th>
                <th>Вклад</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(explanationGame?.components ?? {}).map(
                ([name, value]) => (
                  <tr key={name}>
                    <td>
                      {name === "Yandex quality"
                        ? "Оценка Яндекса"
                        : name === "Users quality"
                          ? "Оценки игроков"
                          : name}
                    </td>
                    <td>{value.toFixed(3)}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </details>
        <button
          className="modal-primary explanation-close"
          onClick={() => setExplanationGame(null)}
        >
          Вернуться к игре
        </button>
      </AppDialog>
    </div>
  );
}
