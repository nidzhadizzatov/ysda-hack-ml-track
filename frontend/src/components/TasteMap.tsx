"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon, Select } from "@gravity-ui/uikit";
import { PlayFill, Xmark } from "@gravity-ui/icons";
import { GENRES, findGame, genreTitle, type Game } from "@/lib/catalog";
import { loadTasteMap, type TasteMapData } from "@/lib/api";
import type { Profile } from "@/lib/profile";
import { GameIcon } from "./Cover";

// Shape carries the meaning too, so the map also reads without colour.
const COLOR = {
  surface: "#14101f",
  game: "rgba(190, 182, 212, 0.34)",
  genre: "#00b3a4",
  like: "#ffce00",
  skip: "#a49bbb",
  pick: "#8f63f0",
  profile: "#ffffff",
};
const NO_GENRE = "none";
const percent = new Intl.NumberFormat("ru-RU", {
  style: "percent",
  maximumFractionDigits: 0,
});

type Mark = { id: string; x: number; y: number };
type Placed = Mark & { game: Game; px: number; py: number };

/** The team's LivePCA chart on the site: same axes, profile path and weights. */
export function TasteMap({
  profile,
  reduced,
  onLaunch,
  onDiscover,
}: {
  profile: Profile;
  reduced: boolean;
  onLaunch: (game: Game) => void;
  onDiscover: () => void;
}) {
  const [data, setData] = useState<TasteMapData | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [genre, setGenre] = useState(profile.genres[0] ?? NO_GENRE);
  const [hovered, setHovered] = useState<Placed | null>(null);
  const [selected, setSelected] = useState<Placed | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const placed = useRef<Placed[]>([]);
  const drawn = useRef(false);
  const answers = Object.values(profile.answers);
  const likes = answers.filter(Boolean).length;
  const skips = answers.length - likes;
  const picks = useMemo(
    () => (profile.finalRecommendations ?? []).map((item) => item.game_id),
    [profile.finalRecommendations],
  );

  useEffect(() => {
    let disposed = false;
    setError("");
    loadTasteMap()
      .then((next) => !disposed && setData(next))
      .catch((reason: Error) => !disposed && setError(reason.message));
    return () => {
      disposed = true;
    };
  }, [profile.revision, attempt]);

  const marks = useMemo(
    () =>
      data?.ids.flatMap((id, i) => {
        const game = findGame(id);
        const [x, y] = data.points[i];
        return game ? [{ id, game, x, y }] : [];
      }) ?? [],
    [data],
  );

  const draw = useCallback(
    (progress: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx || !data) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (
        canvas.width !== Math.round(width * dpr) ||
        canvas.height !== Math.round(height * dpr)
      ) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // One unit has the same length on both axes, as in LivePCA.
      const xs = [...marks.map((m) => m.x), ...data.trail.map((t) => t[0])];
      const ys = [...marks.map((m) => m.y), ...data.trail.map((t) => t[1])];
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      const bottom = Math.min(...ys);
      const top = Math.max(...ys);
      const pad = 28;
      const scale = Math.min(
        (width - pad * 2) / (right - left),
        (height - pad * 2) / (top - bottom),
      );
      const px = (x: number) => width / 2 + (x - (left + right) / 2) * scale;
      const py = (y: number) => height / 2 - (y - (bottom + top) / 2) * scale;
      const points = marks.map((m) => ({ ...m, px: px(m.x), py: py(m.y) }));
      placed.current = points;
      const byId = new Map(points.map((point) => [point.id, point]));

      const dot = (
        x: number,
        y: number,
        r: number,
        color: string | CanvasGradient,
      ) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      };
      const inGenre = (game: Game) => game.genres.includes(genre);
      for (const p of points)
        if (!inGenre(p.game))
          dot(
            p.px,
            p.py,
            2.1,
            genre === NO_GENRE ? COLOR.game : "rgba(190, 182, 212, 0.19)",
          );
      for (const p of points)
        if (inGenre(p.game)) dot(p.px, p.py, 3.2, COLOR.genre);

      for (const [id, liked] of Object.entries(profile.answers)) {
        const p = byId.get(id);
        if (!p) continue;
        if (liked) {
          dot(p.px, p.py, 8, COLOR.surface);
          dot(p.px, p.py, 6, COLOR.like);
        } else {
          for (const [color, line] of [
            [COLOR.surface, 6],
            [COLOR.skip, 2.5],
          ] as const) {
            ctx.strokeStyle = color;
            ctx.lineWidth = line;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(p.px - 4.5, p.py - 4.5);
            ctx.lineTo(p.px + 4.5, p.py + 4.5);
            ctx.moveTo(p.px + 4.5, p.py - 4.5);
            ctx.lineTo(p.px - 4.5, p.py + 4.5);
            ctx.stroke();
          }
        }
      }

      // The path of the profile: from the starting genres to the last answer.
      const path = data.trail.map(([x, y]) => [px(x), py(y)]);
      const reach = progress * (path.length - 1);
      const last = Math.floor(reach);
      const head = path[last].map((v, axis) =>
        last + 1 < path.length
          ? v + (path[last + 1][axis] - v) * (reach - last)
          : v,
      );
      ctx.lineJoin = "round";
      for (const [color, line] of [
        [COLOR.surface, 6],
        [COLOR.profile, 2],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = line;
        ctx.beginPath();
        path
          .slice(0, last + 1)
          .forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.lineTo(head[0], head[1]);
        ctx.stroke();
      }
      dot(path[0][0], path[0][1], 5, COLOR.surface);
      dot(path[0][0], path[0][1], 3, COLOR.profile);

      // Numbered picks; close ones are moved apart with a leader line.
      const taken: number[][] = [head];
      ctx.font = `700 12px ${getComputedStyle(canvas).fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const badges: { label: string; spot: number[] }[] = [];
      picks.forEach((id, index) => {
        const p = byId.get(id);
        if (!p) return;
        // Keep a large result list readable; details remain available on hover/tap.
        if (index >= 5 && id !== hovered?.id && id !== selected?.id) {
          dot(p.px, p.py, 5, COLOR.surface);
          dot(p.px, p.py, 3.5, COLOR.pick);
          return;
        }
        let spot = [p.px, p.py];
        for (let step = 0; step < 72; step++) {
          if (step) {
            const angle = Math.PI / 4 + ((step - 1) % 8) * (Math.PI / 4);
            const radius = 20 + 18 * Math.floor((step - 1) / 8);
            spot = [
              p.px + Math.cos(angle) * radius,
              p.py + Math.sin(angle) * radius,
            ];
          }
          const inside =
            spot[0] > 14 &&
            spot[0] < width - 14 &&
            spot[1] > 14 &&
            spot[1] < height - 14;
          if (
            inside &&
            taken.every((t) => Math.hypot(spot[0] - t[0], spot[1] - t[1]) > 25)
          )
            break;
        }
        taken.push(spot);
        ctx.strokeStyle = COLOR.pick;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(spot[0], spot[1]);
        ctx.stroke();
        dot(p.px, p.py, 3.5, COLOR.pick);
        badges.push({ label: String(index + 1), spot });
      });
      // Numbers go last, so a neighbour's leader line never crosses them.
      for (const { label, spot } of badges) {
        dot(spot[0], spot[1], 12.5, COLOR.surface);
        dot(spot[0], spot[1], 10.5, COLOR.pick);
        ctx.fillStyle = "#fff";
        ctx.fillText(label, spot[0], spot[1] + 0.5);
      }

      const [hx, hy] = head;
      const halo = ctx.createRadialGradient(hx, hy, 8, hx, hy, 26);
      halo.addColorStop(0, "rgba(255,255,255,0.2)");
      halo.addColorStop(1, "rgba(255,255,255,0)");
      dot(hx, hy, 26, halo);
      for (const [color, r] of [
        [COLOR.surface, 12],
        [COLOR.profile, 9],
      ] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(hx, hy - r);
        ctx.lineTo(hx + r, hy);
        ctx.lineTo(hx, hy + r);
        ctx.lineTo(hx - r, hy);
        ctx.fill();
      }

      for (const point of [selected, hovered]) {
        const p = point && byId.get(point.id);
        if (!p) continue;
        if (profile.answers[p.id] === false) {
          ctx.strokeStyle = "#ece7f5";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(p.px - 4.5, p.py - 4.5);
          ctx.lineTo(p.px + 4.5, p.py + 4.5);
          ctx.moveTo(p.px + 4.5, p.py - 4.5);
          ctx.lineTo(p.px - 4.5, p.py + 4.5);
          ctx.stroke();
        } else if (profile.answers[p.id] === true) {
          dot(p.px, p.py, 6, "#ffe990");
        } else {
          dot(p.px, p.py, picks.includes(p.id) ? 3.5 : 3, "#e8dcff");
        }
      }
    },
    [data, marks, genre, picks, profile.answers, hovered, selected],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    let raf = 0;
    if (drawn.current || reduced) {
      draw(1);
    } else {
      // The path is drawn once, when the map opens.
      const start = performance.now();
      const frame = (now: number) => {
        const t = Math.min(Math.max(now - start, 0) / 900, 1);
        draw(1 - (1 - t) ** 3);
        if (t < 1) raf = requestAnimationFrame(frame);
        else drawn.current = true;
      };
      raf = requestAnimationFrame(frame);
    }
    const observer = new ResizeObserver(() => draw(1));
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [data, draw, reduced]);

  function nearest(event: React.PointerEvent | React.MouseEvent) {
    const box = canvasRef.current!.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    let best: Placed | null = null;
    let distance = 18;
    for (const p of placed.current) {
      // Answers and picks win over the plain dots around them.
      const marked = p.id in profile.answers || picks.includes(p.id) ? 5 : 0;
      const d = Math.hypot(p.px - x, p.py - y) - marked;
      if (d < distance) {
        distance = d;
        best = p;
      }
    }
    return best;
  }

  const place = (id: string) => {
    const number = picks.indexOf(id) + 1;
    if (number) return `Рекомендация ${number}`;
    if (profile.answers[id] === true) return "В твоей колоде";
    if (profile.answers[id] === false) return "Пропущена";
    return "";
  };
  const shown = selected ?? hovered;
  const covered = data ? data.variance[0] + data.variance[1] : 0;
  const learned = data?.weights.some((w) => Math.abs(w.now - w.start) > 0.001);
  const largest = Math.max(
    0.01,
    ...(data?.weights.flatMap((w) => [w.now, w.start]) ?? []),
  );

  return (
    <section className="collection-view map-view" aria-label="Карта вкуса">
      <div className="collection-heading">
        <div>
          <h1>Карта вкуса</h1>
          <p>
            Похожие игры — рядом. Сохраняй то, что нравится, и смотри, как
            меняется твой вкус.
          </p>
        </div>
        <Select
          className="map-genre"
          popupClassName="map-genre-popup"
          size="l"
          filterable
          filterPlaceholder="Найти жанр"
          label="Выделить:"
          value={[genre]}
          onUpdate={([value]) => setGenre(value ?? NO_GENRE)}
          options={[
            { value: NO_GENRE, content: "ничего" },
            ...GENRES.map((g) => ({ value: g.id, content: g.title })),
          ]}
        />
      </div>
      {error ? (
        <div className="collection-empty">
          <h2>Карта пока недоступна</h2>
          <p>{error}</p>
          <button
            className="button primary"
            onClick={() => setAttempt(attempt + 1)}
          >
            Повторить
          </button>
        </div>
      ) : (
        <div className="map-layout">
          <div className="map-canvas" aria-busy={!data}>
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={`Карта ${marks.length} игр. В колоде ${likes}, пропущено ${skips}, рекомендаций ${picks.length}.`}
              data-testid="taste-map"
              data-ready={Boolean(data)}
              style={{ cursor: hovered ? "pointer" : undefined }}
              onPointerMove={(event) => {
                if (event.pointerType !== "mouse") return;
                const next = nearest(event);
                if (next?.id !== hovered?.id) setHovered(next);
              }}
              onPointerLeave={() => setHovered(null)}
              onClick={(event) => {
                setSelected(nearest(event));
                setHovered(null);
              }}
            />
            {!data && (
              <div className="map-loading" role="status">
                Строим карту…
              </div>
            )}
            {shown && (
              <div className={`map-game ${selected ? "pinned" : ""}`}>
                <GameIcon game={shown.game} size={48} />
                <div>
                  <strong>{shown.game.title}</strong>
                  <span>
                    {[
                      place(shown.id),
                      shown.game.genres.map(genreTitle).join(", "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                {selected && (
                  <>
                    <button
                      className="button primary"
                      onClick={() => onLaunch(shown.game)}
                    >
                      <Icon data={PlayFill} size={16} />
                      Играть
                    </button>
                    <button
                      className="icon-button"
                      onClick={() => setSelected(null)}
                      aria-label="Убрать игру с карты"
                    >
                      <Icon data={Xmark} size={16} />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <aside className="map-side">
            <ul className="map-legend">
              <li>
                <i className="mark profile" />
                Твой профиль и его путь
              </li>
              <li>
                <i className="mark like" />В колоде <b>{likes}</b>
              </li>
              <li>
                <i className="mark skip" />
                Пропущено <b>{skips}</b>
              </li>
              {picks.length > 0 && (
                <li>
                  <i className="mark pick">1</i>
                  Рекомендации <b>{picks.length}</b>
                </li>
              )}
              {genre !== NO_GENRE && (
                <li>
                  <i className="mark genre" />
                  {genreTitle(genre)}{" "}
                  <b>
                    {marks.filter((m) => m.game.genres.includes(genre)).length}
                  </b>
                </li>
              )}
            </ul>
            {picks.length > 5 && (
              <p className="map-number-note">
                Номера — первая пятёрка. Остальные рекомендации — фиолетовые
                точки.
              </p>
            )}
            {data && (
              <div className="map-weights">
                <h2>Что важно в подборе</h2>
                <dl>
                  {data.weights.map((w) => (
                    <div key={w.name}>
                      <dt>{w.name}</dt>
                      <dd>{percent.format(w.now)}</dd>
                      <span aria-hidden="true">
                        <i style={{ width: `${(w.now / largest) * 100}%` }} />
                        <b style={{ left: `${(w.start / largest) * 100}%` }} />
                      </span>
                    </div>
                  ))}
                </dl>
                <p>
                  {learned
                    ? "Чёрточка — стартовое значение. Полоса — после твоих ответов."
                    : "Пока стартовые значения. Они изменятся, когда будут и сохранённые, и пропущенные игры."}
                </p>
              </div>
            )}
            {data && (
              <p className="map-note">
                Это проекция PCA на две оси. Она передаёт{" "}
                {percent.format(covered)} различий между играми, поэтому
                расстояния приблизительные. Сам подбор использует все признаки.
              </p>
            )}
            {!answers.length && (
              <button className="button secondary" onClick={onDiscover}>
                Оценить первые игры
              </button>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
