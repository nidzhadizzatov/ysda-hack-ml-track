"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Icon } from "@gravity-ui/uikit";
import { Puzzle } from "@gravity-ui/icons";
import type { Game } from "@/lib/catalog";

/** Large cover: a sharp 128px catalog icon on its own blurred colours. */
export function Cover({
  game,
  className = "",
  eager = false,
}: {
  game: Game;
  className?: string;
  eager?: boolean;
}) {
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => setUnavailable(false), [game.image]);
  if (!game.image || unavailable)
    return (
      <span className={`cover-image cover-missing ${className}`}>
        <Icon data={Puzzle} size={48} />
        <span>Обложка пока недоступна</span>
      </span>
    );
  const image = (sizes: string, imageClass?: string) => (
    <Image
      className={imageClass}
      src={game.image}
      fill
      sizes={sizes}
      quality={85}
      alt=""
      draggable={false}
      loading={eager ? "eager" : "lazy"}
      onError={() => setUnavailable(true)}
    />
  );
  if (game.imageKind === "icon")
    return (
      <span className={`cover-image cover-game-icon ${className}`}>
        {image("128px", "game-cover-backdrop")}
        <span className="game-cover-mark">{image("128px")}</span>
      </span>
    );
  return (
    <span className={`cover-image ${className}`}>
      {image("(max-width: 680px) 75vw, 410px")}
    </span>
  );
}

/** Small square icon for lists, dialogs and the map. */
export function GameIcon({ game, size }: { game: Game; size: number }) {
  return (
    <span className="game-icon" style={{ width: size, height: size }}>
      {game.image ? (
        <Image
          src={game.image}
          fill
          sizes={`${size}px`}
          quality={85}
          alt=""
          draggable={false}
        />
      ) : (
        <Icon data={Puzzle} size={size / 2} />
      )}
    </span>
  );
}
