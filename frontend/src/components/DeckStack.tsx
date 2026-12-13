"use client";

import Image from "next/image";
import { Icon } from "@gravity-ui/uikit";
import { Puzzle } from "@gravity-ui/icons";
import { motion } from "motion/react";
import type { Game } from "@/lib/catalog";

type DeckProps = { reduced: boolean } & (
  { personal: true; cards: Game[] } | { personal?: false; count: number }
);

export function DeckStack(props: DeckProps) {
  const { reduced } = props;
  const count = props.personal ? props.cards.length : props.count;
  // Both stacks render bottom to top. Personal cards retain their own identity.
  const layers: { key: string; game?: Game }[] = props.personal
    ? props.cards.slice(-7).map((game) => ({ key: game.id, game }))
    : Array.from({ length: Math.min(count, 7) }, (_, index) => ({
        key: `new-${index}`,
      }));
  return (
    <span
      className={`physical-stack ${count === 0 ? "stack-empty" : ""}`}
      data-card-count={count}
      aria-hidden="true"
    >
      {layers.map(({ key, game }, index) => {
        const depth = layers.length - 1 - index;
        return (
          <motion.span
            key={key}
            data-game-id={game?.id}
            className={`physical-card ${depth === 0 ? "physical-top" : ""}`}
            initial={false}
            // Relative to the card, so the small pile on a phone stays compact.
            animate={{
              x: `${-depth * 1.9}%`,
              y: `${depth * 1.8}%`,
              rotate: -depth * 0.6,
            }}
            transition={{
              duration: reduced ? 0 : 0.38,
              type: "spring",
              stiffness: 180,
              damping: 23,
            }}
          >
            {game ? (
              <>
                <span
                  className={`physical-cover ${game.imageKind === "icon" ? "physical-cover-icon" : ""}`}
                >
                  {game.image && game.imageKind === "icon" ? (
                    <span className="physical-icon-mark">
                      <Image
                        src={game.image}
                        fill
                        sizes="128px"
                        quality={85}
                        alt=""
                      />
                    </span>
                  ) : game.image ? (
                    <Image src={game.image} fill sizes="220px" alt="" />
                  ) : (
                    <span className="deck-cover-missing">
                      <Icon data={Puzzle} size={36} />
                    </span>
                  )}
                </span>
                <span className="physical-title">{game.title}</span>
              </>
            ) : (
              <Image
                src="/assets/card-back.png"
                fill
                sizes="220px"
                quality={85}
                alt=""
              />
            )}
          </motion.span>
        );
      })}
      {count === 0 && (
        <span className="physical-empty">
          {props.personal ? "Первая игра появится здесь" : "Все карты открыты"}
        </span>
      )}
    </span>
  );
}
