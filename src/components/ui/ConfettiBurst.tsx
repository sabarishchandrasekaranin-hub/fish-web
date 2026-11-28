"use client";

import { useEffect, useState } from "react";

const COLORS = ["#3ab3f8", "#bee6fc", "#8a6fd7", "#f8858d", "#e1b764", "#2dd4bf"];

/**
 * Lightweight confetti burst rendered on "item returned" celebration (no external package).
 * Respects `prefers-reduced-motion` and user Reduce Motion toggle.
 */
export function ConfettiBurst({ active }: { active: boolean }) {
  const [particles] = useState(() =>
    Array.from({ length: 32 }, (_, idx) => ({
      id: idx,
      x: (idx * 37) % 100,
      delay: ((idx % 7) * 45),
      size: 6 + (idx % 5) * 2,
      color: COLORS[idx % COLORS.length],
      drift: ((idx % 2 === 0 ? 1 : -1) * (24 + (idx % 6) * 14)),
    })),
  );
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) return;
    if (
      document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const startTimer = window.setTimeout(() => setVisible(true), 0);
    const hideTimer = window.setTimeout(() => setVisible(false), 2600);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(hideTimer);
    };
  }, [active]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {particles.map((p) => (
        <span
          key={p.id}
          style={{
            position: "absolute",
            top: "-16px",
            left: `${p.x}%`,
            width: p.size,
            height: p.size * 0.65,
            borderRadius: 2,
            background: p.color,
            animation: `confettiDrop 2.2s cubic-bezier(.2,.7,.3,1) ${p.delay}ms forwards`,
            transform: `translate3d(0,0,0)`,
          }}
        />
      ))}
      <style>{`
        @keyframes confettiDrop {
          0% { opacity: 1; transform: translate3d(0, 0, 0) rotate(0deg); }
          100% { opacity: 0; transform: translate3d(38px, 92vh, 0) rotate(420deg); }
        }
      `}</style>
    </div>
  );
}
