"""Проверка итоговой пятёрки на настоящем каталоге (1557 игр, готовые эмбеддинги).

Игроки смоделированы: отвечают «интересно», если у игры есть их любимый жанр.
Ответы получены только на показанные карточки, а в пятёрку попадают только
непросмотренные игры, поэтому оценённая игра не может попасть в проверку.
Жанр есть и среди признаков модели, так что это проверка механики подбора,
а не качества на реальных людях.

Кроме точности скрипт измеряет время расчёта выдачи и показывает пример для
защиты: какая игра поднялась после одного ответа и на каком она была месте.

Запуск: python evaluate_catalog.py
"""
import json
from pathlib import Path
from time import perf_counter

import numpy as np

from recommended import Ranker, load_blocks, load_catalog

ROOT = Path(__file__).parent
ANSWERS, TOP, RUNS = 10, 5, 30
PLAYERS = [
    ("Без предпочтений, любит головоломки", "Головоломки", []),
    ("Выбрал головоломки", "Головоломки", ["Головоломки"]),
    ("Без предпочтений, любит гонки", "Гоночные игры", []),
    ("Выбрал гонки", "Гоночные игры", ["Гоночные игры"]),
]


def places(r):
    """Место каждой непросмотренной игры в выдаче без разнообразия."""
    return {i: place for place, (i, _) in enumerate(r.ranking(diversity=False), 1)}


def example(games, blocks, template, genre):
    """Первая карточка выбранного жанра получает «В колоду»: кто поднялся в пятёрку."""
    r = Ranker(games, blocks, genres=[genre], seed=0, shared=template)
    liked = r.ranking(k=1)[0][0]
    before = places(r)
    r.feedback(liked, 1)
    after = places(r)
    risen = max((i for i in after if after[i] <= TOP), key=lambda i: before[i] - after[i])
    return {"genre": genre, "liked": games[liked]["title"], "risen": games[risen]["title"],
            "place_before": before[risen], "place_after": after[risen],
            "similarity": {name: round(float(value), 2)
                           for name, value in zip(r.names, r.sim[risen, liked])}}


def main():
    games = load_catalog(ROOT / "yandex_games_dataset.csv")
    blocks = load_blocks(games, "cached")
    template = Ranker(games, blocks, seed=0)
    result, times = [], []
    for name, taste, genres in PLAYERS:
        fits = np.array([taste in game["genres"] for game in games])
        scores = {"before_answers": [], "with_diversity": [], "final": []}
        for seed in range(RUNS):
            r = Ranker(games, blocks, genres=genres, seed=seed, shared=template)
            precision = lambda **kw: fits[[i for i, _ in r.ranking(k=TOP, **kw)]].mean()
            scores["before_answers"].append(precision(diversity=False))
            for _ in range(ANSWERS):
                i, _ = r.ranking(k=1)[0]
                r.feedback(i, int(fits[i]))
            scores["with_diversity"].append(precision(diversity=True))
            started = perf_counter()
            scores["final"].append(precision(diversity=False))
            times.append(perf_counter() - started)
        result.append({"player": name, "answers": ANSWERS, "runs": RUNS,
                       "random_at_5": round(float(fits.mean()), 3),
                       **{key + "_at_5": round(float(np.mean(v)), 3) for key, v in scores.items()}})
    report = {"players": result,
              "final_ranking_ms": round(float(np.median(times)) * 1000, 1),
              "examples": [example(games, blocks, template, genre)
                           for genre in ("Головоломки", "Гоночные игры")]}
    text = json.dumps(report, ensure_ascii=False, indent=2)
    print(text)
    (ROOT / "evaluation-catalog.json").write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
