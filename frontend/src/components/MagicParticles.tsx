"use client";
import { useEffect, useRef } from "react";
export type ArrivalEffect = { id: number; x: number; y: number };
export type DiscardEffect = ArrivalEffect & { height: number };
type Spark = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  age: number;
  color: string;
};
export function MagicParticles({
  arrival,
  discard,
  reduced,
}: {
  arrival: ArrivalEffect | null;
  discard?: DiscardEffect | null;
  reduced: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sparks = useRef<Spark[]>([]);
  useEffect(() => {
    if (
      !discard ||
      reduced ||
      !ref.current ||
      performance.now() - discard.id > 700
    )
      return;
    const box = ref.current.getBoundingClientRect();
    sparks.current = Array.from({ length: 18 }, (_, i) => ({
      x: discard.x - box.left + Math.cos(i * 2.399) * 24,
      y: discard.y - box.top + Math.sin(i * 2.399) * discard.height * 0.33,
      dx: -130 - i * 9,
      dy: Math.cos(i * 2.399) * 25 - 16,
      age: 0,
      color: i % 4 ? "#d2afff" : "#ffe2a6",
    }));
  }, [discard, reduced]);
  useEffect(() => {
    if (
      !arrival ||
      reduced ||
      !ref.current ||
      performance.now() - arrival.id > 700
    )
      return;
    const box = ref.current.getBoundingClientRect();
    sparks.current = Array.from({ length: 12 }, (_, i) => {
      const angle = i * 2.399;
      return {
        x: arrival.x - box.left,
        y: arrival.y - box.top,
        dx: Math.cos(angle) * (24 + i * 3),
        dy: Math.sin(angle) * 35 - 24,
        age: 0,
        color: i % 3 ? "#ffd885" : "#d6b3ff",
      };
    });
  }, [arrival, reduced]);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (reduced) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      sparks.current = [];
      return;
    }
    let raf = 0,
      width = 1,
      height = 1,
      last = 0,
      clock = 0;
    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (last && now - last < 1000 / 45) return;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      clock += dt;
      ctx.clearRect(0, 0, width, height);
      ctx.shadowBlur = 0;
      const count = width < 600 ? 12 : 24;
      for (let i = 0; i < count; i++) {
        const phase = i * 2.399;
        const x =
          width *
          (0.47 + Math.sin(phase + clock * (0.12 + (i % 4) * 0.02)) * 0.22);
        const y =
          height *
          (0.16 + ((((phase * 0.11 - clock * 0.018) % 0.68) + 0.68) % 0.68));
        ctx.globalAlpha = 0.15 + Math.sin(clock + phase) ** 2 * 0.3;
        ctx.fillStyle = i % 3 ? "#ffd885" : "#d6b3ff";
        ctx.beginPath();
        ctx.arc(x, y, 0.7 + (i % 3) * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      sparks.current = sparks.current.filter((s) => s.age < 0.6);
      for (const s of sparks.current) {
        s.age += dt;
        const x = s.x + s.dx * s.age,
          y = s.y + s.dy * s.age + 32 * s.age * s.age;
        ctx.globalAlpha = Math.max(0, 1 - s.age / 0.6) * 0.85;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - s.dx * 0.025, y - s.dy * 0.025);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      last = 0;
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
  }, [reduced]);
  return <canvas ref={ref} className="magic-particles" aria-hidden="true" />;
}
