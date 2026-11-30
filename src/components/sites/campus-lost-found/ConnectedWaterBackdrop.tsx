"use client";

import { useEffect, useRef } from "react";
import {
  claimVideoDecoder,
  getHeroDiveDistance,
  isReducedMotionPreferred,
  releaseVideoDecoder,
  subscribeSceneLoop,
  syncSceneLoopImmediately,
} from "@/lib/campus/scene-loop";
import home from "@/components/sites/campus-lost-found/CampusExperience.module.css";

const TOTAL_HERO_FRAMES = 96;
const MAX_DECODED_WINDOW = 24;
const MAX_CONCURRENT_FETCH = 4;
const SCRUB_FADE_START = 0.72;

function heroFrameUrl(index: number): string {
  return `/media/hero-frames/frame-${String(index).padStart(3, "0")}.webp`;
}

function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const x = clamp01((value - edge0) / Math.max(edge1 - edge0, 1e-5));
  return x * x * (3 - 2 * x);
}

type DecodedFrame = ImageBitmap | HTMLImageElement;

function getImageSize(img: DecodedFrame): { width: number; height: number } {
  if (typeof ImageBitmap !== "undefined" && img instanceof ImageBitmap) {
    return { width: img.width, height: img.height };
  }
  const el = img as HTMLImageElement;
  return { width: el.naturalWidth || 1600, height: el.naturalHeight || 900 };
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: DecodedFrame,
  canvasW: number,
  canvasH: number,
  alpha = 1,
): void {
  const { width: iw, height: ih } = getImageSize(img);
  if (iw <= 0 || ih <= 0 || canvasW <= 0 || canvasH <= 0) return;
  const scale = Math.max(canvasW / iw, canvasH / ih);
  const drawW = iw * scale;
  const drawH = ih * scale;
  const dx = (canvasW - drawW) * 0.5;
  const dy = (canvasH - drawH) * 0.5;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

/**
 * Full-viewport fixed ocean backdrop on `/`:
 * - Hero scrub uses a 96-frame 1600w WebP sequence rendered to a `<canvas>` via `createImageBitmap`
 *   with nearest-first lazy preloading, a 24-frame decoded sliding window, and neighbour blending.
 * - Middle & footer ocean loops enforce strictly 1 actively decoding `<video>` at a time.
 */
export default function ConnectedWaterBackdrop() {
  const scrubLayerRef = useRef<HTMLDivElement>(null);
  const scrubCanvasRef = useRef<HTMLCanvasElement>(null);
  const bgVideoRef = useRef<HTMLVideoElement>(null);
  const footerVideoRef = useRef<HTMLVideoElement>(null);
  const navyOverlayRef = useRef<HTMLDivElement>(null);
  const footerOverlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scrubCanvas = scrubCanvasRef.current;
    const bgVideo = bgVideoRef.current;
    const footerVideo = footerVideoRef.current;
    const scrubLayer = scrubLayerRef.current;
    const navyOverlay = navyOverlayRef.current;
    const footerOverlay = footerOverlayRef.current;
    if (!scrubCanvas || !bgVideo || !footerVideo || !scrubLayer || !navyOverlay || !footerOverlay) return;

    const ctx = scrubCanvas.getContext("2d", { alpha: false, desynchronized: true });
    let disposed = false;
    let loopVisibleInViewport = false;
    let footerVideoVisibleInViewport = false;
    let autoplayBlocked = false;
    let lastScrubOpacity = -1;
    let lastScrubVisible = true;
    let lastNavyMix = -1;
    let lastFooterTop = Number.NEGATIVE_INFINITY;
    let lastAppliedScrollY = -1;
    let activeHeroProgress = 0;

    // 96-frame sliding-window ImageBitmap store
    const decodedFrames = new Map<number, DecodedFrame>();
    const inflightFrames = new Set<number>();
    const queuedFrames = new Set<number>();
    const failedFrames = new Set<number>();
    let posterFallback: DecodedFrame | null = null;
    let desiredFrameFloat = 0;
    let lastDrawnKey = "";
    let canvasPixelW = 0;
    let canvasPixelH = 0;

    let heroEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-scroll]");
    let heroHintEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-hint]");
    let heroGlowEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-atmosphere]");
    let heroParticlesEl: HTMLElement | null = document.querySelector<HTMLElement>("[data-hero-particles]");
    let footerEl: HTMLElement | null = document.querySelector<HTMLElement>("footer");
    let cachedHeroTopDoc = 0;
    let cachedHeroHeight = Math.max(window.innerHeight, 1);
    let cachedFooterTopDoc = Number.POSITIVE_INFINITY;
    let cachedFooterHeight = Math.max(window.innerHeight, 1);
    let cachedFadeLeadPx = Math.round(window.innerHeight * 0.14);
    let cachedViewportHeight = Math.max(window.innerHeight, 1);

    const syncCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(scrubCanvas.clientWidth || window.innerWidth, 1);
      const ch = Math.max(scrubCanvas.clientHeight || window.innerHeight, 1);
      const pw = Math.round(cw * dpr);
      const ph = Math.round(ch * dpr);
      if (pw !== canvasPixelW || ph !== canvasPixelH) {
        canvasPixelW = pw;
        canvasPixelH = ph;
        scrubCanvas.width = pw;
        scrubCanvas.height = ph;
        lastDrawnKey = "";
      }
    };

    const updateCachedMetrics = () => {
      heroEl = heroEl ?? document.querySelector<HTMLElement>("[data-hero-scroll]");
      heroHintEl = heroHintEl ?? document.querySelector<HTMLElement>("[data-hero-hint]");
      heroGlowEl = heroGlowEl ?? document.querySelector<HTMLElement>("[data-hero-atmosphere]");
      heroParticlesEl = heroParticlesEl ?? document.querySelector<HTMLElement>("[data-hero-particles]");
      footerEl = footerEl ?? document.querySelector<HTMLElement>("footer");
      cachedViewportHeight = Math.max(window.innerHeight, 1);
      cachedFadeLeadPx = Math.round(cachedViewportHeight * 0.14);
      if (heroEl) {
        const rect = heroEl.getBoundingClientRect();
        cachedHeroTopDoc = rect.top + window.scrollY;
        cachedHeroHeight = Math.max(rect.height, 1);
      }
      if (footerEl) {
        const fRect = footerEl.getBoundingClientRect();
        cachedFooterTopDoc = fRect.top + window.scrollY;
        cachedFooterHeight = Math.max(fRect.height, 1);
        footerOverlay.style.height = `${cachedFooterHeight + cachedFadeLeadPx}px`;
      }
      syncCanvasSize();
    };

    const readHeroProgress = (scrollY: number) => {
      if (!heroEl) return 0;
      const diveSpan = getHeroDiveDistance(cachedHeroHeight, cachedViewportHeight);
      return clamp01((scrollY - cachedHeroTopDoc) / diveSpan);
    };

    const evictOutsideWindow = (centerIdx: number) => {
      if (decodedFrames.size <= MAX_DECODED_WINDOW) return;
      const entries = [...decodedFrames.keys()].sort(
        (a, b) => Math.abs(b - centerIdx) - Math.abs(a - centerIdx),
      );
      while (decodedFrames.size > MAX_DECODED_WINDOW && entries.length > 0) {
        const victim = entries.shift();
        if (victim === undefined || victim === 0) continue; // Keep frame 0 anchored for fast return to top
        const bmp = decodedFrames.get(victim);
        decodedFrames.delete(victim);
        if (typeof ImageBitmap !== "undefined" && bmp instanceof ImageBitmap) {
          bmp.close();
        }
      }
    };

    const findNearestAvailable = (targetIdx: number): { idx: number; frame: DecodedFrame } | null => {
      const exact = decodedFrames.get(targetIdx);
      if (exact) return { idx: targetIdx, frame: exact };
      let bestIdx = -1;
      let bestDist = Infinity;
      for (const idx of decodedFrames.keys()) {
        const d = Math.abs(idx - targetIdx);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      }
      if (bestIdx >= 0) {
        const frame = decodedFrames.get(bestIdx);
        if (frame) return { idx: bestIdx, frame };
      }
      return posterFallback ? { idx: 0, frame: posterFallback } : null;
    };

    const renderCanvasFrame = (frameFloat: number, force = false) => {
      if (!ctx || !lastScrubVisible) return;
      const clamped = clamp(frameFloat, 0, TOTAL_HERO_FRAMES - 1);
      const i0 = Math.floor(clamped);
      const i1 = Math.min(TOTAL_HERO_FRAMES - 1, i0 + 1);
      const frac = clamped - i0;

      const f0 = decodedFrames.get(i0) ?? findNearestAvailable(i0)?.frame ?? null;
      const f1 = frac > 0.015 ? (decodedFrames.get(i1) ?? null) : null;
      if (!f0) return;

      const key = `${i0}:${i1}:${Math.round(frac * 40)}:${f0 === posterFallback ? "p" : "h"}:${f1 ? 1 : 0}`;
      if (!force && key === lastDrawnKey) return;
      lastDrawnKey = key;

      drawCover(ctx, f0, canvasPixelW, canvasPixelH, 1);
      if (f1 && frac > 0.015) {
        drawCover(ctx, f1, canvasPixelW, canvasPixelH, frac);
      }
      ctx.globalAlpha = 1;
    };

    const decodeUrl = async (url: string): Promise<DecodedFrame> => {
      if (typeof createImageBitmap === "function") {
        const res = await fetch(url, { cache: "force-cache" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        return await createImageBitmap(blob);
      }
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    };

    const pumpQueue = () => {
      if (disposed || queuedFrames.size === 0 || inflightFrames.size >= MAX_CONCURRENT_FETCH) return;
      const center = Math.round(desiredFrameFloat);
      const sorted = [...queuedFrames].sort((a, b) => Math.abs(a - center) - Math.abs(b - center));

      while (inflightFrames.size < MAX_CONCURRENT_FETCH && sorted.length > 0) {
        const nextIdx = sorted.shift()!;
        queuedFrames.delete(nextIdx);
        if (decodedFrames.has(nextIdx) || inflightFrames.has(nextIdx) || failedFrames.has(nextIdx)) continue;
        inflightFrames.add(nextIdx);

        void decodeUrl(heroFrameUrl(nextIdx))
          .then((bitmap) => {
            if (disposed) {
              if (typeof ImageBitmap !== "undefined" && bitmap instanceof ImageBitmap) bitmap.close();
              return;
            }
            decodedFrames.set(nextIdx, bitmap);
            evictOutsideWindow(Math.round(desiredFrameFloat));
            if (Math.abs(nextIdx - desiredFrameFloat) <= 1.2) {
              renderCanvasFrame(desiredFrameFloat, true);
            }
          })
          .catch(() => {
            failedFrames.add(nextIdx);
          })
          .finally(() => {
            inflightFrames.delete(nextIdx);
            if (!disposed) pumpQueue();
          });
      }
    };

    const scheduleNearestFrames = (centerIdx: number, radius = 11) => {
      for (let offset = 0; offset <= radius; offset += 1) {
        const ahead = centerIdx + offset;
        if (ahead >= 0 && ahead < TOTAL_HERO_FRAMES && !decodedFrames.has(ahead) && !inflightFrames.has(ahead) && !failedFrames.has(ahead)) {
          queuedFrames.add(ahead);
        }
        if (offset > 0) {
          const behind = centerIdx - offset;
          if (behind >= 0 && behind < TOTAL_HERO_FRAMES && !decodedFrames.has(behind) && !inflightFrames.has(behind) && !failedFrames.has(behind)) {
            queuedFrames.add(behind);
          }
        }
      }
      pumpQueue();
    };

    updateCachedMetrics();

    // Load poster fallback + immediate frame 0..16 window
    void decodeUrl("/media/water-scrub-poster.jpg")
      .then((bmp) => {
        if (disposed) {
          if (typeof ImageBitmap !== "undefined" && bmp instanceof ImageBitmap) bmp.close();
          return;
        }
        posterFallback = bmp;
        renderCanvasFrame(desiredFrameFloat, true);
      })
      .catch(() => undefined);

    scheduleNearestFrames(0, 3);
    const deferredPreload = window.setTimeout(() => {
      if (!disposed) scheduleNearestFrames(Math.round(desiredFrameFloat), 10);
    }, 900);

    const pauseLoopVideo = (resetToStill = false) => {
      if (!bgVideo.paused) bgVideo.pause();
      releaseVideoDecoder("water-loop");
      if (resetToStill && bgVideo.readyState >= 1) {
        bgVideo.currentTime = 0;
      }
    };

    const pauseFooterVideo = (resetToStill = false) => {
      if (!footerVideo.paused) footerVideo.pause();
      releaseVideoDecoder("footer-loop");
      if (resetToStill && footerVideo.readyState >= 1) {
        footerVideo.currentTime = 0;
      }
    };

    const pauseAllVideos = (resetToStill = false) => {
      pauseLoopVideo(resetToStill);
      pauseFooterVideo(resetToStill);
    };

    const tryPlayVideo = (video: HTMLVideoElement, slot: "water-loop" | "footer-loop") => {
      if (autoplayBlocked || !video.paused || !claimVideoDecoder(slot)) return;
      void video.play().catch((error: unknown) => {
        releaseVideoDecoder(slot);
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          autoplayBlocked = true;
        }
      });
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

      const footerOverlayTopVp = Math.min(cachedFooterTopDoc - cachedFadeLeadPx - scrollY, cachedViewportHeight);
      if (Math.abs(footerOverlayTopVp - lastFooterTop) > 0.1) {
        lastFooterTop = footerOverlayTopVp;
        footerOverlay.style.transform = `translate3d(0, ${footerOverlayTopVp.toFixed(2)}px, 0)`;
      }
    };

    const updateSingleActiveVideo = (scrollY: number, progress: number, reduceMotion: boolean) => {
      if (reduceMotion || document.visibilityState === "hidden") {
        loopVisibleInViewport = false;
        footerVideoVisibleInViewport = false;
        pauseAllVideos(reduceMotion);
        return;
      }

      const footerOverlayTopVp = cachedFooterTopDoc - cachedFadeLeadPx - scrollY;
      const footerOverlayBottomVp = footerOverlayTopVp + cachedFooterHeight + cachedFadeLeadPx;
      const isFooterActive =
        footerOverlayTopVp < cachedViewportHeight * 0.68 && footerOverlayBottomVp > -80;

      const hiddenUnderHero = progress <= 0.65 && lastScrubOpacity >= 0.992;
      const isMiddleActive = !hiddenUnderHero && !isFooterActive;

      footerVideoVisibleInViewport = isFooterActive;
      loopVisibleInViewport = isMiddleActive;

      // Enforce strictly ONE video decoding at a time across the entire document.
      if (isFooterActive) {
        pauseLoopVideo(false);
        tryPlayVideo(footerVideo, "footer-loop");
      } else if (isMiddleActive) {
        pauseFooterVideo(false);
        tryPlayVideo(bgVideo, "water-loop");
      } else {
        pauseAllVideos(false);
      }
    };

    activeHeroProgress = readHeroProgress(window.scrollY);
    desiredFrameFloat = activeHeroProgress * (TOTAL_HERO_FRAMES - 1);

    const unsubscribe = subscribeSceneLoop({
      isActive: () => loopVisibleInViewport || footerVideoVisibleInViewport,
      onFrame: (state) => {
        if (disposed) return;
        const progress = readHeroProgress(state.smoothedScrollY);
        activeHeroProgress = progress;

        if (state.reduceMotion) {
          applyVisualLayers(state.smoothedScrollY, progress, true);
          pauseAllVideos(true);
          desiredFrameFloat = 0;
          renderCanvasFrame(0, state.forceRender);
          return;
        }

        const scrollMoved = Math.abs(state.smoothedScrollY - lastAppliedScrollY) > 0.05 || state.forceRender;
        if (scrollMoved) {
          lastAppliedScrollY = state.smoothedScrollY;
          applyVisualLayers(state.smoothedScrollY, progress, false);
        }

        if (lastScrubVisible) {
          const targetFrame = progress * (TOTAL_HERO_FRAMES - 1);
          desiredFrameFloat = targetFrame;
          if (scrollMoved) {
            scheduleNearestFrames(Math.round(targetFrame), 11);
          }
          renderCanvasFrame(targetFrame, state.forceRender);
        }

        updateSingleActiveVideo(state.smoothedScrollY, progress, false);
      },
      onReduceMotionChange: (reduce) => {
        if (disposed) return;
        if (reduce) {
          pauseAllVideos(true);
          desiredFrameFloat = 0;
          applyVisualLayers(window.scrollY, readHeroProgress(window.scrollY), true);
          renderCanvasFrame(0, true);
        }
      },
      onVisibilityChange: (visible) => {
        if (disposed) return;
        if (!visible) {
          pauseAllVideos(false);
        } else {
          updateCachedMetrics();
          renderCanvasFrame(desiredFrameFloat, true);
        }
      },
    });

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      updateCachedMetrics();
      lastAppliedScrollY = -1;
      syncSceneLoopImmediately(true);
    });
    if (heroEl) resizeObserver.observe(heroEl);
    if (footerEl) resizeObserver.observe(footerEl);
    resizeObserver.observe(document.documentElement);
    resizeObserver.observe(document.body);
    const mainEl = document.querySelector("main");
    if (mainEl) resizeObserver.observe(mainEl);

    applyVisualLayers(window.scrollY, activeHeroProgress, isReducedMotionPreferred());
    renderCanvasFrame(desiredFrameFloat, true);

    const onGestureUnlock = () => {
      if (!autoplayBlocked || isReducedMotionPreferred()) return;
      autoplayBlocked = false;
      updateSingleActiveVideo(window.scrollY, activeHeroProgress, false);
    };
    window.addEventListener("pointerdown", onGestureUnlock, { passive: true });
    window.addEventListener("touchstart", onGestureUnlock, { passive: true });
    window.addEventListener("keydown", onGestureUnlock, { passive: true });

    return () => {
      disposed = true;
      window.clearTimeout(deferredPreload);
      window.removeEventListener("pointerdown", onGestureUnlock);
      window.removeEventListener("touchstart", onGestureUnlock);
      window.removeEventListener("keydown", onGestureUnlock);
      unsubscribe();
      resizeObserver.disconnect();
      pauseAllVideos(false);
      for (const bmp of decodedFrames.values()) {
        if (typeof ImageBitmap !== "undefined" && bmp instanceof ImageBitmap) bmp.close();
      }
      decodedFrames.clear();
      if (typeof ImageBitmap !== "undefined" && posterFallback instanceof ImageBitmap) {
        posterFallback.close();
      }
    };
  }, []);

  return (
    <div className={home.waterBackdrop} aria-hidden="true">
      <div className={home.waterLoopLayer}>
        <video
          ref={bgVideoRef}
          className={home.waterVideo}
          width={1920}
          height={1080}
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

      <div ref={footerOverlayRef} className={home.waterFooterOverlay}>
        <video
          ref={footerVideoRef}
          className={home.waterVideo}
          width={1280}
          height={720}
          muted
          loop
          playsInline
          preload="none"
          poster="/Subject_performing_slow_action_poster.jpg"
        >
          <source src="/Subject_performing_slow_action_b14f1032_1080p.mp4" type="video/mp4" />
        </video>
        <div className={home.waterFooterGoldRays} />
        <div className={home.waterFooterTint} />
      </div>

      <div ref={scrubLayerRef} className={home.waterScrubLayer}>
        <canvas
          ref={scrubCanvasRef}
          data-hero-frames-canvas="true"
          className={home.waterCanvas}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
