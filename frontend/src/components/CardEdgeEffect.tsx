"use client";

import { useEffect, useRef } from "react";
import type { MotionValue } from "motion/react";

// Procedural animation follows the live card's rounded perimeter, including during drag.
export function CardEdgeEffect({
  offset,
  reduced,
  departing,
}: {
  offset: MotionValue<number>;
  reduced: boolean;
  departing: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || reduced) return;
    let raf = 0,
      width = 0,
      height = 0;
    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
      const lengths = [
        w - 2 * r,
        (Math.PI * r) / 2,
        h - 2 * r,
        (Math.PI * r) / 2,
        w - 2 * r,
        (Math.PI * r) / 2,
        h - 2 * r,
        (Math.PI * r) / 2,
      ];
      const perimeter = lengths.reduce((a, b) => a + b, 0);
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
      const color = offset.get() < -20 ? "#c29aff" : "#ffda70";
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.lineWidth = 1.2 + strength * 1.5;
      ctx.shadowBlur = 8 + strength * 15;
      for (let beam = 0; beam < 3; beam++) {
        for (let segment = 0; segment < 24; segment++) {
          const d = time * (departing ? 0.65 : 0.26) + beam * 570 - segment * 5;
          const a = point(d),
            b = point(d - 5);
          ctx.globalAlpha = (1 - segment / 24) * (0.25 + strength * 0.75);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      ctx.clearRect(0, 0, width, height);
    };
  }, [offset, reduced, departing]);
  return <canvas ref={ref} className="card-edge-effect" aria-hidden="true" />;
}
