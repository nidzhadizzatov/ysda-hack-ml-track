"""Интерактивный подбор игр в терминале VS Code с живой картой PCA.
Запуск: python recommended.py
Для воспроизводимого старта: python recommended.py --seed 42
Возраст для фильтра можно передать через --age 14 или ввести при запуске.
Положите рядом yandex_games_dataset.csv. По умолчанию используется MiniLM.
Первый запуск сохраняет блоки игр в yandex_game_embeddings.npz рядом со скриптом.
Для пересчёта и перезаписи: python recommended.py --fresh
Для прежнего каталога: python recommended.py --data games_features.json
"""
from pathlib import Path
import ast
import csv
import hashlib
import json
import tempfile
import zipfile
import numpy as np

DESCRIPTION_WEIGHT = 0.4  # Доля описания внутри эмбеддинга. Остальные блоки делят остаток.
QUALITY_WEIGHT = 0.10  # Начальная общая доля рейтингов в score. 0 отключает их.
COLD_SCALE = 0.30  # Стандартное отклонение старта относительно разброса игр.
COLD_DIVERSITY = 0.65  # Начальный вес разнообразия без выбранных жанров.
PROFILE_DIVERSITY = 0.10  # Выбранный жанр важнее разведки после одного пропуска.
GENRE_PRIOR_STRENGTH = 4.0  # Явный выбор жанра: четыре условных наблюдения.
DISLIKE_STRENGTH = 0.35  # Отказ от одной игры — слабее положительного интереса.
DIVERSITY_TAU = 5.0  # За это число лайков вес уменьшается в e раз.
DEFAULT_QUESTIONS = 10
DEFAULT_K = 5
LEGACY_NAMES = ("description", "genres", "tags", "mechanics", "pace", "difficulty", "has_donation")
CSV_NAMES = ("description", "title", "genres", "tags", "developer")
RATINGS = ("Yandex quality", "Users quality")
LABELS = dict(zip(LEGACY_NAMES, ("Описание", "Жанры", "Теги", "Механики", "Темп", "Сложность", "Донат")))
LABELS.update(title="Название", developer="Разработчик")
ROOT = Path(__file__).resolve().parent
MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
CACHE_VERSION = 1  # Увеличить при изменении способа кодирования признаков.


def load_catalog(path):
    """Читает экспорт Яндекс Игр. Первый безымянный столбец — индекс CSV."""
    path = Path(path)
    if path.suffix.lower() == ".json":
        return json.loads(path.read_text(encoding="utf-8-sig"))

    def parse_list(value):
        items = ast.literal_eval(value.strip() or "[]")
        if not isinstance(items, (list, tuple)) or not all(isinstance(s, str) for s in items):
            raise ValueError("ожидается список строк")
        # Приводим неразрывные пробелы к обычным, в том числе в «Для двоих».
        return list(dict.fromkeys(" ".join(s.split()) for s in items if s.strip()))

    games = []
    seen_ids = set()
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream)
        required = {"app_id", "Game name", "categories", "Description", "Game tags",
                    "developer", "age restriction", *RATINGS}
        missing = required - set(rows.fieldnames or [])
        if missing:
            raise ValueError("В CSV нет столбцов " + ", ".join(sorted(missing)))
        for row in rows:
            try:
                game_id = int(row["app_id"])
                if game_id in seen_ids:
                    raise ValueError(f"повторяется app_id {game_id}")
                title = row["Game name"].strip()
                if not title:
                    raise ValueError("нет названия игры")
                game = {
                    "id": game_id, "title": title,
                    "description": row["Description"].strip() or title,
                    "genres": parse_list(row["categories"]),
                    "tags": parse_list(row["Game tags"]),
                    "developer": row["developer"].strip(),
                    "age_restriction": row["age restriction"].strip(),
                    "icon_path": row.get("icon path", ""),
                    "url": f"https://yandex.ru/games/app/{game_id}",
                }
                for key in RATINGS:
                    value = row[key].strip()
                    game[key] = float(value) if value else np.nan
            except (ValueError, SyntaxError, AttributeError, TypeError) as exc:
                raise ValueError(f"Ошибка CSV около строки {rows.line_num} — {exc}") from exc
            seen_ids.add(game_id)
            games.append(game)
    if len(games) < 2:
        raise ValueError("В каталоге должно быть не менее двух игр.")
    return games


def parse_age(value):
    value = value.strip()
    if not value.isdecimal():
        raise ValueError("Введи возраст целым неотрицательным числом.")
    return int(value)


def filter_by_age(games, age):
    """Оставляем только доступные игры до построения профиля, PCA и выдачи."""
    if age is None:
        return games
    if age < 0:
        raise ValueError("Возраст не может быть отрицательным.")
    allowed = []
    for game in games:
        label = str(game.get("age_restriction", "")).strip()
        minimum = label.removesuffix("+").strip()
        # При включённом фильтре пропускаем неизвестную маркировку.
        if minimum.isdecimal() and int(minimum) <= age:
            allowed.append(game)
    return allowed


def parse_genres(raw, available):
    names = {s.casefold(): s for s in available}
    if "гоночные игры" in names:
        names.setdefault("гонки", names["гоночные игры"])
    keys = [" ".join(x.split()).casefold() for x in raw.split(",") if x.strip()]
    if any(key not in names for key in keys):
        return None
    return list(dict.fromkeys(names[key] for key in keys))


def unit_rows(matrix):
    X = np.asarray(matrix, dtype=np.float64)
    if X.ndim != 2 or not np.isfinite(X).all():
        raise ValueError("Нужна конечная двумерная матрица признаков.")
    return X / np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-12)


def load_blocks(games, mode="auto"):
    """Храним блоки до взвешивания, чтобы BPR мог менять их доли в каждой сессии."""
    if mode == "tfidf" or "has_donation" in games[0]:
        return build_blocks(games, mode)

    path = ROOT / "yandex_game_embeddings.npz"
    ids = np.asarray([g["id"] for g in games])
    # Порядок строк, фильтр возраста и рейтинги не меняют эмбеддинги.
    records = [[g["id"], *(g[key] for key in CSV_NAMES)]
               for g in sorted(games, key=lambda g: g["id"])]
    payload = json.dumps([CACHE_VERSION, MODEL, CSV_NAMES, records], ensure_ascii=False)
    signature = hashlib.sha256(payload.encode("utf-8")).hexdigest()

    if mode != "fresh" and path.is_file():
        try:
            with np.load(path, allow_pickle=False) as data:
                if data["signature"].item() == signature:
                    positions = {key: i for i, key in enumerate(data["ids"].tolist())}
                    rows = [positions[key] for key in ids]
                    blocks = {}
                    for key in CSV_NAMES:
                        x = data[key]
                        if x.ndim != 2 or len(x) != len(ids) or not np.isfinite(x).all():
                            raise ValueError(f"Повреждён блок {key}")
                        blocks[key] = x[rows]
                    print(f"Загружены эмбеддинги из {path.name} · {MODEL}")
                    return blocks
                if mode != "cached": print("Изменились признаки игр или модель. Пересчитываю эмбеддинги.")
        except (OSError, EOFError, ValueError, KeyError, TypeError, IndexError, zipfile.BadZipFile):
            if mode != "cached": print(f"Не удалось прочитать {path.name}. Пересчитываю эмбеддинги.")

    if mode == "cached":
        raise ValueError(f"Нужен совместимый готовый кэш {path}. Пересчёт в режиме cached запрещён.")

    blocks = build_blocks(games, mode)
    # Заменяем предыдущий архив только после успешной записи нового.
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
            temp = Path(stream.name)
            np.savez_compressed(stream, ids=ids, model=MODEL, signature=signature, **blocks)
        temp.replace(path)
        print(f"Эмбеддинги сохранены в {path}")
    except OSError as error:
        print(f"Не удалось сохранить эмбеддинги ({error}). Продолжаю с данными в памяти.")
    finally:
        if temp is not None and temp.exists():
            temp.unlink(missing_ok=True)
    return blocks


def build_blocks(games, mode):
    legacy = "has_donation" in games[0]
    names = LEGACY_NAMES if legacy else CSV_NAMES
    # Старые архивы только для прежней схемы JSON.
    if mode == "auto" and legacy:
        ids = [g["id"] for g in games]
        for name in ("game_embeddings.npz", "game_vectors.npz"):
            path = ROOT / name
            if not path.exists():
                continue
            with np.load(path, allow_pickle=False) as data:
                if not set((*LEGACY_NAMES, "ids")).issubset(data.files):
                    continue
                pos = {k: i for i, k in enumerate(data["ids"].tolist())}
                if len(pos) != len(ids) or set(ids) != set(pos):
                    continue
                rows = [pos[k] for k in ids]
                print(f"Использую готовые признаки из {name}.")
                return {k: data[k][rows] for k in LEGACY_NAMES}
    text_keys = ("description",) if legacy else ("description", "title")
    if mode == "tfidf":
        from sklearn.feature_extraction.text import TfidfVectorizer
        print("Тестовый режим TF-IDF. Трансформер не используется.")
        def encode(texts):
            return TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5),
                                   max_features=None if legacy else 2048).fit_transform(texts).toarray()
    else:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as error:
            raise SystemExit("Для MiniLM выполните python -m pip install sentence-transformers") from error
        print(f"Модель для текста — {MODEL}")
        model = SentenceTransformer(MODEL, device="cpu")
        def encode(texts):
            return model.encode(texts, normalize_embeddings=True, show_progress_bar=True)
    blocks = {}
    for key in text_keys:
        print(f"{LABELS[key]} · {len(games)} игр")
        blocks[key] = encode([g[key] for g in games])
    for key in names[len(text_keys):]:
        values = [g[key] if isinstance(g[key], list) else [g[key]] for g in games]
        vocab = sorted({v for row in values for v in row if v != ""})
        blocks[key] = np.array([[v in row for v in vocab] for row in values], dtype=np.float32)
    return blocks


def quality_features(games):
    """Масштабируем каждый рейтинг отдельно. Пропуски заменяем медианой."""
    columns = {}
    for key in RATINGS:
        x = np.array([g.get(key, np.nan) for g in games], dtype=float)
        valid = np.isfinite(x)
        if not valid.any() or np.ptp(x[valid]) == 0:
            continue
        x[~valid] = np.median(x[valid])
        columns[key] = (x - x.min()) / np.ptp(x)
    matrix = np.column_stack(list(columns.values())) if columns else np.empty((len(games), 0))
    return list(columns), matrix


def softmax(z):
    p = np.exp(z - z.max())
    return p / p.sum()


class Ranker:
    """Сходство по блокам эквивалентно скалярному произведению взвешенных конкатенаций."""
    def __init__(self, games, blocks, genres=(), alpha=DESCRIPTION_WEIGHT, *,
                 seed=None, cold_scale=COLD_SCALE, quality_weight=QUALITY_WEIGHT, shared=None):
        if not 0 <= alpha <= 1:
            raise ValueError("Вес описания должен быть от 0 до 1.")
        if not len(games) or not np.isfinite(cold_scale) or cold_scale < 0:
            raise ValueError("Нужны непустой каталог и неотрицательный масштаб разброса.")
        if not 0 <= quality_weight < 1:
            raise ValueError("Вес рейтингов должен быть от 0 включительно до 1 исключительно.")
        names = CSV_NAMES if "title" in blocks else LEGACY_NAMES
        self.names = [key for key in names if key in blocks and blocks[key].shape[1]]
        # HTTP sessions share immutable catalog matrices, but never user state.
        xs = shared.blocks if shared is not None else [unit_rows(blocks[k]) for k in self.names]
        if any(len(x) != len(games) for x in xs):
            raise ValueError("Число строк в блоках должно совпадать с каталогом.")
        # Для небольшого каталога достаточно вычислить все попарные сходства один раз.
        self.blocks = xs
        self.sim = shared.sim if shared is not None else np.stack([x @ x.T for x in xs], axis=-1)
        self.prior = (np.array([alpha] + [(1-alpha)/(len(xs)-1)]*(len(xs)-1))
                      if len(xs) > 1 else np.ones(1))
        self.w = self.prior.copy()
        # Отдельные признаки ранжирования. В сходство игр и PCA они не входят.
        self.rating_names, self.quality = quality_features(games)
        n_ratings = len(self.rating_names)
        q = quality_weight if n_ratings else 0.0
        self.score_prior = np.r_[(1 - q) * self.prior, np.full(n_ratings, q / max(n_ratings, 1))]
        self.score_weights = self.score_prior.copy()
        genres = {genres} if isinstance(genres, str) else set(genres or ())
        self.start = [i for i,g in enumerate(games) if genres.intersection(g["genres"])]
        # Одна выборка на сессию. X содержит только игры выбранных жанров
        # или весь каталог, если подходящих игр нет. Для mu = X.mean(0):
        # u0 = mu + cold_scale * (X - mu).T @ z / sqrt(n), z ~ N(0, I).
        # Запись через коэффициенты даёт ту же проекцию и при смене весов BPR.
        pool = self.start or list(range(len(games)))
        n = len(pool)
        z = np.random.default_rng(seed).standard_normal(n)
        self.cold_coefficients = np.zeros(len(games))
        self.cold_coefficients[pool] = 1/n + cold_scale * (z - z.mean()) / np.sqrt(n)
        self.likes, self.dislikes, self.seen = [], [], set()
        self.training_pairs = 0

    def profile_coefficients(self, omit=()):
        """Общие коэффициенты игр для ранжирования и отрисовки профиля."""
        chosen = [i for i in self.start if i not in omit]
        plus = [i for i in self.likes if i not in omit]
        minus = [i for i in self.dislikes if i not in omit]
        c = np.zeros(len(self.sim))
        anchor = GENRE_PRIOR_STRENGTH if chosen else 1.0
        if not omit:
            c[:] = anchor * self.cold_coefficients
        elif chosen:
            # В BPR не используем случайный шум и игры из отложенной пары.
            c[chosen] = anchor / len(chosen)
        c[plus] += 1
        c[minus] -= DISLIKE_STRENGTH
        mass = len(plus) + DISLIKE_STRENGTH * len(minus)
        if chosen or not omit:
            mass += anchor
        return c / max(1, mass)

    def features(self, omit=()):
        return np.einsum("ijk,j->ik", self.sim, self.profile_coefficients(omit))

    def embeddings(self):
        return np.hstack([np.sqrt(w) * x for w, x in zip(self.w, self.blocks)])

    def feedback(self, i, value):
        if i in self.seen or value not in (0,1):
            raise ValueError("Нужна новая игра и ответ 0 или 1.")
        self.seen.add(i)
        (self.likes if value else self.dislikes).append(i)
        self.fit_weights()

    def fit_weights(self):
        # Для каждой пары строим профиль без обеих игр, иначе лайк совпадёт сам с собой.
        diffs = []
        for pos in self.likes:
            for neg in self.dislikes:
                # Для BPR нужны только две строки матрицы сходства.
                c = self.profile_coefficients(omit=(pos,neg))
                diff = c @ (self.sim[pos] - self.sim[neg])
                diff = np.r_[diff, self.quality[pos] - self.quality[neg]]
                if np.linalg.norm(diff) > 1e-10:
                    diffs.append(diff)
        self.training_pairs = len(diffs)
        self.w = self.prior.copy()
        self.score_weights = self.score_prior.copy()
        if not diffs:
            return
        D = np.array(diffs)
        # BPR: mean(log(1+exp(-D @ w))) + L2 на отклонение логитов от старта.
        # Нулевые начальные доли оставляем выключенными.
        active = self.score_prior > 0
        base = np.log(self.score_prior[active])
        D = D[:, active]
        delta = np.zeros_like(base)
        for _ in range(35):
            w = softmax(base + delta)
            grad_w = -(D.T @ (1 / (1 + np.exp(D @ w)))) / len(D)
            grad_delta = w * (grad_w - w @ grad_w) + 0.08 * delta
            delta -= 0.5 * grad_delta
        self.score_weights[active] = softmax(base + delta)
        # Внутри эмбеддинга сумма весов остаётся равной единице.
        content = self.score_weights[:len(self.names)]
        self.w = content / content.sum()

    def scores(self):
        """Персональное сходство и два независимых рейтинга, без разнообразия."""
        return np.column_stack((self.features(), self.quality)) @ self.score_weights

    def diversity_weight(self):
        initial = PROFILE_DIVERSITY if self.start else COLD_DIVERSITY
        evidence = len(self.likes) + 0.5 * len(self.dislikes)
        return initial * np.exp(-evidence / DIVERSITY_TAU)

    def ranking(self, k=None, *, diversity=True):
        """Жадный Max-Min относительно показанных игр и уже выбранных позиций топа.
        При diversity=False остаются сходство с профилем и рейтинги.
        """
        relevance = self.scores()
        available = np.ones(len(relevance), dtype=bool)
        available[list(self.seen)] = False
        count = int(available.sum())
        if k is not None:
            count = min(count, max(0, int(k)))
        if count == 0:
            return []
        lam = self.diversity_weight() if diversity else 0.0
        if not lam or (not self.seen and count == 1):
            ids = np.flatnonzero(available)
            order = ids[np.argsort(-relevance[ids], kind="stable")[:count]]
            return [(int(i), float(relevance[i])) for i in order]

        # Для одной карточки достаточно сходства с уже просмотренными играми.
        norms = np.sqrt(np.maximum(np.einsum("iij,j->i", self.sim, self.w), 1e-12))
        def similarity(i):
            return np.clip((self.sim[i] @ self.w) / (norms * norms[i]), -1.0, 1.0)
        nearest = None
        for i in self.seen:
            s = similarity(i)
            nearest = s if nearest is None else np.maximum(nearest, s)
        result = []
        for _ in range(count):
            # До первого показа сравнивать не с чем. Затем добавляем расстояние
            # до самого похожего объекта из всех уже показанных или выбранных.
            scores = relevance if nearest is None else (
                (1 - lam) * relevance + lam * (1 - nearest)
            )
            i = int(np.argmax(np.where(available, scores, -np.inf)))
            result.append((i, float(scores[i])))
            available[i] = False
            if len(result) < count:
                s = similarity(i)
                nearest = s if nearest is None else np.maximum(nearest, s)
        return result


class LivePCA:
    """Оси фиксированы, игры и профиль проецируются с актуальными весами."""
    def __init__(self, ranker, games):
        import matplotlib.pyplot as plt
        from sklearn.decomposition import PCA
        self.plt = plt
        self.ranker = ranker
        self.games = games
        self.pca = PCA(n_components=2, svd_solver="auto", random_state=42).fit(ranker.embeddings())
        self.trail = []
        self.last_count = -1
        self.limit = 0.01
        self.fig = plt.figure(figsize=(11.8, 7.1), facecolor="#f5f7fb")
        self.fig.canvas.manager.set_window_title("Игры · PCA")
        self.ax = self.fig.add_axes([.065, .145, .55, .72])
        self.genre_ax = self.fig.add_axes([.645, .47, .34, .41])
        self.side = self.fig.add_axes([.706, .14, .245, .25])
        self.heading = self.fig.text(.06, .925, "", size=16, weight="bold", color="#18243c")
        self.stats = self.fig.text(.65, .93, "", size=11, color="#425575")
        self.fig.text(.06,.035,"Терминал     1   нравится        0   не нравится        q   завершить опрос",
                      color="#475875", size=10)
        self.genres = [g["genres"][0] if g["genres"] else "Без жанра" for g in games]
        palette = plt.cm.tab20.colors + plt.cm.Set2.colors
        self.colors = {name: palette[i % len(palette)] for i,name in enumerate(sorted(set(self.genres)))}
        self.genre_ax.axis("off")
        self.genre_ax.text(0, .98, "Жанры и обозначения", fontsize=12, weight="bold",
                           va="top", color="#18243c")
        from matplotlib.lines import Line2D
        keys = [Line2D([], [], marker="o", linestyle="", color=c, label=g)
                for g,c in self.colors.items()]
        for label, marker, color in [("Профиль","D","#5636ce"), ("На экране","o","#15243e"),
                                     ("Нравится","P","#118362"), ("Не нравится","X","#c32e50")]:
            keys.append(Line2D([], [], marker=marker, linestyle="", color=color, markersize=8,
                               markerfacecolor="none" if label=="На экране" else color, label=label))
        self.genre_ax.legend(handles=keys, loc="upper left", bbox_to_anchor=(-.04,.88),
                             ncol=2, columnspacing=.7, handletextpad=.3, frameon=False,
                             labelspacing=.35, fontsize=8.5 if len(keys) > 16 else 9.5)
        self.interactive = bool(getattr(self.fig.canvas, "required_interactive_framework", None))
        if self.interactive:
            plt.show(block=False)
        else:
            print("Нет графического окна. После каждого ответа обновляется pca_latest.png.")

    def open(self):
        return self.plt.fignum_exists(self.fig.number)

    def update(self, current=None, top=()):
        if not self.open():
            return
        r = self.ranker
        X = r.embeddings()
        xy = self.pca.transform(X)
        c = r.profile_coefficients()
        count = len(r.likes) + len(r.dislikes)
        if c.any() and count != self.last_count:
            # Применяем центрирование PCA ровно один раз, в исходном пространстве.
            self.trail.append(self.pca.transform((c @ X)[None, :])[0])
        self.last_count = count
        a = self.ax
        a.clear()
        a.set_facecolor("white")
        a.set_axisbelow(True)
        a.grid(color="#e6ebf4")
        a.tick_params(labelsize=9, colors="#637492")
        a.spines[:].set_visible(False)
        var = self.pca.explained_variance_ratio_
        a.set_xlabel(f"PC1 · {var[0]:.1%}", color="#52607c")
        a.set_ylabel(f"PC2 · {var[1]:.1%}", color="#52607c")
        self.heading.set_text("Сейчас · " + self.games[current]["title"][:29]
                              if current is not None else f"Итоговый топ-{len(top)}")
        self.stats.set_text(f"Оценок {count}    Лайки {len(r.likes)}    Дизлайки {len(r.dislikes)}")
        dense = len(xy) > 400
        a.scatter(*xy.T, c=[self.colors[g] for g in self.genres], s=19 if dense else 68,
                  edgecolors="white", linewidths=.35 if dense else 1.1, zorder=2)
        for group, marker, color in [(r.likes, "P", "#118362"), (r.dislikes, "X", "#c32e50")]:
            if group:
                a.scatter(*xy[group].T, marker=marker, c=color, edgecolors="white",
                          linewidths=1.2, s=160, zorder=4)
        if current is not None:
            a.scatter(*xy[current], s=240, edgecolors="#15243e", facecolors="none",
                      linewidths=2, zorder=5)
        if self.trail:
            path = np.asarray(self.trail)
            a.plot(*path.T, "o--", color="#6546dd", markerfacecolor="white",
                   lw=1.8, markersize=4, zorder=5)
            a.scatter(*path[-1], marker="D", s=125, facecolor="#5734d1",
                      edgecolors="white", linewidths=1.5, zorder=6)
            self.limit = max(self.limit, 1.15 * np.abs(path).max())
        self.limit = max(self.limit, 1.15 * np.abs(xy).max())
        a.set_ylim(-self.limit, self.limit)
        # Одинаковая длина единицы на обеих осях.
        a.set_xlim(-1.27*self.limit, 1.27*self.limit)
        a.set_aspect("equal", adjustable="box")
        # Разносим подписи, когда рекомендации проецируются почти в одну точку.
        a.apply_aspect()
        occupied = []
        scale = self.fig.dpi / 72
        for j,(i,_) in enumerate(top,1):
            origin = a.transData.transform(xy[i]) / scale
            for step in range(72):
                angle = np.pi/4 + (step % 8) * np.pi/4
                offset = (15 + 18*(step//8)) * np.array([np.cos(angle), np.sin(angle)])
                point = origin + offset
                if (a.bbox.contains(*(point * scale)) and
                        all(np.linalg.norm(point - p) > 18 for p in occupied)):
                    break
            occupied.append(point)
            a.annotate(str(j), xy[i], xytext=offset, textcoords="offset points",
                       ha="center", va="center", size=9, weight="bold", color="white",
                       arrowprops=dict(arrowstyle="-", color="#5742c4", lw=.9),
                       bbox=dict(boxstyle="circle,pad=.23", fc="#5742c4", ec="white"), zorder=8)
        b = self.side
        b.clear()
        b.set_facecolor("#f5f7fb")
        labels = [LABELS[key] for key in r.names]
        b.barh(labels, r.w, height=.54, color="#6553d9")
        b.scatter(r.prior, labels, marker="|", color="#172341", s=125, zorder=3)
        b.set_xlim(0, max(.3, max(r.w), max(r.prior))*1.28)
        b.invert_yaxis()
        b.set_xticks([])
        b.spines[:].set_visible(False)
        b.tick_params(axis="y", colors="#445574", length=0, labelsize=9)
        b.set_title("Веса в эмбеддинге    |    старт", loc="left", fontsize=11, color="#18243c")
        for j,w in enumerate(r.w):
            b.text(max(w, r.prior[j])+.012,j,f"{w:.1%}",va="center",size=9,color="#283952")
        if self.interactive:
            self.fig.canvas.draw()
            self.fig.canvas.flush_events()
        else:
            self.fig.savefig(ROOT / "pca_latest.png", dpi=125)

    def read(self, prompt):
        # input блокирует поток. GUI должен продолжать обрабатывать события в главном потоке.
        if not self.interactive or not self.open():
            return input(prompt)
        from threading import Thread
        from queue import Queue, Empty
        q = Queue()
        def listen():
            try:
                q.put(input(prompt))
            except EOFError:
                q.put("q")
        Thread(target=listen, daemon=True).start()
        while True:
            try:
                return q.get(timeout=.04)
            except Empty:
                if self.open():
                    self.fig.canvas.flush_events()

    def finish(self, top):
        self.update(top=top)
        if self.interactive and self.open():
            self.plt.show(block=True)
        else:
            self.plt.close(self.fig)


def number(prompt, default, limit):
    while True:
        value = input(f"{prompt} [Enter = {default}] ").strip()
        if not value:
            return default
        if value.isdecimal() and 1 <= int(value) <= limit:
            return int(value)
        print(f"Введи целое число от 1 до {limit}.")


def play(df, blocks, preferred_genres=(), n_questions=None, k=None, alpha=DESCRIPTION_WEIGHT,
         show_pca=True, *, seed=None, cold_scale=COLD_SCALE):
    games = df.to_dict("records") if hasattr(df, "columns") else df
    n = len(games)
    if n < 2:
        raise ValueError("Нужно минимум две игры.")
    if k is None:
        k = number("Сколько игр вывести в конце?", min(DEFAULT_K,n-1), n-1)
    if n_questions is None:
        n_questions = number("Сколько игр оценить?", min(DEFAULT_QUESTIONS,n-k), n-k)
    if not (1 <= k < n and 1 <= n_questions <= n-k):
        raise ValueError("Оставь минимум k непросмотренных игр для итоговой выдачи.")
    ranker = Ranker(games, blocks, preferred_genres, alpha, seed=seed, cold_scale=cold_scale)
    chart = LivePCA(ranker, games) if show_pca else None
    ask = chart.read if chart else input
    print("1 — интересно, 0 — неинтересно. Для досрочного результата введи q.")
    for turn in range(n_questions):
        i, _ = ranker.ranking(k=1, diversity=True)[0]
        g = games[i]
        if chart:
            chart.update(current=i)
        print(f"\n[{turn+1}/{n_questions}] {g['title']}  ·  {', '.join(g['genres'])}")
        print(g["description"])
        if "has_donation" in g:
            print("Темп",g["pace"],"из 4  ·  Сложность",g["difficulty"],"из 4  ·  Донат",
                  "есть" if g["has_donation"] else "нет")
        else:
            print(" · ".join(filter(None, [g.get("developer"), g.get("age_restriction"), g.get("url")])))
        while True:
            answer = ask("Твоя оценка (0/1) > ").strip().lower()
            if answer in {"0","1","q","й"}:
                break
            print("Введи 0, 1 или q.")
        if answer in {"q","й"}:
            ranker.seen.add(i)
            break
        ranker.feedback(i, int(answer))

    # Финальный топ учитывает профиль и рейтинги, без Max-Min Diversity.
    top = ranker.ranking(k=k, diversity=False)
    if not ranker.likes and not ranker.dislikes and not ranker.start:
        print("Нет оценок. Использую стартовый профиль.")
    elif not ranker.likes and not ranker.start:
        print("Пока есть только дизлайки. Приоритет у игр, отличающихся от отклонённых.")
    print(f"\nТоп-{len(top)} из непросмотренных игр")
    for j,(i,score) in enumerate(top,1):
        g = games[i]
        label = f"  ·  {g['age_restriction']}" if g.get("age_restriction") else ""
        print(f"\n{j}. {g['title']}{label}  ·  {', '.join(g['genres'])}  ·  балл {score:.3f}")
        print(g["description"])
        if g.get("url") and not g.get("synthetic"):
            print(g["url"])
    print("\nВеса внутри эмбеддинга до и после оценок")
    for name,before,after in zip(ranker.names,ranker.prior,ranker.w):
        print(f"{name:15} {before:6.1%} → {after:6.1%}")
    if ranker.rating_names:
        print("\nДоли в итоговом балле до и после оценок")
        n_content = len(ranker.names)
        before = ranker.score_prior
        after = ranker.score_weights
        print(f"Сходство        {before[:n_content].sum():6.1%} → {after[:n_content].sum():6.1%}")
        for j, name in enumerate(ranker.rating_names, n_content):
            print(f"{name:15} {before[j]:6.1%} → {after[j]:6.1%}")
    if not ranker.training_pairs:
        print("Для подбора весов пока мало разных реакций. Учтены доступные предпочтения.")
    if chart:
        chart.finish(top)
    return [dict(games[i],score=score) for i,score in top]


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Персональный подбор игр")
    parser.add_argument("--data", type=Path, help="Путь к CSV Яндекс Игр или прежнему JSON")
    parser.add_argument("--age", type=parse_age, help="Возраст игрока в полных годах")
    parser.add_argument("--seed", type=int, help="Фиксировать случайный старт для повтора")
    parser.add_argument("--cold-scale", type=float, default=COLD_SCALE,
                        help="Разброс вокруг среднего выбранных жанров или всего каталога. 0 отключает разброс")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--tfidf",action="store_true",help="Пробный запуск без загрузки MiniLM")
    mode.add_argument("--fresh",action="store_true",help="Пересчитать признаки MiniLM и обновить кэш CSV")
    parser.add_argument("--no-pca", action="store_true", help="Только терминал")
    args = parser.parse_args()
    file = args.data or ROOT / "yandex_games_dataset.csv"
    if args.data is None and not file.is_file() and (ROOT / "yandex_games_dateset.csv").is_file():
        file = ROOT / "yandex_games_dateset.csv"
    if not file.is_file():
        raise SystemExit(f"Не найден каталог {file}. Укажите путь через --data.")
    games = load_catalog(file)
    print(f"Каталог {file.name} · {len(games)} игр")
    age = args.age
    if any("age_restriction" in game for game in games):
        while age is None:
            raw = input("Возраст в годах или Enter без фильтра > ").strip()
            if not raw:
                break
            try:
                age = parse_age(raw)
            except ValueError as error:
                print(error)
    elif age is not None:
        parser.error("В этом каталоге нет возрастной маркировки.")
    catalog = games
    if age is not None:
        games = filter_by_age(games, age)
        print(f"После фильтра по возрасту доступно игр — {len(games)}")
        if len(games) < 2:
            raise SystemExit("Для опроса и итоговой выдачи нужны хотя бы две доступные игры.")
    if args.tfidf:
        blocks = load_blocks(games, "tfidf")
    else:
        # Один архив для всего каталога. Профиль и PCA строим только для доступных игр.
        blocks = load_blocks(catalog, "fresh" if args.fresh else "auto")
        if len(games) != len(catalog):
            positions = {g["id"]: i for i, g in enumerate(catalog)}
            rows = [positions[g["id"]] for g in games]
            blocks = {name: x[rows] for name, x in blocks.items()}
    available = sorted({x for g in games for x in g["genres"]})
    print("Жанры —", ", ".join(available))
    while True:
        raw = input("Любимые жанры через запятую или Enter для пропуска > ")
        genres = parse_genres(raw, available)
        if genres is not None:
            break
        print("Выбери жанры из списка.")
    play(games, blocks, preferred_genres=genres, show_pca=not args.no_pca,
         seed=args.seed, cold_scale=args.cold_scale)


if __name__ == "__main__":
    main()
