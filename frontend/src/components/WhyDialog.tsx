"use client";

import { useState } from "react";
import { Icon } from "@gravity-ui/uikit";
import { ChevronDown } from "@gravity-ui/icons";
import { findGame, genreTitle, type Game } from "@/lib/catalog";
import { AppDialog } from "./AppDialog";
import { GameIcon } from "./Cover";

const FACTORS: Record<string, string> = {
  "Yandex quality": "Оценка Яндекса",
  "Users quality": "Оценки игроков",
};
const number = new Intl.NumberFormat("ru-RU", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
  signDisplay: "negative", // no "-0,000"
});

export function WhyDialog({
  game: selected,
  onClose,
  reduced,
}: {
  game: Game | null;
  onClose: () => void;
  reduced: boolean;
}) {
  // Keep the content in place while the dialog fades out.
  const [game, setGame] = useState(selected);
  if (selected && selected !== game) setGame(selected);
  const similar = (game?.similarIds ?? [])
    .map((id) => findGame(id))
    .filter((item): item is Game => Boolean(item));
  const factors = Object.entries(game?.components ?? {}).sort(
    (a, b) => b[1] - a[1],
  );
  const largest = Math.max(...factors.map(([, value]) => Math.abs(value)), 0);
  return (
    <AppDialog
      open={Boolean(selected)}
      onClose={onClose}
      label="Почему эта игра"
      reduced={reduced}
    >
      <h2>Почему эта игра</h2>
      {game && (
        <>
          <div className="why-header">
            <GameIcon game={game} size={64} />
            <div>
              <strong>{game.title}</strong>
              <span>{game.genres.map(genreTitle).join(" · ")}</span>
            </div>
          </div>
          <p className="why-reason">{game.reason}</p>
          {similar.length > 0 && (
            <ul className="why-similar" aria-label="Похожие игры из колоды">
              {similar.map((item) => (
                <li key={item.id}>
                  <GameIcon game={item} size={40} />
                  <span>{item.title}</span>
                </li>
              ))}
            </ul>
          )}
          {factors.length > 0 && (
            <details className="score-details">
              <summary>
                Подробнее о расчёте <Icon data={ChevronDown} size={16} />
              </summary>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Фактор</th>
                    <th scope="col">Вклад</th>
                  </tr>
                </thead>
                <tbody>
                  {factors.map(([name, value]) => (
                    <tr key={name}>
                      <td>{FACTORS[name] ?? name}</td>
                      <td>
                        <span className="factor-bar" aria-hidden="true">
                          <i
                            className={value < 0 ? "negative" : undefined}
                            style={{
                              width: `${largest ? (Math.abs(value) / largest) * 100 : 0}%`,
                            }}
                          />
                        </span>
                        {number.format(value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                Сумма вкладов задаёт место игры в подборке. Это не вероятность
                того, что игра понравится.
              </p>
            </details>
          )}
        </>
      )}
      <div className="dialog-footer">
        <button className="modal-primary" onClick={onClose}>
          Вернуться к игре
        </button>
      </div>
    </AppDialog>
  );
}
