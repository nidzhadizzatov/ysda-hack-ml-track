"""Интерактивный подбор игр в терминале VS Code с живой картой PCA.
Запуск: python recommended.py
Положите рядом games_features.json и, при наличии, game_embeddings.npz.
"""
from pathlib import Path
import json
import numpy as np

DESCRIPTION_WEIGHT = 0.4  # Начальная доля описания. Равные веса при 1/7.
DEFAULT_QUESTIONS = 10
DEFAULT_K = 5
NAMES = ("description", "genres", "tags", "mechanics", "pace", "difficulty", "has_donation")
ROOT = Path(__file__).resolve().parent
MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"


def unit_rows(matrix):
    X = np.asarray(matrix, dtype=np.float64)
    if X.ndim != 2 or not np.isfinite(X).all():
        raise ValueError("Нужна конечная двумерная матрица признаков.")
    return X / np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-12)


def load_blocks(games, mode):
    # Поддержка архивов из ноутбука и предыдущего скрипта. Совмещаем строки по ID.
    if mode == "auto":
        ids = [g["id"] for g in games]
        for name in ("game_embeddings.npz", "game_vectors.npz"):
            path = ROOT / name
            if not path.exists():
                continue
            with np.load(path, allow_pickle=False) as data:
                if not set((*NAMES, "ids")).issubset(data.files):
                    continue
                pos = {k: i for i, k in enumerate(data["ids"].tolist())}
                if len(pos) != len(ids) or set(ids) != set(pos):
                    continue
                rows = [pos[k] for k in ids]
                print(f"Использую готовые признаки из {name}.")
                return {k: data[k][rows] for k in NAMES}
    descriptions = [g["description"] for g in games]
    if mode == "tfidf":
        from sklearn.feature_extraction.text import TfidfVectorizer
        print("Тестовый режим TF-IDF. Трансформер не используется.")
        text = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5)).fit_transform(descriptions).toarray()
    else:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as error:
            raise SystemExit("Для MiniLM выполните python -m pip install sentence-transformers "
                             "или положите рядом готовый game_embeddings.npz. "
                             "Для пробы без MiniLM запустите python recommended.py --tfidf") from error
        text = SentenceTransformer(MODEL, device="cpu").encode(descriptions, normalize_embeddings=True)
    blocks = {"description": text}
    for key in NAMES[1:]:
        values = [g[key] if isinstance(g[key], list) else [g[key]] for g in games]
        vocab = sorted({v for row in values for v in row})
        blocks[key] = np.array([[v in row for v in vocab] for row in values], dtype=np.float32)
    return blocks


def softmax(z):
    p = np.exp(z - z.max())
    return p / p.sum()


class Ranker:
    """Сходство по блокам эквивалентно скалярному произведению взвешенных конкатенаций."""
    def __init__(self, games, blocks, genres=(), alpha=DESCRIPTION_WEIGHT):
        if not 0 <= alpha <= 1:
            raise ValueError("Вес описания должен быть от 0 до 1.")
        xs = [unit_rows(blocks[k]) for k in NAMES]
        if any(len(x) != len(games) for x in xs):
            raise ValueError("Число строк в блоках должно совпадать с каталогом.")
        # Для небольшого каталога достаточно вычислить все попарные сходства один раз.
        self.blocks = xs
        self.sim = np.stack([x @ x.T for x in xs], axis=-1)
        self.prior = np.array([alpha] + [(1-alpha)/(len(xs)-1)]*(len(xs)-1))
        self.w = self.prior.copy()
        self.start = [i for i,g in enumerate(games) if set(g["genres"]).intersection(genres)]
        self.likes, self.dislikes, self.seen = [], [], set()
        self.training_pairs = 0

    def profile_coefficients(self, omit=()):
        """Общие коэффициенты игр для ранжирования и отрисовки профиля."""
        chosen = [i for i in self.start if i not in omit]
        plus = [i for i in self.likes if i not in omit]
        minus = [i for i in self.dislikes if i not in omit]
        c = np.zeros(len(self.sim))
        if chosen:
            c[chosen] = 1 / len(chosen)
        c[plus] += 1
        c[minus] -= 1
        return c / max(1, len(plus) + len(minus) + bool(chosen))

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
                f = self.features(omit=(pos,neg))
                diff = f[pos] - f[neg]
                if np.linalg.norm(diff) > 1e-10:
                    diffs.append(diff)
        self.training_pairs = len(diffs)
        self.w = self.prior.copy()
        if not diffs:
            return
        D = np.array(diffs)
        # BPR: mean(log(1+exp(-D @ w))) + L2 на отклонение логитов от старта.
        # Оптимизируем только 7 параметров. Нулевые начальные доли оставляем выключенными.
        active = self.prior > 0
        base = np.log(self.prior[active])
        D = D[:, active]
        delta = np.zeros_like(base)
        for _ in range(35):
            w = softmax(base + delta)
            grad_w = -(D.T @ (1 / (1 + np.exp(D @ w)))) / len(D)
            grad_delta = w * (grad_w - w @ grad_w) + 0.08 * delta
            delta -= 0.5 * grad_delta
        self.w[active] = softmax(base + delta)

    def ranking(self):
        scores = self.features() @ self.w
        order = np.argsort(-scores, kind="stable")
        return [(int(i), float(scores[i])) for i in order if i not in self.seen]


class LivePCA:
    """Оси фиксированы, игры и профиль проецируются с актуальными весами."""
    def __init__(self, ranker, games):
        import matplotlib.pyplot as plt
        from sklearn.decomposition import PCA
        self.plt = plt
        self.ranker = ranker
        self.games = games
        self.pca = PCA(n_components=2, svd_solver="full").fit(ranker.embeddings())
        self.trail = []
        self.last_count = -1
        self.limit = 0.01
        self.fig = plt.figure(figsize=(11.8, 7.1), facecolor="#f5f7fb")
        self.fig.canvas.manager.set_window_title("Игры · PCA")
        self.ax = self.fig.add_axes([.065, .145, .55, .72])
        self.genre_ax = self.fig.add_axes([.645, .59, .33, .29])
        self.side = self.fig.add_axes([.696, .17, .255, .32])
        self.heading = self.fig.text(.06, .925, "", size=16, weight="bold", color="#18243c")
        self.stats = self.fig.text(.65, .93, "", size=11, color="#425575")
        self.fig.text(.06,.035,"Терминал     1   нравится        0   не нравится        q   завершить опрос",
                      color="#475875", size=10)
        self.genres = [g["genres"][0] if g["genres"] else "Без жанра" for g in games]
        self.colors = dict(zip(sorted(set(self.genres)), plt.cm.tab10.colors * len(games)))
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
                             labelspacing=.75, fontsize=9.5)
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
        self.heading.set_text("Сейчас · " + self.games[current]["title"][:37]
                              if current is not None else f"Итоговый топ-{len(top)}")
        self.stats.set_text(f"Оценок {count}    Лайки {len(r.likes)}    Дизлайки {len(r.dislikes)}")
        a.scatter(*xy.T, c=[self.colors[g] for g in self.genres], s=68,
                  edgecolors="white", linewidths=1.1, zorder=2)
        for group, marker, color in [(r.likes, "P", "#118362"), (r.dislikes, "X", "#c32e50")]:
            if group:
                a.scatter(*xy[group].T, marker=marker, c=color, edgecolors="white",
                          linewidths=1.2, s=160, zorder=4)
        if current is not None:
            a.scatter(*xy[current], s=240, edgecolors="#15243e", facecolors="none",
                      linewidths=2, zorder=5)
        for j,(i,_) in enumerate(top,1):
            a.annotate(str(j),xy[i],xytext=(7,7),textcoords="offset points",size=9,
                       weight="bold",color="white",bbox=dict(boxstyle="circle,pad=.23",
                       fc="#5742c4",ec="white"),zorder=8)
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
        b = self.side
        b.clear()
        b.set_facecolor("#f5f7fb")
        labels = ["Описание", "Жанры", "Теги", "Механики", "Темп", "Сложность", "Донат"]
        b.barh(labels, r.w, height=.54, color="#6553d9")
        b.scatter(r.prior, labels, marker="|", color="#172341", s=125, zorder=3)
        b.set_xlim(0, max(.3, max(r.w), max(r.prior))*1.28)
        b.invert_yaxis()
        b.set_xticks([])
        b.spines[:].set_visible(False)
        b.tick_params(axis="y", colors="#445574", length=0, labelsize=9)
        b.set_title("Веса признаков    |    старт", loc="left", fontsize=11, color="#18243c")
        for j,w in enumerate(r.w):
            b.text(w+.008,j,f"{w:.1%}",va="center",size=9,color="#283952")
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


def play(df, blocks, preferred_genres=(), n_questions=None, k=None, alpha=DESCRIPTION_WEIGHT, show_pca=True):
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
    ranker = Ranker(games, blocks, preferred_genres, alpha)
    chart = LivePCA(ranker, games) if show_pca else None
    ask = chart.read if chart else input
    print("1 — интересно, 0 — неинтересно. Для досрочного результата введи q.")
    for turn in range(n_questions):
        i, _ = ranker.ranking()[0]
        g = games[i]
        if chart:
            chart.update(current=i)
        print(f"\n[{turn+1}/{n_questions}] {g['title']}  ·  {', '.join(g['genres'])}")
        print(g["description"])
        print("Темп",g["pace"],"из 4  ·  Сложность",g["difficulty"],"из 4  ·  Донат",
              "есть" if g["has_donation"] else "нет")
        while True:
            answer = ask("Твоя оценка (0/1) > ").strip().lower()
            if answer in {"0","1","q","й"}:
                break
            print("Введи 0, 1 или q.")
        if answer in {"q","й"}:
            ranker.seen.add(i)
            break
        ranker.feedback(i, int(answer))

    top = ranker.ranking()[:k]
    if not ranker.likes and not ranker.dislikes and not ranker.start:
        print("Пока нет предпочтений. Показываю исходный порядок каталога.")
    elif not ranker.likes and not ranker.start:
        print("Пока есть только дизлайки. Выбраны игры, наименее похожие на отклонённые.")
    print(f"\nТоп-{len(top)} из непросмотренных игр")
    for j,(i,score) in enumerate(top,1):
        g = games[i]
        print(f"\n{j}. {g['title']}  ·  {', '.join(g['genres'])}  ·  балл {score:.3f}")
        print(g["description"])
    print("\nВес признаков до и после оценок")
    for name,before,after in zip(NAMES,ranker.prior,ranker.w):
        print(f"{name:15} {before:6.1%} → {after:6.1%}")
    if not ranker.training_pairs:
        print("Для подбора весов пока мало разных реакций. Учтены доступные предпочтения.")
    if chart:
        chart.finish(top)
    return [dict(games[i],score=score) for i,score in top]


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Персональный подбор игр")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--tfidf",action="store_true",help="Пробный запуск без загрузки MiniLM")
    mode.add_argument("--fresh",action="store_true",help="Заново вычислить признаки MiniLM, игнорируя архив")
    parser.add_argument("--no-pca", action="store_true", help="Только терминал")
    args = parser.parse_args()
    file = ROOT / "games_features.json"
    if not file.exists():
        raise SystemExit(f"Положите каталог игр рядом со скриптом: {file}")
    games = json.loads(file.read_text(encoding="utf-8-sig"))
    blocks = load_blocks(games, "tfidf" if args.tfidf else "fresh" if args.fresh else "auto")
    available = sorted({x for g in games for x in g["genres"]})
    print("Жанры —", ", ".join(available))
    while True:
        raw = input("Любимые жанры через запятую или Enter для пропуска > ")
        names = {x.strip().casefold() for x in raw.split(",") if x.strip()}
        genres = [x for x in available if x.casefold() in names]
        if len(genres) == len(names):
            break
        print("Выбери жанры из списка.")
    play(games, blocks, preferred_genres=genres, show_pca=not args.no_pca)


if __name__ == "__main__":
    main()
