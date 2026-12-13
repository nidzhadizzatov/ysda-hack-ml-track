"use client";

import { motion } from "motion/react";
import { Icon } from "@gravity-ui/uikit";
import {
  Check,
  ChevronRight,
  Heart,
  PlayFill,
  SparklesFill,
} from "@gravity-ui/icons";
import { findGame, genreTitle, type Game } from "@/lib/catalog";
import { Cover, GameIcon } from "./Cover";

/** A game in the final picks or in the personal deck. */
export function GameTile({
  game,
  index,
  reduced,
  onLaunch,
  pick,
}: {
  game: Game;
  index: number;
  reduced: boolean;
  onLaunch: () => void;
  /** Present only on the final picks. */
  pick?: {
    saved: boolean;
    busy: boolean;
    onSave: () => void;
    onExplain: () => void;
  };
}) {
  const similar = (game.similarIds ?? [])
    .map((id) => findGame(id))
    .filter((item): item is Game => Boolean(item));
  return (
    <motion.article
      className={`collection-card ${pick ? "result-card" : ""}`}
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.35,
        delay: reduced ? 0 : Math.min(index, 6) * 0.045,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      <Cover game={game} />
      {pick && (
        <span className="tile-place" aria-hidden="true">
          {index + 1}
        </span>
      )}
      {game.age && <span className="tile-age">{game.age}</span>}
      <div className="collection-copy">
        <h2 title={game.title}>{game.title}</h2>
        <span className="collection-genre">
          {game.genres.map(genreTitle).join(", ")}
        </span>
        <p>{game.description}</p>
        {pick && game.reason && (
          <button
            className="tile-reason"
            onClick={pick.onExplain}
            aria-label={`Почему эта игра: ${game.title}. ${game.reason}`}
          >
            {similar.length ? (
              <>
                <span className="reason-icons">
                  {similar.map((item) => (
                    <GameIcon key={item.id} game={item} size={28} />
                  ))}
                </span>
                <span>
                  {similar.length > 1
                    ? "Похожа на игры из колоды"
                    : "Похожа на игру из колоды"}
                </span>
              </>
            ) : (
              <>
                <Icon data={SparklesFill} size={16} />
                <span>{game.reason}</span>
              </>
            )}
            <Icon data={ChevronRight} size={14} />
          </button>
        )}
        <div className="tile-actions">
          <button
            className="play-button"
            onClick={onLaunch}
            aria-label={`Играть: ${game.title}`}
          >
            <Icon data={PlayFill} size={16} />
            Играть
          </button>
          {pick && (
            <button
              className="result-save"
              onClick={pick.onSave}
              disabled={pick.busy || pick.saved}
              aria-label={
                pick.saved
                  ? `В твоей колоде: ${game.title}`
                  : `Добавить в колоду: ${game.title}`
              }
            >
              <Icon data={pick.saved ? Check : Heart} size={16} />
              {pick.saved ? "В твоей колоде" : "В колоду"}
            </button>
          )}
        </div>
      </div>
    </motion.article>
  );
}
