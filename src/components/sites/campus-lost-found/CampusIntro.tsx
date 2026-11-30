"use client";

import { Fish } from "lucide-react";
import { useEffect, useState } from "react";
import { startIntroSequence } from "@/lib/campus/intro-sequence.mjs";
import styles from "./CampusIntro.module.css";

/**
 * Lightweight zero-WebGL launch curtain on `/`.
 * Uses GPU-composited CSS ocean depth + vector emblem instead of mounting a second WebGL context.
 */
export default function CampusIntro({ onComplete }: { onComplete: () => void }) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const tryLoad = async (url: string) => {
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
      } catch {
        // Optional poster preload; CSS underwater gradient remains visible if unavailable.
      }
    };
    const readiness = Promise.allSettled([
      Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((resolve) => setTimeout(resolve, 900))]),
      tryLoad("/media/water-scrub-poster.jpg"),
    ]);
    let exitTimer: ReturnType<typeof setTimeout> | undefined;
    const stop = startIntroSequence({
      readiness,
      minimumMs: 280,
      maximumMs: 520,
      onComplete: () => {
        if (cancelled) return;
        setLeaving(true);
        exitTimer = setTimeout(() => {
          if (!cancelled) onComplete();
        }, 380);
      },
    });
    return () => {
      cancelled = true;
      stop();
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, [onComplete]);

  return (
    <div data-campus-intro="true" className={`${styles.intro} ${leaving ? styles.leaving : ""}`} role="status" aria-live="polite" aria-label="Preparing your campus experience">
      <div className={styles.shade} aria-hidden="true" />
      <div className={styles.content}>
        <div className={styles.mark}>
          <Fish size={33} strokeWidth={1.7} aria-hidden="true" />
          <span className={styles.markHalo} />
        </div>
        <p className={styles.kicker}>CAMPUS COMMUNITY · LOST &amp; FOUND</p>
        <h1>
          Fish <span>Web</span>
        </h1>
        <p className={styles.tagline}>Bringing lost things back to their owners.</p>
        <div className={styles.loading}>
          <span className={styles.spinner} aria-hidden="true" />
          <span>Preparing your campus experience</span>
          <span className={styles.dots} aria-hidden="true">...</span>
        </div>
      </div>
      <div className={styles.bottomLine}>
        A little closer to found <span>✦</span>
      </div>
    </div>
  );
}
