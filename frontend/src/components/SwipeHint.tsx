"use client";

import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@gravity-ui/uikit";
import { HandPointUp, ArrowLeft, ArrowRight } from "@gravity-ui/icons";

const KEY = "next-game:swipe-hint:v1";
function rememberHint() {
  try {
    localStorage.setItem(KEY, "seen");
  } catch {
    /* optional */
  }
}

/** A first-visit gesture hint. Never captures the card's pointer events. */
export function SwipeHint({
  reduced,
  onCollection,
  anchorRef,
}: {
  reduced: boolean;
  onCollection: () => void;
  anchorRef: RefObject<HTMLDivElement | null>;
}) {
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  useEffect(() => {
    const place = () => {
      const box = anchorRef.current?.getBoundingClientRect();
      if (!box) return;
      const half = Math.min(160, (window.innerWidth - 32) / 2);
      setPosition({
        left: Math.max(
          half + 16,
          Math.min(window.innerWidth - half - 16, box.x + box.width / 2),
        ),
        top: Math.max(
          24,
          Math.min(window.innerHeight - 240, box.y + box.height * 0.24),
        ),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef]);
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      /* The hint still works without browser storage. */
    }
    setVisible(true);
    const dismiss = () => {
      setVisible(false);
      rememberHint();
    };
    const pointerdown = (event: PointerEvent) => {
      if ((event.target as Element).closest(".swipe-hint-actions")) return;
      dismiss();
    };
    const keydown = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" &&
        (event.target as Element).closest(".swipe-hint-actions")
      )
        return;
      if (["ArrowLeft", "ArrowRight", "Enter", "Escape"].includes(event.key))
        dismiss();
    };
    // Let the dealing animation finish before illustrating the gesture.
    const timer = setTimeout(dismiss, 8500);
    window.addEventListener("pointerdown", pointerdown);
    window.addEventListener("keydown", keydown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", pointerdown);
      window.removeEventListener("keydown", keydown);
    };
  }, []);
  if (!visible || !position) return null;
  return createPortal(
    <>
      <div className="swipe-hint-dimmer" aria-hidden="true" />
      <aside
        className={`swipe-hint ${reduced ? "swipe-hint-quiet" : ""}`}
        aria-label="Как выбирать игры"
        style={position}
      >
        <p className="swipe-hint-title">Выбирай одним движением</p>
        <div className="swipe-hint-gesture" aria-hidden="true">
          <span className="swipe-hint-track" />
          <span className="swipe-hint-hand">
            <Icon data={HandPointUp} size={56} />
          </span>
        </div>
        <div className="swipe-hint-copy">
          <span>
            <Icon data={ArrowLeft} size={18} />
            <span>
              <b>Влево</b>
              <small>Пропустить</small>
            </span>
          </span>
          <span>
            <span>
              <b>Вправо</b>
              <small>В колоду</small>
            </span>
            <Icon data={ArrowRight} size={18} />
          </span>
        </div>
        <div className="swipe-hint-actions">
          <button
            onClick={() => {
              rememberHint();
              setVisible(false);
            }}
          >
            Понятно
          </button>
          <button
            onClick={() => {
              rememberHint();
              onCollection();
            }}
          >
            Открыть колоду
          </button>
        </div>
      </aside>
    </>,
    document.body,
  );
}
