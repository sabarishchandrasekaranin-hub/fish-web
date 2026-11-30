"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";

export type BentoSpan = 3 | 4 | 6 | 8 | 12;
export type BentoTone = "navy" | "raised" | "cobalt" | "gold";

export function BentoGrid({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`bento-grid ${className}`} style={style}>
      {children}
    </div>
  );
}

/**
 * PeachWeb Features-inspired rounded bento tile (`radius: 28px`) with spotlight hover
 * and optional ViewTransition FLIP expansion in-place.
 */
export function BentoTile({
  children,
  expandedContent,
  span = 6,
  tone = "navy",
  eyebrow,
  title,
  subtitle,
  action,
  expandable = false,
  viewTransitionName,
  className = "",
  style,
}: {
  children?: ReactNode;
  expandedContent?: ReactNode;
  span?: BentoSpan;
  tone?: BentoTone;
  eyebrow?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  expandable?: boolean;
  viewTransitionName?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [expanded, setExpanded] = useState(false);

  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${Math.round(event.clientX - rect.left)}px`);
    el.style.setProperty("--my", `${Math.round(event.clientY - rect.top)}px`);
  };

  const toggleExpand = () => {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    const reduce =
      document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce && typeof doc.startViewTransition === "function") {
      doc.startViewTransition(() => setExpanded((prev) => !prev));
      return;
    }
    setExpanded((prev) => !prev);
  };

  const isGold = tone === "gold";
  const tileStyle: CSSProperties = {
    padding: "clamp(20px, 2.5vw, 28px)",
    display: "flex",
    flexDirection: "column",
    gap: 14,
    ...(viewTransitionName ? { viewTransitionName } : {}),
    ...style,
  };

  return (
    <section
      className={`bento-tile bento-span-${span} ${className}`}
      data-tone={tone}
      data-expanded={expanded ? "true" : "false"}
      style={tileStyle}
      onMouseMove={handleMove}
    >
      {(eyebrow || title || action || expandable) && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            {eyebrow && (
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 720,
                  letterSpacing: "0.09em",
                  textTransform: "uppercase",
                  color: isGold ? "#4a3509" : "#ffe08a",
                  marginBottom: 4,
                }}
              >
                {eyebrow}
              </div>
            )}
            {title && (
              <h2
                style={{
                  margin: 0,
                  fontSize: "clamp(18px, 2.1vw, 23px)",
                  fontWeight: 690,
                  letterSpacing: "-0.025em",
                  color: isGold ? "#1a1204" : "var(--text-primary)",
                }}
              >
                {title}
              </h2>
            )}
            {subtitle && (
              <p
                style={{
                  margin: "5px 0 0",
                  fontSize: 13.5,
                  lineHeight: 1.5,
                  color: isGold ? "#4a3509" : "var(--text-muted)",
                }}
              >
                {subtitle}
              </p>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {action}
            {expandable && (
              <button
                type="button"
                onClick={toggleExpand}
                aria-expanded={expanded}
                aria-label={expanded ? "Collapse tile" : "Expand tile"}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  minHeight: 34,
                  padding: "0 11px",
                  borderRadius: 999,
                  border: isGold ? "1px solid rgb(26 18 4 / 22%)" : "1px solid rgb(255 255 255 / 16%)",
                  background: isGold ? "rgb(26 18 4 / 10%)" : "rgb(255 255 255 / 8%)",
                  color: isGold ? "#1a1204" : "var(--text-primary)",
                  fontSize: 12,
                  fontWeight: 650,
                  cursor: "pointer",
                }}
              >
                {expanded ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
                <span>{expanded ? "Collapse" : "Expand"}</span>
              </button>
            )}
          </div>
        </div>
      )}
      {children}
      {expanded && expandedContent && (
        <div
          style={{
            marginTop: 4,
            paddingTop: 14,
            borderTop: isGold ? "1px solid rgb(26 18 4 / 16%)" : "1px solid rgb(255 255 255 / 12%)",
          }}
        >
          {expandedContent}
        </div>
      )}
    </section>
  );
}

/**
 * Animated radial percentage ring using SVG stroke-dashoffset transition.
 */
export function ScoreRing({
  score,
  size = 64,
  strokeWidth = 6,
  label,
}: {
  score: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const [displayed, setDisplayed] = useState(0);
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = (size - strokeWidth) * 0.5;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    const timer = window.setTimeout(() => setDisplayed(clamped), 40);
    return () => window.clearTimeout(timer);
  }, [clamped]);

  const offset = circumference - (displayed / 100) * circumference;
  const strokeColor = clamped >= 80 ? "#f5c04a" : clamped >= 50 ? "#3ab3f8" : "#2dd4bf";

  return (
    <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ transform: "rotate(-90deg)" }}>
          <circle
            cx={size * 0.5}
            cy={size * 0.5}
            r={radius}
            fill="none"
            stroke="rgb(255 255 255 / 12%)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size * 0.5}
            cy={size * 0.5}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1), stroke 220ms ease" }}
          />
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            fontSize: size >= 70 ? 16 : 13,
            fontWeight: 740,
            color: "var(--text-primary)",
          }}
        >
          {clamped}%
        </div>
      </div>
      {label && <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>{label}</span>}
    </div>
  );
}
