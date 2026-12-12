"use client";

import { useEffect, useRef } from "react";
import type { MotionValue } from "motion/react";

// Procedural animation follows the live card's rounded perimeter, including during drag.
export function CardEdgeEffect({
  offset,
  reduced,
  departing,
  discarding = false,
}: {
  offset: MotionValue<number>;
  reduced: boolean;
  departing: boolean;
  discarding?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (reduced) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    let raf = 0,
      width = 0,
      height = 0;
    let lengths: number[] = [],
      perimeter = 1;
    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = width - 54,
        h = height - 54,
        corner = Math.PI * 15;
      lengths = [
        w - 60,
        corner,
        h - 60,
        corner,
        w - 60,
        corner,
        h - 60,
        corner,
      ];
      perimeter = lengths.reduce((a, b) => a + b, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    function point(distance: number) {
      const x = 27,
        y = 27,
        w = width - 54,
        h = height - 54,
        r = 30;
      let d = ((distance % perimeter) + perimeter) % perimeter;
      let side = 0;
      while (side < 7 && d > lengths[side]) d -= lengths[side++];
      if (side === 0) return { x: x + r + d, y };
      if (side === 2) return { x: x + w, y: y + r + d };
      if (side === 4) return { x: x + w - r - d, y: y + h };
      if (side === 6) return { x, y: y + h - r - d };
      const centers = [
        { x: x + w - r, y: y + r },
        { x: x + w - r, y: y + h - r },
        { x: x + r, y: y + h - r },
        { x: x + r, y: y + r },
      ];
      const c = centers[(side - 1) / 2];
      const angle = -Math.PI / 2 + (((side - 1) / 2) * Math.PI) / 2 + d / r;
      return { x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r };
    }
    const draw = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const strength = departing
        ? 1
        : Math.min(Math.abs(offset.get()) / 120, 1);
      const color = discarding || offset.get() < -20 ? "#c29aff" : "#ffda70";
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.lineWidth = 1.2 + strength * 1.5;
      ctx.shadowBlur = 5 + strength * 10;
      for (let beam = 0; beam < 2; beam++) {
        for (let segment = 0; segment < 18; segment++) {
          const d = time * (departing ? 0.65 : 0.26) + beam * 570 - segment * 5;
          const a = point(d),
            b = point(d - 5);
          ctx.globalAlpha = (1 - segment / 18) * (0.18 + strength * 0.82);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(draw);
    };
    document.addEventListener("visibilitychange", visibility);
    if (!document.hidden) raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      ctx.clearRect(0, 0, width, height);
    };
  }, [offset, reduced, departing, discarding]);
  return <canvas ref={ref} className="card-edge-effect" aria-hidden="true" />;
}
