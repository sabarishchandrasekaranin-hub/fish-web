"use client";

import Link from "next/link";
import { ArrowRight, Calendar, Check, Layers, MapPin, Palette, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { ScoreRing } from "@/components/ui/BentoSystem";

interface ClueChip {
  id: "category" | "building" | "color" | "date";
  label: string;
  weight: number;
  lostValue: string;
  foundValue: string;
  yOffset: number;
}

const CLUE_CHIPS: readonly ClueChip[] = [
  {
    id: "category",
    label: "Category",
    weight: 28,
    lostValue: "Electronics · Charger",
    foundValue: "Electronics · Laptop sleeve",
    yOffset: 42,
  },
  {
    id: "building",
    label: "Building",
    weight: 26,
    lostValue: "Main Library · Floor 2",
    foundValue: "Main Library · Table 14",
    yOffset: 98,
  },
  {
    id: "color",
    label: "Colour",
    weight: 22,
    lostValue: "Navy / Silver accent",
    foundValue: "Space Gray / Navy",
    yOffset: 154,
  },
  {
    id: "date",
    label: "Date",
    weight: 18,
    lostValue: "Reported 2 days ago",
    foundValue: "Logged 1 day ago",
    yOffset: 210,
  },
];

export default function LiveMatchDemo() {
  const [activeClues, setActiveClues] = useState<Set<ClueChip["id"]>>(
    () => new Set(["category", "building", "color", "date"]),
  );

  const toggleClue = (id: ClueChip["id"]) => {
    setActiveClues((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const score = CLUE_CHIPS.reduce((sum, chip) => (activeClues.has(chip.id) ? sum + chip.weight : sum), 0);
  const readyForMatch = score >= 80;

  return (
    <div
      style={{
        display: "grid",
        gap: 24,
        padding: "clamp(22px, 4vw, 44px)",
        borderRadius: 28,
        border: "1px solid rgb(245 192 74 / 26%)",
        background:
          "radial-gradient(ellipse at 86% 12%, rgb(245 192 74 / 14%), transparent 46%), radial-gradient(ellipse at 12% 88%, rgb(58 179 248 / 12%), transparent 48%), linear-gradient(155deg, rgb(15 45 107 / 90%), rgb(10 31 77 / 96%))",
        boxShadow: "0 24px 60px rgb(3 10 28 / 42%)",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 18 }}>
        <div style={{ maxWidth: 620 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 12px",
              borderRadius: 999,
              fontSize: 10.5,
              fontWeight: 740,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#ffe08a",
              background: "rgb(245 192 74 / 15%)",
              border: "1px solid rgb(245 192 74 / 35%)",
              marginBottom: 12,
            }}
          >
            <Sparkles size={12} aria-hidden="true" /> Live clue matcher
          </span>
          <h2
            style={{
              margin: 0,
              fontSize: "clamp(28px, 3.6vw, 44px)",
              fontWeight: 690,
              letterSpacing: "-0.04em",
              lineHeight: 1.05,
              color: "#f4f7ff",
            }}
          >
            Small clues can bring things back together.
          </h2>
          <p style={{ margin: "10px 0 0", fontSize: 14.5, lineHeight: 1.6, color: "#a9b8d9" }}>
            Toggle clue chips below to see how category, building, colour accents, and time window connect a lost report to a found intake.
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} role="group" aria-label="Toggle matching clue signals">
          {CLUE_CHIPS.map((chip) => {
            const active = activeClues.has(chip.id);
            const Icon =
              chip.id === "category"
                ? Layers
                : chip.id === "building"
                  ? MapPin
                  : chip.id === "color"
                    ? Palette
                    : Calendar;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleClue(chip.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  minHeight: 38,
                  padding: "0 13px",
                  borderRadius: 999,
                  border: active ? "1px solid rgb(255 224 138 / 65%)" : "1px solid rgb(255 255 255 / 16%)",
                  background: active
                    ? "linear-gradient(135deg, #ffe08a, #f5c04a 55%, #d9892b)"
                    : "rgb(6 18 46 / 65%)",
                  color: active ? "#1a1204" : "#cbd5e1",
                  fontSize: 12.5,
                  fontWeight: 680,
                  cursor: "pointer",
                  transition: "transform 160ms ease, background 180ms ease, color 180ms ease",
                }}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{chip.label}</span>
                {active && <Check size={12.5} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Lost <-> Connector <-> Found Live Playground */}
      <div
        className="live-match-stage"
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(130px, 190px) minmax(0, 1fr)",
          gap: 16,
          alignItems: "center",
        }}
      >
        {/* Left Lost Report */}
        <article
          style={{
            padding: 18,
            borderRadius: 22,
            border: "1px solid rgb(251 146 60 / 34%)",
            background: "rgb(6 18 46 / 84%)",
            display: "grid",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 740, color: "#fdba74", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Lost Report · LF-2026-10402
            </span>
          </div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 680, color: "#f4f7ff" }}>
            Apple MacBook Air Charger &amp; Case
          </h3>
          <div style={{ display: "grid", gap: 7 }}>
            {CLUE_CHIPS.map((chip) => {
              const active = activeClues.has(chip.id);
              return (
                <div
                  key={chip.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 10px",
                    borderRadius: 12,
                    background: active ? "rgb(245 192 74 / 14%)" : "rgb(255 255 255 / 4%)",
                    border: active ? "1px solid rgb(245 192 74 / 38%)" : "1px solid rgb(255 255 255 / 8%)",
                    fontSize: 12.5,
                  }}
                >
                  <span style={{ color: "#a9b8d9" }}>{chip.label}</span>
                  <strong style={{ color: active ? "#ffe08a" : "#94a3b8", fontWeight: 620 }}>{chip.lostValue}</strong>
                </div>
              );
            })}
          </div>
        </article>

        {/* Center glowing SVG lines + animated ScoreRing */}
        <div style={{ position: "relative", display: "grid", placeItems: "center", minHeight: 230 }}>
          <svg
            viewBox="0 0 180 250"
            width="100%"
            height="240"
            aria-hidden="true"
            style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
          >
            <defs>
              <linearGradient id="campusMatchBeam" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#fb923c" stopOpacity="0.9" />
                <stop offset="50%" stopColor="#ffe08a" stopOpacity="1" />
                <stop offset="100%" stopColor="#3ab3f8" stopOpacity="0.95" />
              </linearGradient>
            </defs>
            {CLUE_CHIPS.map((chip) => {
              const active = activeClues.has(chip.id);
              const d = `M 4 ${chip.yOffset} C 56 ${chip.yOffset}, 62 125, 90 125 C 118 125, 124 ${chip.yOffset}, 176 ${chip.yOffset}`;
              return (
                <path
                  key={chip.id}
                  d={d}
                  fill="none"
                  stroke={active ? "url(#campusMatchBeam)" : "rgb(255 255 255 / 12%)"}
                  strokeWidth={active ? 2.6 : 1.2}
                  strokeDasharray={active ? "6 4" : undefined}
                  style={{ transition: "stroke 240ms ease, stroke-width 240ms ease, opacity 240ms ease", opacity: active ? 1 : 0.4 }}
                />
              );
            })}
          </svg>
          <div
            style={{
              position: "relative",
              zIndex: 2,
              padding: "12px 14px",
              borderRadius: 24,
              background: "rgb(6 18 46 / 92%)",
              border: readyForMatch ? "1px solid rgb(245 192 74 / 58%)" : "1px solid rgb(58 179 248 / 28%)",
              boxShadow: readyForMatch ? "0 12px 32px rgb(245 192 74 / 22%)" : "0 10px 24px rgb(3 10 28 / 45%)",
              textAlign: "center",
            }}
          >
            <ScoreRing score={score} size={74} strokeWidth={7} label={readyForMatch ? "High confidence" : "Building score"} />
          </div>
        </div>

        {/* Right Found Item */}
        <article
          style={{
            padding: 18,
            borderRadius: 22,
            border: "1px solid rgb(58 179 248 / 38%)",
            background: "rgb(6 18 46 / 84%)",
            display: "grid",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 740, color: "#7dd3fc", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Found Intake · LF-2026-10401
            </span>
          </div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 680, color: "#f4f7ff" }}>
            Space Gray MacBook Air 13-inch Sleeve
          </h3>
          <div style={{ display: "grid", gap: 7 }}>
            {CLUE_CHIPS.map((chip) => {
              const active = activeClues.has(chip.id);
              return (
                <div
                  key={chip.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 10px",
                    borderRadius: 12,
                    background: active ? "rgb(58 179 248 / 14%)" : "rgb(255 255 255 / 4%)",
                    border: active ? "1px solid rgb(58 179 248 / 40%)" : "1px solid rgb(255 255 255 / 8%)",
                    fontSize: 12.5,
                  }}
                >
                  <span style={{ color: "#a9b8d9" }}>{chip.label}</span>
                  <strong style={{ color: active ? "#7dd3fc" : "#94a3b8", fontWeight: 620 }}>{chip.foundValue}</strong>
                </div>
              );
            })}
          </div>
        </article>
      </div>

      {/* Bottom Reveal + Privacy note */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14, paddingTop: 6 }}>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            borderRadius: 16,
            border: "1px solid rgb(45 212 191 / 30%)",
            background: "rgb(45 212 191 / 10%)",
            color: "#b6efdc",
            fontSize: 12.5,
          }}
        >
          <ShieldCheck size={17} aria-hidden="true" />
          <span>Matching compares public traits only. Private ownership secrets stay AES-256-GCM encrypted.</span>
        </div>

        {readyForMatch ? (
          <Link
            href="/report/lost"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              minHeight: 46,
              padding: "0 22px",
              borderRadius: 999,
              background: "var(--gold-gradient)",
              color: "#1a1204",
              fontSize: 13.5,
              fontWeight: 720,
              boxShadow: "0 12px 28px rgb(245 192 74 / 30%)",
              textDecoration: "none",
            }}
          >
            Start a possible match <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          <span style={{ fontSize: 13, color: "#ffe08a", fontWeight: 620 }}>
            Activate 4 clues ({80 - score}% more) to unlock match submission
          </span>
        )}
      </div>

      <style>{`
        @media (max-width: 900px) {
          .live-match-stage {
            grid-template-columns: 1fr !important;
          }
          .live-match-stage > div:nth-child(2) {
            min-height: 110px !important;
          }
          .live-match-stage > div:nth-child(2) svg {
            display: none;
          }
        }
      `}</style>
    </div>
  );
}
