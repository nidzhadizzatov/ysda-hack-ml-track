"""Улучшенный рекомендательный движок для решения задачи Cold Start (Трек 3: Вовлечение и возвращение).

Содержит:
1. Загрузку признаков (TF-IDF без внешних моделей, MiniLM 384-D или готовый .npz).
2. OriginalRanker — базовую версию из recommended.py для честного сравнения.
3. ColdStartRanker — доработанную версию для холодного старта:
   - Max-Min Diversity Probing (активное зондирование разнообразных кластеров при отсутствии лайков и жанров);
   - Затухающий Exploration-бонус (MMR) на первых шагах;
   - Асимметричный учёт дизлайков и плавное затухание начального жанрового приора;
   - BPR Loss для адаптации весов 7 блоков признаков (описание, жанры, теги, механики, темп, сложность, донат).
4. GuestProfileStore — локальное сохранение гостевого профиля, списка избранного и журнала событий в JSON.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import json
import numpy as np

NAMES = ("description", "genres", "tags", "mechanics", "pace", "difficulty", "has_donation")
RU_LABELS = ["Описание", "Жанры", "Теги", "Механики", "Темп", "Сложность", "Донат"]
DESCRIPTION_WEIGHT = 0.4
MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"


def unit_rows(matrix: np.ndarray) -> np.ndarray:
    X = np.asarray(matrix, dtype=np.float64)
    if X.ndim != 2 or not np.isfinite(X).all():
        raise ValueError("Нужна конечная двумерная матрица признаков.")
    return X / np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-12)


def softmax(z: np.ndarray) -> np.ndarray:
    p = np.exp(z - z.max())
    return p / p.sum()


def load_blocks(games: list[dict], mode: str = "auto", root: Path | None = None) -> dict[str, np.ndarray]:
    """Строит 7 блоков признаков для каталога игр."""
    root = root or Path(__file__).resolve().parent
    if mode == "auto":
        ids = [g["id"] for g in games]
        for name in ("game_embeddings.npz", "game_vectors.npz"):
            path = root / name
            if not path.exists():
                continue
            with np.load(path, allow_pickle=False) as data:
                if not set((*NAMES, "ids")).issubset(data.files):
                    continue
                pos = {k: i for i, k in enumerate(data["ids"].tolist())}
                if len(pos) == len(ids) and set(ids) == set(pos):
                    rows = [pos[k] for k in ids]
                    return {k: data[k][rows] for k in NAMES}

    descriptions = [g["description"] for g in games]
    if mode in ("tfidf", "auto"):
        from sklearn.feature_extraction.text import TfidfVectorizer
        text = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5)).fit_transform(descriptions).toarray()
    elif mode == "minilm":
        from sentence_transformers import SentenceTransformer
        text = SentenceTransformer(MODEL_NAME, device="cpu").encode(descriptions, normalize_embeddings=True)
    else:
        raise ValueError(f"Неизвестный режим load_blocks: {mode}")

    blocks: dict[str, np.ndarray] = {"description": text}
    for key in NAMES[1:]:
        values = [g[key] if isinstance(g[key], list) else [g[key]] for g in games]
        vocab = sorted({v for row in values for v in row})
        blocks[key] = np.array([[v in row for v in vocab] for row in values], dtype=np.float32)
    return blocks


class OriginalRanker:
    """Базовый Ranker из recommended.py (без cold-start улучшений) для сравнения."""

    def __init__(self, games: list[dict], blocks: dict[str, np.ndarray], genres=(), alpha: float = DESCRIPTION_WEIGHT):
        xs = [unit_rows(blocks[k]) for k in NAMES]
        self.games = games
        self.blocks = xs
        self.sim = np.stack([x @ x.T for x in xs], axis=-1)
        self.prior = np.array([alpha] + [(1 - alpha) / (len(xs) - 1)] * (len(xs) - 1))
        self.w = self.prior.copy()
        self.start = [i for i, g in enumerate(games) if set(g["genres"]).intersection(genres)]
        self.likes: list[int] = []
        self.dislikes: list[int] = []
        self.seen: set[int] = set()
        self.training_pairs = 0

    def profile_coefficients(self, omit=()):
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

    def feedback(self, i: int, value: int):
        if i in self.seen or value not in (0, 1):
            raise ValueError("Нужна новая игра и ответ 0 или 1.")
        self.seen.add(i)
        (self.likes if value else self.dislikes).append(i)
        self.fit_weights()

    def fit_weights(self):
        diffs = []
        for pos in self.likes:
            for neg in self.dislikes:
                f = self.features(omit=(pos, neg))
                diff = f[pos] - f[neg]
                if np.linalg.norm(diff) > 1e-10:
                    diffs.append(diff)
        self.training_pairs = len(diffs)
        self.w = self.prior.copy()
        if not diffs:
            return
        D = np.array(diffs)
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

    def ranking(self, candidate_indices=None, eval_mode: bool = False):
        scores = self.features() @ self.w
        allowed = set(range(len(self.games))) if candidate_indices is None else set(candidate_indices)
        order = np.argsort(-scores, kind="stable")
        return [(int(i), float(scores[i])) for i in order if i in allowed and i not in self.seen]


class ColdStartRanker(OriginalRanker):
    """Улучшенный ранжировщик с активным исследованием (Max-Min Diversity) и MMR для Cold Start."""

    def __init__(
        self,
        games: list[dict],
        blocks: dict[str, np.ndarray],
        genres=(),
        alpha: float = DESCRIPTION_WEIGHT,
        neg_weight: float = 0.7,
        explore_steps: int = 6,
        tau: float = 2.5,
    ):
        super().__init__(games, blocks, genres=genres, alpha=alpha)
        self.neg_weight = neg_weight
        self.explore_steps = explore_steps
        self.tau = tau
        # Предвычисляем полную матрицу сходства с начальными весами для быстрого зондирования
        self.base_sim = np.einsum("ijk,k->ij", self.sim, self.prior)

    def profile_coefficients(self, omit=()):
        chosen = [i for i in self.start if i not in omit]
        plus = [i for i in self.likes if i not in omit]
        minus = [i for i in self.dislikes if i not in omit]
        c = np.zeros(len(self.sim))
        if chosen:
            # Плавное затухание начального жанрового приора по мере накопления реальных лайков
            prior_strength = 1.0 / (1.0 + 0.35 * len(plus))
            c[chosen] = prior_strength / len(chosen)
        c[plus] += 1.0
        c[minus] -= self.neg_weight
        denom = max(1.0, len(plus) + self.neg_weight * len(minus) + (1.0 if chosen else 0.0))
        return c / denom

    def _current_sim_matrix(self) -> np.ndarray:
        return np.einsum("ijk,k->ij", self.sim, self.w)

    def ranking(self, candidate_indices=None, eval_mode: bool = False):
        """Возвращает отранжированный список (index, score).

        Если eval_mode=True (оценка на отложенной выборке Precision@5),
        используется чистое ранжирование по обученному профилю без exploration-бонуса.
        """
        allowed = list(range(len(self.games))) if candidate_indices is None else list(candidate_indices)
        unseen = [i for i in allowed if i not in self.seen]
        if not unseen:
            return []

        profile_scores = self.features() @ self.w
        if eval_mode:
            # Если совсем нет сигналов (шаг 0 у cold start), возвращаем порядок от медоида
            if not self.start and not self.likes and not self.dislikes:
                mean_sim = self.base_sim[np.ix_(unseen, unseen)].mean(axis=1)
                order = np.argsort(-mean_sim, kind="stable")
                return [(int(unseen[idx]), float(mean_sim[idx])) for idx in order]
            order = np.argsort(-profile_scores[unseen], kind="stable")
            return [(int(unseen[idx]), float(profile_scores[unseen[idx]])) for idx in order]

        step = len(self.likes) + len(self.dislikes)
        sim_mat = self._current_sim_matrix()

        # Режим 1: Чистый Cold Start (нет ни жанров, ни лайков) -> Max-Min Diversity Probing
        if not self.start and not self.likes:
            if not self.seen:
                # Шаг 0: выбираем медоид (наиболее центральную игру среди кандидатов)
                centrality = sim_mat[np.ix_(unseen, unseen)].mean(axis=1)
                order = np.argsort(-centrality, kind="stable")
                return [(int(unseen[idx]), float(centrality[idx])) for idx in order]
            seen_list = list(self.seen)
            max_sim_to_seen = sim_mat[np.ix_(unseen, seen_list)].max(axis=1)
            diversity_score = 1.0 - max_sim_to_seen
            # Учитываем накопленные дизлайки + максимальное разнообразие от уже показанных
            combined = 0.65 * diversity_score + 0.35 * profile_scores[unseen]
            order = np.argsort(-combined, kind="stable")
            return [(int(unseen[idx]), float(combined[idx])) for idx in order]

        # Режим 2: Ранние шаги с наличием профиля -> затухающий MMR Exploration
        if step < self.explore_steps and self.seen:
            lam0 = 0.20 if self.start else 0.40
            lam = lam0 * float(np.exp(-step / self.tau))
            seen_list = list(self.seen)
            max_sim_to_seen = sim_mat[np.ix_(unseen, seen_list)].max(axis=1)
            diversity_score = 1.0 - max_sim_to_seen
            combined = (1.0 - lam) * profile_scores[unseen] + lam * diversity_score
            order = np.argsort(-combined, kind="stable")
            return [(int(unseen[idx]), float(combined[idx])) for idx in order]

        # Режим 3: Основное ранжирование (Exploitation)
        order = np.argsort(-profile_scores[unseen], kind="stable")
        return [(int(unseen[idx]), float(profile_scores[unseen[idx]])) for idx in order]


class GuestProfileStore:
    """Локальное хранилище гостевого профиля (аналог localStorage/SQLite) без доступа к чужим аккаунтам."""

    def __init__(self, user_id: str = "guest_local", selected_genres: list[str] | None = None):
        self.user_id = user_id
        self.selected_genres = list(selected_genres or [])
        self.likes: list[int] = []
        self.dislikes: list[int] = []
        self.seen: list[int] = []
        self.favorites: list[int] = []
        self.events: list[dict] = []

    def log_event(self, event_type: str, game_id: int, extra: dict | None = None):
        entry = {
            "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "event": event_type,
            "game_id": int(game_id),
        }
        if extra:
            entry.update(extra)
        self.events.append(entry)

    def record_feedback(self, game_id: int, liked: bool):
        if game_id not in self.seen:
            self.seen.append(game_id)
        if liked:
            if game_id not in self.likes:
                self.likes.append(game_id)
            if game_id not in self.favorites:
                self.favorites.append(game_id)
        else:
            if game_id not in self.dislikes:
                self.dislikes.append(game_id)
        self.log_event("like" if liked else "dislike", game_id)

    def record_launch(self, game_id: int, url: str):
        self.log_event("launch", game_id, {"url": url})

    def update_genres(self, genres: list[str]):
        self.selected_genres = list(genres)
        self.log_event("update_genres", -1, {"genres": self.selected_genres})

    def reset(self):
        self.selected_genres = []
        self.likes = []
        self.dislikes = []
        self.seen = []
        self.favorites = []
        self.events = []

    def save(self, path: str | Path):
        data = {
            "user_id": self.user_id,
            "selected_genres": self.selected_genres,
            "likes": self.likes,
            "dislikes": self.dislikes,
            "seen": self.seen,
            "favorites": self.favorites,
            "events": self.events,
        }
        Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, path: str | Path) -> "GuestProfileStore":
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        store = cls(user_id=data["user_id"], selected_genres=data.get("selected_genres", []))
        store.likes = data.get("likes", [])
        store.dislikes = data.get("dislikes", [])
        store.seen = data.get("seen", [])
        store.favorites = data.get("favorites", [])
        store.events = data.get("events", [])
        return store
