"use client";

import { useEffect, useRef } from "react";

type HelixColumn = { cx: number; phase: number; speed: number; freq: number; amplitude: number };

const STRAND_A = "52,211,153"; // emerald-400
const STRAND_B = "34,211,238"; // cyan-400
const RUNG_COLORS = ["24,166,135", "56,189,248"]; // brand-500, sky-400
const RUNG_COUNT = 22;
const RUNG_SPACING = 46;
const SCROLL_SPEED = 26; // px / second

export function AnimatedAuthBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let columns: HelixColumn[] = [];
    let animationId = 0;

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = window.devicePixelRatio || 1;
      canvas!.width = width * dpr;
      canvas!.height = height * dpr;
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const columnCount = Math.max(3, Math.round(width / 260));
      const gap = width / columnCount;
      columns = Array.from({ length: columnCount }, (_, i) => ({
        cx: gap * i + gap / 2,
        phase: Math.random() * Math.PI * 2,
        speed: 0.45 + Math.random() * 0.35,
        freq: 0.045 + Math.random() * 0.015,
        amplitude: gap * 0.22,
      }));
    }

    function draw(elapsed: number) {
      ctx!.clearRect(0, 0, width, height);
      const wrapSpan = RUNG_COUNT * RUNG_SPACING + RUNG_SPACING;

      for (const column of columns) {
        for (let i = 0; i < RUNG_COUNT; i++) {
          const rawY = i * RUNG_SPACING + elapsed * SCROLL_SPEED;
          const y = (((rawY % wrapSpan) + wrapSpan) % wrapSpan) - RUNG_SPACING;
          const angle = y * column.freq + elapsed * column.speed + column.phase;
          const depthA = Math.cos(angle);
          const xA = column.cx + depthA * column.amplitude;
          const xB = column.cx - depthA * column.amplitude;
          const visibility = (depthA + 1) / 2;

          ctx!.strokeStyle = `rgba(${RUNG_COLORS[i % 2]}, ${0.06 + visibility * 0.2})`;
          ctx!.lineWidth = 1;
          ctx!.beginPath();
          ctx!.moveTo(xA, y);
          ctx!.lineTo(xB, y);
          ctx!.stroke();

          ctx!.beginPath();
          ctx!.fillStyle = `rgba(${STRAND_A}, ${0.2 + visibility * 0.7})`;
          ctx!.shadowColor = `rgba(${STRAND_A}, 0.6)`;
          ctx!.shadowBlur = 6;
          ctx!.arc(xA, y, 1.4 + visibility * 2.2, 0, Math.PI * 2);
          ctx!.fill();

          ctx!.beginPath();
          ctx!.fillStyle = `rgba(${STRAND_B}, ${0.2 + (1 - visibility) * 0.7})`;
          ctx!.shadowColor = `rgba(${STRAND_B}, 0.6)`;
          ctx!.shadowBlur = 6;
          ctx!.arc(xB, y, 1.4 + (1 - visibility) * 2.2, 0, Math.PI * 2);
          ctx!.fill();
        }
      }
      ctx!.shadowBlur = 0;
    }

    resize();
    draw(0);

    if (!prefersReducedMotion) {
      let startTime: number | null = null;
      const loop = (now: number) => {
        if (startTime === null) startTime = now;
        draw((now - startTime) / 1000);
        animationId = requestAnimationFrame(loop);
      };
      animationId = requestAnimationFrame(loop);
    }

    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      if (animationId) cancelAnimationFrame(animationId);
    };
  }, []);

  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-gradient-to-br from-brand-900 via-[#0a2e28] to-slate-950" aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 size-full" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/10 via-slate-950/25 to-slate-950/60" />
    </div>
  );
}
