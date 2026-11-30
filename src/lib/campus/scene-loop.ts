"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

export interface SceneFrameState {
  now: number;
  dt: number;
  elapsedSec: number;
  targetScrollY: number;
  smoothedScrollY: number;
  scrollSettled: boolean;
  reduceMotion: boolean;
  forceRender: boolean;
  fps: number;
  worstFrameMs: number;
}

export interface SceneLoopSubscriber {
  isActive: () => boolean;
  onFrame: (state: SceneFrameState) => void;
  onReduceMotionChange?: (reduceMotion: boolean) => void;
  onVisibilityChange?: (visible: boolean) => void;
}

const MAX_DT_SEC = 0.05;
const activeVideoSlots = new Set<string>();

export function claimVideoDecoder(slot: string): boolean {
  if (activeVideoSlots.has(slot)) return true;
  if (activeVideoSlots.size >= 1) return false;
  activeVideoSlots.add(slot);
  return true;
}

export function releaseVideoDecoder(slot: string): void {
  activeVideoSlots.delete(slot);
}

export function clearOtherVideoDecoders(keepSlots: readonly string[]): void {
  for (const slot of Array.from(activeVideoSlots)) {
    if (!keepSlots.includes(slot)) {
      activeVideoSlots.delete(slot);
    }
  }
}

export function isReducedMotionPreferred(): boolean {
  if (typeof window === "undefined") return false;
  const userToggle = document.documentElement?.dataset.reduceMotion === "true";
  return userToggle || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function getHeroDiveDistance(heroHeight: number, viewportHeight: number): number {
  return Math.max(heroHeight - viewportHeight, viewportHeight * 0.85);
}

class UnifiedHomeDirector {
  private readonly subscribers = new Set<SceneLoopSubscriber>();
  private lenis: Lenis | null = null;
  private gsapCtx: gsap.Context | null = null;
  private tickerAttached = false;
  private tickerFn: ((timeSec: number, deltaMs: number) => void) | null = null;
  private scrollUnsub: (() => void) | null = null;
  private observer: MutationObserver | null = null;
  private motionQuery: MediaQueryList | null = null;

  private elapsedSec = 0;
  private targetScrollY = 0;
  private smoothedScrollY = 0;
  private reduceMotion = false;
  private forceNextRender = false;

  // Rolling performance telemetry for dev overlay
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private worstFrameMs = 16.7;

  private readonly handleMotionChange = () => {
    const next = isReducedMotionPreferred();
    if (next === this.reduceMotion) return;
    this.reduceMotion = next;
    this.targetScrollY = window.scrollY;
    this.smoothedScrollY = this.targetScrollY;

    if (this.reduceMotion) {
      this.lenis?.stop();
    } else {
      this.lenis?.start();
    }

    for (const sub of this.subscribers) {
      sub.onReduceMotionChange?.(this.reduceMotion);
    }
    this.dispatchFrame(performance.now(), 0, true);
  };

  private readonly handleVisibilityChange = () => {
    const visible = document.visibilityState !== "hidden";
    for (const sub of this.subscribers) {
      sub.onVisibilityChange?.(visible);
    }
    if (visible) {
      this.targetScrollY = window.scrollY;
      this.smoothedScrollY = this.targetScrollY;
      this.forceNextRender = true;
      this.dispatchFrame(performance.now(), 0, true);
    }
  };

  private readonly handleNativeScroll = () => {
    this.targetScrollY = window.scrollY;
    if (!this.lenis || this.reduceMotion) {
      this.smoothedScrollY = this.targetScrollY;
      this.dispatchFrame(performance.now(), 0, true);
    }
  };

  private attach() {
    if (this.tickerAttached || typeof window === "undefined") return;
    this.tickerAttached = true;

    this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.reduceMotion = isReducedMotionPreferred();
    this.targetScrollY = window.scrollY;
    this.smoothedScrollY = this.targetScrollY;

    gsap.ticker.lagSmoothing(0);

    this.gsapCtx = gsap.context(() => {
      const lenis = new Lenis({
        autoRaf: false,
        duration: 1.05,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        touchMultiplier: 1.15,
      });
      this.lenis = lenis;
      if (this.reduceMotion) lenis.stop();

      const offScroll = lenis.on("scroll", () => {
        this.targetScrollY = lenis.targetScroll ?? window.scrollY;
        this.smoothedScrollY = lenis.scroll ?? window.scrollY;
        ScrollTrigger.update();
      });
      this.scrollUnsub = typeof offScroll === "function" ? offScroll : null;

      this.tickerFn = (timeSec: number, deltaMs: number) => {
        if (document.visibilityState === "hidden") return;

        const dt = Math.min(Math.max(deltaMs / 1000, 0.0005), MAX_DT_SEC);
        if (deltaMs > 0 && deltaMs < 250) {
          this.fpsSamples.push(deltaMs);
          if (this.fpsSamples.length > 45) this.fpsSamples.shift();
          const avgMs = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
          this.currentFps = Math.min(120, Math.round(1000 / Math.max(avgMs, 1)));
          this.worstFrameMs = Math.round(Math.max(...this.fpsSamples) * 10) / 10;
        }

        if (this.reduceMotion) {
          this.targetScrollY = window.scrollY;
          this.smoothedScrollY = this.targetScrollY;
          if (this.forceNextRender) {
            this.forceNextRender = false;
            this.dispatchFrame(timeSec * 1000, 0, true);
          }
          return;
        }

        lenis.raf(timeSec * 1000);
        this.targetScrollY = lenis.targetScroll ?? window.scrollY;
        this.smoothedScrollY = lenis.scroll ?? window.scrollY;
        this.elapsedSec += dt;

        const forced = this.forceNextRender;
        this.forceNextRender = false;
        this.dispatchFrame(timeSec * 1000, dt, forced);
      };

      gsap.ticker.add(this.tickerFn);
    });

    window.addEventListener("scroll", this.handleNativeScroll, { passive: true });
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    this.motionQuery.addEventListener("change", this.handleMotionChange);
    this.observer = new MutationObserver(this.handleMotionChange);
    this.observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduce-motion"] });
  }

  private detachIfEmpty() {
    if (!this.tickerAttached || this.subscribers.size > 0) return;
    this.tickerAttached = false;

    if (this.tickerFn) {
      gsap.ticker.remove(this.tickerFn);
      this.tickerFn = null;
    }
    this.scrollUnsub?.();
    this.scrollUnsub = null;
    this.lenis?.destroy();
    this.lenis = null;
    this.gsapCtx?.revert();
    this.gsapCtx = null;

    window.removeEventListener("scroll", this.handleNativeScroll);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.motionQuery?.removeEventListener("change", this.handleMotionChange);
    this.motionQuery = null;
    this.observer?.disconnect();
    this.observer = null;
    activeVideoSlots.clear();
  }

  private dispatchFrame(now: number, dt: number, forceRender: boolean) {
    const scrollSettled = Math.abs(this.targetScrollY - this.smoothedScrollY) < 0.08;
    const state: SceneFrameState = {
      now,
      dt,
      elapsedSec: this.elapsedSec,
      targetScrollY: this.targetScrollY,
      smoothedScrollY: this.smoothedScrollY,
      scrollSettled,
      reduceMotion: this.reduceMotion,
      forceRender,
      fps: this.currentFps,
      worstFrameMs: this.worstFrameMs,
    };
    for (const sub of this.subscribers) {
      sub.onFrame(state);
    }
  }

  subscribe(subscriber: SceneLoopSubscriber): () => void {
    this.attach();
    this.subscribers.add(subscriber);
    this.forceNextRender = true;
    return () => {
      this.subscribers.delete(subscriber);
      this.detachIfEmpty();
    };
  }

  wake(forceRender = false) {
    if (typeof window === "undefined" || this.subscribers.size === 0) return;
    if (forceRender) this.forceNextRender = true;
    this.targetScrollY = window.scrollY;
    this.smoothedScrollY = this.lenis && !this.reduceMotion ? (this.lenis.scroll ?? window.scrollY) : window.scrollY;
    if (this.reduceMotion) {
      this.forceNextRender = false;
      this.dispatchFrame(performance.now(), 0, true);
    }
  }

  syncImmediately(forceRender = true) {
    if (typeof window === "undefined" || this.subscribers.size === 0) return;
    this.targetScrollY = window.scrollY;
    this.smoothedScrollY = this.lenis && !this.reduceMotion ? (this.lenis.scroll ?? window.scrollY) : window.scrollY;
    this.dispatchFrame(performance.now(), 0, forceRender);
  }
}

const globalLoopKey = "__campusUnifiedHomeDirector";
const globalScope = globalThis as typeof globalThis & { [globalLoopKey]?: UnifiedHomeDirector };
const homeDirector = globalScope[globalLoopKey] ?? new UnifiedHomeDirector();
globalScope[globalLoopKey] = homeDirector;

export function subscribeSceneLoop(subscriber: SceneLoopSubscriber): () => void {
  return homeDirector.subscribe(subscriber);
}

export function wakeSceneLoop(forceRender = false) {
  homeDirector.wake(forceRender);
}

export function syncSceneLoopImmediately(forceRender = true) {
  homeDirector.syncImmediately(forceRender);
}
