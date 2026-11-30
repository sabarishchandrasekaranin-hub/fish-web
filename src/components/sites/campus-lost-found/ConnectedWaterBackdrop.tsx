"use client";

import { useEffect, useRef } from "react";
import {
  claimVideoDecoder,
  clearOtherVideoDecoders,
  getHeroDiveDistance,
  isReducedMotionPreferred,
  releaseVideoDecoder,
  subscribeSceneLoop,
  syncSceneLoopImmediately,
} from "@/lib/campus/scene-loop";
import home from "@/components/sites/campus-lost-found/CampusExperience.module.css";

const SCRUB_DIVE_END_SEC = 6.02;
const SCRUB_DIVE_END_PROGRESS = 0.92;
const SCRUB_FADE_START = 0.72;
const LOOP_CROSSFADE_SEC = 0.8;
const ONE_VIDEO_FRAME_SEC = 1 / 24;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const x = clamp01((value - edge0) / Math.max(edge1 - edge0, 1e-5));
  return x * x * (3 - 2 * x);
}

/**
 * Full-viewport fixed background video system on `/`:
 * - Subscribes to the single Lenis + GSAP ticker loop (`scene-loop.ts`).
 * - Seeks all-intra `/media/water-scrub.mp4` (`0 -> 6.02s`) strictly when `!video.seeking`.
 * - Enforces at most 2 simultaneously decoding videos across hero, middle crossfade, and footer.
 */
export default function ConnectedWaterBackdrop() {
  const scrubLayerRef = useRef<HTMLDivElement>(null);
  const scrubVideoRef = useRef<HTMLVideoElement>(null);
  const bgVideoARef = useRef<HTMLVideoElement>(null);
  const bgVideoBRef = useRef<HTMLVideoElement>(null);
  const navyOverlayRef = useRef<HTMLDivElement>(null);
  const footerOverlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scrubVideo = scrubVideoRef.current;
    const bgVideoA = bgVideoARef.current;
    const bgVideoB = bgVideoBRef.current;
    const scrubLayer = scrubLayerRef.current;
    const navyOverlay = navyOverlayRef.current;
    const footerOverlay = footerOverlayRef.current;
    if (!scrubVideo || !bgVideoA || !bgVideoB || !scrubLayer || !navyOverlay || !footerOverlay) return;

    let disposed = false;
    let loopVisibleInViewport = false;
    let lastScrubOpacity = -1;
    let lastScrubVisible = true;
    let lastNavyMix = -1;
    let lastFooterTop = Number.NEGATIVE_INFINITY;
    let lastAppliedScrollY = -1;
    let desiredScrubTime = 0;
    let activeHeroProgress = 0;

    let heroEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-scroll]");
    let heroHintEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-hint]");
    let heroGlowEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-atmosphere]");
    let heroParticlesEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-particles]");
    let footerEl: HTMLElement | null = document.querySelector<HTMLElement>("footer");
    let cachedHeroTopDoc = 0;
    let cachedHeroHeight = Math.max(window.innerHeight, 1);
    let cachedFooterTopDoc = Number.POSITIVE_INFINITY;
    let cachedViewportHeight = Math.max(window.innerHeight, 1);

    const updateCachedMetrics = () => {
      heroEl = heroEl ?? document.querySelector<HTMLElement>("[data-hero-scroll]");
      heroHintEl = heroHintEl ?? document.querySelector<HTMLElement>("[data-hero-hint]");
      heroGlowEl = heroGlowEl ?? document.querySelector<HTMLElement>("[data-hero-atmosphere]");
      heroParticlesEl = heroParticlesEl ?? document.querySelector<HTMLElement>("[data-hero-particles]");
      footerEl = footerEl ?? document.querySelector<HTMLElement>("footer");
      cachedViewportHeight = Math.max(window.innerHeight, 1);
      if (heroEl) {
        const rect = heroEl.getBoundingClientRect();
        cachedHeroTopDoc = rect.top + window.scrollY;
        cachedHeroHeight = Math.max(rect.height, 1);
      }
      if (footerEl) {
        const fRect = footerEl.getBoundingClientRect();
        cachedFooterTopDoc = fRect.top + window.scrollY;
        footerOverlay.style.height = `${fRect.height}px`;
      }
    };

    const readHeroProgress = (scrollY: number) => {
      if (!heroEl) return 0;
      const diveSpan = getHeroDiveDistance(cachedHeroHeight, cachedViewportHeight);
      return clamp01((scrollY - cachedHeroTopDoc) / diveSpan);
    };

    updateCachedMetrics();

    const loopCopies: [HTMLVideoElement, HTMLVideoElement] = [bgVideoA, bgVideoB];
    const loopSlotIds: ["water-loop-a", "water-loop-b"] = ["water-loop-a", "water-loop-b"];
    let activeLoopIdx: 0 | 1 = 0;
    let crossfading = false;
    let autoplayBlocked = false;

    const tryPlaySlot = (video: HTMLVideoElement, slot: "water-loop-a" | "water-loop-b") => {
      if (autoplayBlocked || !video.paused || !claimVideoDecoder(slot)) return;
      void video.play().catch((err) => {
        releaseVideoDecoder(slot);
        if (err instanceof DOMException && err.name === "NotAllowedError") {
          autoplayBlocked = true;
        }
      });
    };

    const resumeAfterGesture = () => {
      autoplayBlocked = false;
    };
    window.addEventListener("pointerdown", resumeAfterGesture, { passive: true });
    window.addEventListener("touchstart", resumeAfterGesture, { passive: true });
    window.addEventListener("keydown", resumeAfterGesture, { passive: true });

    const pauseLoopVideos = () => {
      if (!bgVideoA.paused) bgVideoA.pause();
      if (!bgVideoB.paused) bgVideoB.pause();
      releaseVideoDecoder("water-loop-a");
      releaseVideoDecoder("water-loop-b");
    };

    const resetLoopsToStatic = () => {
      crossfading = false;
      activeLoopIdx = 0;
      pauseLoopVideos();
      if (bgVideoA.readyState >= 1) bgVideoA.currentTime = 0;
      if (bgVideoB.readyState >= 1) bgVideoB.currentTime = 0;
      bgVideoA.style.zIndex = "1";
      bgVideoA.style.opacity = "1";
      bgVideoB.style.zIndex = "2";
      bgVideoB.style.opacity = "0";
    };

    const pauseAllVideos = () => {
      scrubVideo.pause();
      releaseVideoDecoder("hero-scrub");
      pauseLoopVideos();
    };

    const getScrubEndTime = () =>
      scrubVideo.duration > 0 && Number.isFinite(scrubVideo.duration)
        ? Math.min(SCRUB_DIVE_END_SEC, scrubVideo.duration)
        : SCRUB_DIVE_END_SEC;

    const commitScrubTime = () => {
      if (scrubVideo.readyState < 1 || scrubVideo.seeking) return;
      const isEndpoint = desiredScrubTime === 0 || desiredScrubTime === getScrubEndTime();
      const seekThreshold = isEndpoint ? 0.015 : ONE_VIDEO_FRAME_SEC * 0.72;
      if (Math.abs(scrubVideo.currentTime - desiredScrubTime) >= seekThreshold) {
        scrubVideo.currentTime = desiredScrubTime;
      }
    };

    const syncScrubVideoTime = (progress: number) => {
      desiredScrubTime = clamp01(progress / SCRUB_DIVE_END_PROGRESS) * getScrubEndTime();
      commitScrubTime();
    };

    const applyVisualLayers = (scrollY: number, progress: number, isStaticReducedMotion: boolean) => {
      const scrubOpacity = isStaticReducedMotion
        ? progress >= 0.85 ? 0 : 1
        : 1 - smoothstep(SCRUB_FADE_START, 1, progress);
      if (Math.abs(scrubOpacity - lastScrubOpacity) > 0.001) {
        lastScrubOpacity = scrubOpacity;
        scrubLayer.style.opacity = scrubOpacity.toFixed(4);
      }
      const scrubVisible = scrubOpacity > 0.002;
      if (scrubVisible !== lastScrubVisible) {
        lastScrubVisible = scrubVisible;
        scrubLayer.style.visibility = scrubVisible ? "visible" : "hidden";
      }

      const navyMix = isStaticReducedMotion
        ? progress >= 0.85 ? 1 : 0
        : smoothstep(0.55, 0.98, progress);
      if (Math.abs(navyMix - lastNavyMix) > 0.001) {
        lastNavyMix = navyMix;
        navyOverlay.style.opacity = navyMix.toFixed(4);
      }

      if (heroHintEl) {
        const hintFade = isStaticReducedMotion ? 1 : 1 - smoothstep(0.02, 0.2, progress);
        heroHintEl.style.opacity = hintFade.toFixed(3);
      }

      if (heroGlowEl || heroParticlesEl) {
        const atmosphereFade = isStaticReducedMotion ? 1 : 1 - smoothstep(0.18, 0.72, progress);
        if (heroGlowEl) heroGlowEl.style.opacity = atmosphereFade.toFixed(3);
        if (heroParticlesEl) heroParticlesEl.style.opacity = (atmosphereFade * 0.6).toFixed(3);
      }

      const footerTopVp = Math.min(cachedFooterTopDoc - scrollY, cachedViewportHeight);
      if (Math.abs(footerTopVp - lastFooterTop) > 0.1) {
        lastFooterTop = footerTopVp;
        footerOverlay.style.transform = `translateY(${footerTopVp.toFixed(2)}px)`;
      }
    };

    const updateCrossfadeLoop = (scrollY: number, progress: number, reduceMotion: boolean) => {
      const footerTopVp = cachedFooterTopDoc - scrollY;
      const hiddenUnderHero = progress <= 0.65 && lastScrubOpacity >= 0.992;
      const hiddenUnderFooter = footerTopVp <= 0;
      loopVisibleInViewport = !hiddenUnderHero && !hiddenUnderFooter && document.visibilityState !== "hidden" && !reduceMotion;

      if (!loopVisibleInViewport) {
        pauseLoopVideos();
        return;
      }

      // Free the hero scrub decoder slot when settled well below the hero
      if (progress >= 0.99) {
        releaseVideoDecoder("hero-scrub");
      }

      const active = loopCopies[activeLoopIdx];
      const standby = loopCopies[activeLoopIdx === 0 ? 1 : 0];
      const activeSlot = loopSlotIds[activeLoopIdx];
      const standbySlot = loopSlotIds[activeLoopIdx === 0 ? 1 : 0];

      if (active.paused) {
        tryPlaySlot(active, activeSlot);
      }
      if (!crossfading && !standby.paused) {
        standby.pause();
        releaseVideoDecoder(standbySlot);
      }

      const dur = active.duration;
      if (!dur || !Number.isFinite(dur) || dur <= LOOP_CROSSFADE_SEC * 1.35) return;

      const fadeStart = dur - LOOP_CROSSFADE_SEC;
      const current = active.currentTime;

      if (crossfading && current < fadeStart * 0.5) {
        standby.style.zIndex = "1";
        standby.style.opacity = "1";
        active.pause();
        releaseVideoDecoder(activeSlot);
        if (active.readyState >= 1) active.currentTime = 0;
        active.style.zIndex = "2";
        active.style.opacity = "0";
        activeLoopIdx = activeLoopIdx === 0 ? 1 : 0;
        crossfading = false;
        return;
      }

      if (current >= fadeStart) {
        clearOtherVideoDecoders([activeSlot, standbySlot]);
        if (!crossfading) {
          crossfading = true;
          if (standby.readyState >= 1 && !standby.seeking && Math.abs(standby.currentTime) > 0.05) {
            standby.currentTime = 0;
          }
          if (standby.paused) {
            tryPlaySlot(standby, standbySlot);
          }
        } else if (standby.paused) {
          tryPlaySlot(standby, standbySlot);
        }

        const fadeT = clamp01((current - fadeStart) / LOOP_CROSSFADE_SEC);
        const alpha = fadeT * fadeT * (3 - 2 * fadeT);
        standby.style.opacity = alpha.toFixed(4);
        active.style.opacity = "1";

        if (fadeT >= 0.985) {
          standby.style.zIndex = "1";
          standby.style.opacity = "1";
          active.pause();
          releaseVideoDecoder(activeSlot);
          if (active.readyState >= 1) active.currentTime = 0;
          active.style.zIndex = "2";
          active.style.opacity = "0";
          activeLoopIdx = activeLoopIdx === 0 ? 1 : 0;
          crossfading = false;
        }
      }
    };

    const handleScrubReady = () => {
      if (disposed) return;
      scrubVideo.pause();
      syncScrubVideoTime(isReducedMotionPreferred() ? 0 : activeHeroProgress);
    };

    activeHeroProgress = readHeroProgress(window.scrollY);
    const unsubscribe = subscribeSceneLoop({
      isActive: () => loopVisibleInViewport,
      onFrame: (state) => {
        if (disposed) return;
        const progress = readHeroProgress(state.smoothedScrollY);
        activeHeroProgress = progress;

        if (state.reduceMotion) {
          applyVisualLayers(state.smoothedScrollY, progress, true);
          pauseAllVideos();
          syncScrubVideoTime(0);
          return;
        }

        const scrollMoved = Math.abs(state.smoothedScrollY - lastAppliedScrollY) > 0.05 || state.forceRender;
        if (scrollMoved) {
          lastAppliedScrollY = state.smoothedScrollY;
          applyVisualLayers(state.smoothedScrollY, progress, false);
        }

        if (progress < 0.999) {
          claimVideoDecoder("hero-scrub");
          syncScrubVideoTime(progress);
        } else {
          syncScrubVideoTime(1);
          releaseVideoDecoder("hero-scrub");
        }
        updateCrossfadeLoop(state.smoothedScrollY, progress, false);
      },
      onReduceMotionChange: (reduce) => {
        if (disposed) return;
        if (reduce) {
          scrubVideo.pause();
          releaseVideoDecoder("hero-scrub");
          syncScrubVideoTime(0);
          resetLoopsToStatic();
          applyVisualLayers(window.scrollY, readHeroProgress(window.scrollY), true);
        }
      },
      onVisibilityChange: (visible) => {
        if (disposed) return;
        if (!visible) {
          pauseAllVideos();
        } else {
          updateCachedMetrics();
        }
      },
    });

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      updateCachedMetrics();
      lastAppliedScrollY = -1;
      syncSceneLoopImmediately(false);
    });
    if (heroEl) resizeObserver.observe(heroEl);
    if (footerEl) resizeObserver.observe(footerEl);
    resizeObserver.observe(document.documentElement);
    resizeObserver.observe(document.body);
    const mainEl = document.querySelector("main");
    if (mainEl) resizeObserver.observe(mainEl);

    const handleScrubSeeked = () => {
      if (!disposed) commitScrubTime();
    };

    scrubVideo.addEventListener("loadedmetadata", handleScrubReady);
    scrubVideo.addEventListener("loadeddata", handleScrubReady);
    scrubVideo.addEventListener("seeked", handleScrubSeeked);
    if (scrubVideo.readyState >= 1) {
      handleScrubReady();
    }
    applyVisualLayers(window.scrollY, readHeroProgress(window.scrollY), isReducedMotionPreferred());

    return () => {
      disposed = true;
      unsubscribe();
      resizeObserver.disconnect();
      window.removeEventListener("pointerdown", resumeAfterGesture);
      window.removeEventListener("touchstart", resumeAfterGesture);
      window.removeEventListener("keydown", resumeAfterGesture);
      scrubVideo.removeEventListener("loadedmetadata", handleScrubReady);
      scrubVideo.removeEventListener("loadeddata", handleScrubReady);
      scrubVideo.removeEventListener("seeked", handleScrubSeeked);
      pauseAllVideos();
    };
  }, []);

  return (
    <div className={home.waterBackdrop} aria-hidden="true">
      <div className={home.waterLoopLayer}>
        <video
          ref={bgVideoARef}
          className={home.waterVideo}
          style={{ zIndex: 1, opacity: 1 }}
          muted
          loop
          playsInline
          preload="metadata"
          poster="/media/underwater-loop-poster.jpg"
        >
          <source src="/media/underwater-loop.mp4" type="video/mp4" />
        </video>
        <video
          ref={bgVideoBRef}
          className={home.waterVideo}
          style={{ zIndex: 2, opacity: 0 }}
          muted
          loop
          playsInline
          preload="none"
          poster="/media/underwater-loop-poster.jpg"
        >
          <source src="/media/underwater-loop.mp4" type="video/mp4" />
        </video>
      </div>

      <div ref={navyOverlayRef} className={home.waterNavyOverlay} />
      <div ref={footerOverlayRef} className={home.waterFooterOverlay} />

      <div ref={scrubLayerRef} className={home.waterScrubLayer}>
        <video
          ref={scrubVideoRef}
          className={home.waterVideo}
          muted
          playsInline
          preload="auto"
          poster="/media/water-scrub-poster.jpg"
        >
          <source src="/media/water-scrub.mp4" type="video/mp4" />
        </video>
      </div>
    </div>
  );
}
