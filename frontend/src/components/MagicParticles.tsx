"use client";
import { useEffect, useRef } from "react";

export function MagicParticles({
  burst,
  reduced,
}: {
  burst: number;
  reduced: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (reduced) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let frame = 0;
    let raf = 0;
    let width = 1,
      height = 1;
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      width = box.width;
      height = box.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    const motes = Array.from({ length: 44 }, (_, i) => ({
      phase: i * 2.399,
      speed: 0.17 + (i % 7) * 0.023,
      radius: 0.7 + (i % 3) * 0.55,
    }));
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const t = frame++ / 60;
      motes.forEach((m, i) => {
        const x =
          width * 0.49 +
          Math.sin(m.phase + t * m.speed) * width * (0.16 + (i % 4) * 0.025);
        const y =
          height *
          (0.15 + ((((m.phase * 0.11 - t * 0.025) % 0.7) + 0.7) % 0.7));
        ctx.globalAlpha = 0.25 + Math.sin(t * 1.5 + m.phase) ** 2 * 0.65;
        ctx.fillStyle = i % 3 ? "#ffcf69" : "#cda3ff";
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 9;
        ctx.beginPath();
        ctx.arc(x, y, m.radius, 0, Math.PI * 2);
        ctx.fill();
      });
      if (burst && frame < 60) {
        const progress = frame / 60;
        for (let i = 0; i < 24; i++) {
          ctx.globalAlpha = (1 - progress) * 0.9;
          ctx.fillStyle = "#ffdc72";
          ctx.beginPath();
          ctx.arc(
            width * (0.48 + progress * 0.33) +
              Math.sin(i * 2.4) * 55 * progress,
            height * (0.5 + progress * 0.12) +
              Math.cos(i * 2.4) * 60 * progress,
            2,
            0,
            Math.PI * 2,
          );
          ctx.fill();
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
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [burst, reduced]);
  return <canvas ref={ref} className="magic-particles" aria-hidden="true" />;
}
