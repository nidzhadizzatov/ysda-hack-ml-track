"use client";

import Image from "next/image";
import { motion } from "motion/react";
import type { Game } from "@/lib/catalog";

export function DeckStack({
  count,
  face,
  reduced,
  personal = false,
}: {
  count: number;
  face?: Game;
  reduced: boolean;
  personal?: boolean;
}) {
  return (
    <span
      className={`physical-stack ${count === 0 ? "stack-empty" : ""}`}
      data-card-count={count}
      aria-hidden="true"
    >
      {Array.from({ length: Math.min(count, 7) }, (_, index) => {
        const depth = Math.min(count, 7) - 1 - index;
        return (
          <motion.span
            key={index}
            className={`physical-card ${depth === 0 ? "physical-top" : ""}`}
            initial={false}
            animate={{ x: -depth * 3.2, y: depth * 4.5, rotate: -depth * 0.6 }}
            transition={{
              duration: reduced ? 0 : 0.38,
              type: "spring",
              stiffness: 180,
              damping: 23,
            }}
          >
            {face ? (
              <>
                <span className="physical-cover">
                  <Image src={face.image} fill sizes="220px" alt="" />
                </span>
                <span className="physical-title">{face.title}</span>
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
          {personal ? "Здесь будет твоя первая игра" : "Все карты открыты"}
        </span>
      )}
    </span>
  );
}
