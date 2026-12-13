"""Воспроизводимая оценка персонального ранжирования из recommended.py (Трек 3).

Запуск одной командой:
    python evaluate.py --tfidf        # быстрый запуск на CPU без скачивания MiniLM
    python evaluate.py                # авто-режим (game_embeddings.npz или MiniLM)
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
import numpy as np

from recommended import DESCRIPTION_WEIGHT, LEGACY_NAMES, Ranker, load_blocks

K = 5
N_FEEDBACK = 10


def precision_at_k(ranked_indices: list[int], relevant_ids: set[int], games: list[dict], k: int = K) -> float:
    top_k = ranked_indices[:k]
    if len(top_k) < k:
        raise ValueError(f"В выдаче меньше {k} кандидатов: {len(top_k)}")
    hits = sum(1 for idx in top_k if games[idx]["id"] in relevant_ids)
    return hits / k


def evaluate_profile(
    user: dict,
    games: list[dict],
    blocks: dict[str, np.ndarray],
    train_indices: list[int],
    eval_indices: list[int],
    n_feedback: int = N_FEEDBACK,
    k: int = K,
) -> dict:
    train_set = set(train_indices)
    eval_set = set(eval_indices)
    rel_train = set(user["relevant_train_ids"])
    rel_eval = set(user["relevant_eval_ids"])

    # Фиксированный порядок каталога (одинаковый для всех пользователей)
    baseline_p5 = precision_at_k(eval_indices, rel_eval, games, k=k)

    # Персональный Ranker из recommended.py
    ranker = Ranker(games, blocks, genres=user["selected_genres"], alpha=DESCRIPTION_WEIGHT)

    # Замер Precision@5 до обратной связи (t = 0)
    t0 = time.perf_counter()
    eval_order_0 = [idx for idx, _ in ranker.ranking() if idx in eval_set]
    t0_ms = (time.perf_counter() - t0) * 1000.0
    p5_start = precision_at_k(eval_order_0, rel_eval, games, k=k)

    # Обратная связь строго на train_indices (eval_indices не используются!)
    for _ in range(n_feedback):
        train_candidates = [idx for idx, _ in ranker.ranking() if idx in train_set]
        if not train_candidates:
            break
        shown_idx = train_candidates[0]
        label = int(games[shown_idx]["id"] in rel_train)
        ranker.feedback(shown_idx, label)

    # Замер Precision@5 и времени расчёта после n_feedback ответов
    t1 = time.perf_counter()
    eval_order_end = [idx for idx, _ in ranker.ranking() if idx in eval_set]
    eval_ms = (time.perf_counter() - t1) * 1000.0
    p5_end = precision_at_k(eval_order_end, rel_eval, games, k=k)

    return {
        "user_id": user["user_id"],
        "group": user["group"],
        "selected_genres": user["selected_genres"],
        "baseline_p5": baseline_p5,
        "ranker_start_p5": p5_start,
        "ranker_end_p5": p5_end,
        "delta_vs_baseline": p5_end - baseline_p5,
        "latency_ms": eval_ms,
        "start_latency_ms": t0_ms,
        "likes": len(ranker.likes),
        "dislikes": len(ranker.dislikes),
        "training_pairs": ranker.training_pairs,
        "weights": {name: float(w) for name, w in zip(LEGACY_NAMES, ranker.w)},
        "eval_top5_titles": [games[idx]["title"] for idx in eval_order_end[:k]],
    }


def main():
    parser = argparse.ArgumentParser(description="Оценка Precision@5 для recommended.py")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--tfidf", action="store_true", help="Быстрый режим TF-IDF без загрузки MiniLM")
    mode.add_argument("--fresh", action="store_true", help="Пересчитать MiniLM с нуля")
    parser.add_argument("--steps", type=int, default=N_FEEDBACK, help="Число шагов обратной связи")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent
    games = json.loads((root / "games_features.json").read_text(encoding="utf-8-sig"))
    test_data = json.loads((root / "test_users.json").read_text(encoding="utf-8"))

    id_to_idx = {g["id"]: i for i, g in enumerate(games)}
    train_indices = [id_to_idx[gid] for gid in test_data["train_ids"]]
    eval_indices = [id_to_idx[gid] for gid in test_data["eval_ids"]]

    load_mode = "tfidf" if args.tfidf else ("fresh" if args.fresh else "auto")
    blocks = load_blocks(games, load_mode)

    results = [
        evaluate_profile(u, games, blocks, train_indices, eval_indices, n_feedback=args.steps, k=K)
        for u in test_data["users"]
    ]

    print(f"\nОценка Precision@{K} (режим={load_mode}, шагов обратной связи={args.steps}, eval={len(eval_indices)} игр)\n")
    print(f"{'Профиль':28s} | {'Группа':10s} | {'Baseline':8s} | {'t=0':6s} | {'t=end':6s} | {'Δ vs Base':9s} | {'Время (мс)':10s}")
    print("-" * 92)
    for r in results:
        print(
            f"{r['user_id']:28s} | {r['group']:10s} | {r['baseline_p5']:8.2f} | "
            f"{r['ranker_start_p5']:6.2f} | {r['ranker_end_p5']:6.2f} | "
            f"{r['delta_vs_baseline']:+9.2f} | {r['latency_ms']:10.3f}"
        )
    print("-" * 92)
    print(
        f"{'СРЕДНЕЕ':28s} | {'all':10s} | "
        f"{np.mean([r['baseline_p5'] for r in results]):8.2f} | "
        f"{np.mean([r['ranker_start_p5'] for r in results]):6.2f} | "
        f"{np.mean([r['ranker_end_p5'] for r in results]):6.2f} | "
        f"{np.mean([r['delta_vs_baseline'] for r in results]):+9.2f} | "
        f"{np.mean([r['latency_ms'] for r in results]):10.3f}"
    )


if __name__ == "__main__":
    main()
