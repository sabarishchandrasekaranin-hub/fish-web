"use client";

import { useEffect, useState } from "react";
import ConnectedWaterBackdrop from "@/components/sites/campus-lost-found/ConnectedWaterBackdrop";
import PeachScene from "@/components/sites/peachweb/PeachScene";
import { subscribeSceneLoop } from "@/lib/campus/scene-loop";
import home from "@/components/sites/campus-lost-found/CampusExperience.module.css";

function DevFpsIndicator() {
  const [stats, setStats] = useState({ fps: 60, worstMs: 16.7 });

  useEffect(() => {
    let lastUpdate = 0;
    const unsub = subscribeSceneLoop({
      isActive: () => true,
      onFrame: (frame) => {
        if (frame.now - lastUpdate > 300) {
          lastUpdate = frame.now;
          setStats({ fps: frame.fps, worstMs: frame.worstFrameMs });
        }
      },
    });
    return unsub;
  }, []);

  return (
    <div
      style={{
        position: "fixed",
        left: 14,
        bottom: 14,
        zIndex: 45,
        pointerEvents: "none",
        padding: "5px 10px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 640,
        letterSpacing: "0.02em",
        color: "#bee6fc",
        background: "rgb(6 11 31 / 78%)",
        border: "1px solid rgb(255 255 255 / 14%)",
        backdropFilter: "blur(8px)",
      }}
      aria-hidden="true"
    >
      {stats.fps} fps · {stats.worstMs} ms max
    </div>
  );
}

/**
 * Dynamically mounted interactive `/` experience:
 * runs the ONE Lenis + GSAP ticker loop, ONE WebGL canvas (hero fish + reflection + footer jellyfish),
 * and the coordinated water video backdrop so inner routes download zero Three/GSAP/Lenis bundles.
 */
export default function HomeStage() {
  const [showFps, setShowFps] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const syncFlag = () => {
      setShowFps(new URLSearchParams(window.location.search).has("fps"));
    };
    syncFlag();
    window.addEventListener("popstate", syncFlag);
    return () => window.removeEventListener("popstate", syncFlag);
  }, []);

  return (
    <>
      <ConnectedWaterBackdrop />
      <div className={home.heroScene} aria-hidden="true">
        <PeachScene />
      </div>
      {process.env.NODE_ENV !== "production" && showFps && <DevFpsIndicator />}
    </>
  );
}
