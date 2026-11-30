"use client";

import { useEffect, useRef } from "react";
import styles from "./BrowseWarpBackground.module.css";

interface Star {
  x: number;
  y: number;
  depth: number;
}

const starStyles = [
  { color: "rgb(186 220 255 / 62%)", width: 1.2 },
  { color: "rgb(130 194 245 / 48%)", width: 1 },
  { color: "rgb(188 166 255 / 53%)", width: 1 },
  { color: "rgb(230 238 255 / 75%)", width: 1.5 },
  { color: "rgb(144 231 239 / 40%)", width: 0.8 },
];

const interactiveTarget = "a, button, input, select, textarea, label, form, summary, dialog, [contenteditable], [role='button'], .maplibregl-map";
const maxCanvasPixels = 1_600_000;
const minDepth = 0.12;

function placeStar(star: Star, depth: number) {
  star.x = (Math.random() - 0.5) * depth * 1.18;
  star.y = (Math.random() - 0.5) * depth * 1.3;
  star.depth = depth;
}

export function BrowseWarpBackground() {
  const backdropRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const backdrop = backdropRef.current;
    const canvas = canvasRef.current;
    const surface = backdrop?.parentElement;
    const context = canvas?.getContext("2d");
    if (!backdrop || !canvas || !surface || !context) return;

    const stars: Star[] = [];
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hasReducedMotion = () =>
      motionQuery.matches || document.documentElement.dataset.reduceMotion === "true";

    let reducedMotion = hasReducedMotion();
    let disposed = false;
    let inView = true;
    let pressedPointer: number | null = null;
    let boost = 0;
    let frame: number | null = null;
    let lastDraw = 0;
    let width = 0;
    let height = 0;

    function paint(delta: number) {
      if (!context) return;

      const centerX = width * 0.5;
      const centerY = height * 0.42;
      const travel = (0.065 + boost * 0.87) * delta;
      const tailDepth = 0.012 + boost * 0.13;
      context.clearRect(0, 0, width, height);

      // Batch strokes by color to limit canvas state changes and draw calls.
      for (let styleIndex = 0; styleIndex < starStyles.length; styleIndex += 1) {
        const style = starStyles[styleIndex];
        context.strokeStyle = style.color;
        context.lineWidth = style.width * (1 + boost * 0.25);
        context.beginPath();

        for (let i = styleIndex; i < stars.length; i += starStyles.length) {
          const star = stars[i];
          star.depth -= travel;
          if (star.depth < minDepth) placeStar(star, 0.88 + Math.random() * 0.12);

          let offsetX = star.x * width / star.depth;
          let offsetY = star.y * height / star.depth;
          if (centerX + offsetX < -24 || centerX + offsetX > width + 24 ||
              centerY + offsetY < -24 || centerY + offsetY > height + 24) {
            placeStar(star, 0.88 + Math.random() * 0.12);
            offsetX = star.x * width / star.depth;
            offsetY = star.y * height / star.depth;
          }

          const tail = reducedMotion ? 1 : star.depth / (star.depth + tailDepth);
          context.moveTo(centerX + offsetX * tail - 0.5, centerY + offsetY * tail);
          context.lineTo(centerX + offsetX, centerY + offsetY);
        }
        context.stroke();
      }
    }

    function schedule() {
      if (!disposed && frame === null && width && height && inView && !document.hidden && !reducedMotion) {
        frame = window.requestAnimationFrame(tick);
      }
    }

    function tick(now: number) {
      frame = null;
      const target = pressedPointer === null ? 0 : 1;
      const interval = target || boost > 0.01 ? 1000 / 60 : 1000 / 30;
      if (now - lastDraw >= interval - 1) {
        const delta = lastDraw ? Math.min((now - lastDraw) / 1000, 0.05) : 0;
        const responseTime = target ? 0.24 : 0.62;
        boost += (target - boost) * (1 - Math.exp(-delta / responseTime));
        if (!target && boost < 0.002) boost = 0;
        paint(delta);
        lastDraw = now;
      }
      schedule();
    }

    function pause() {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      lastDraw = 0;
      pressedPointer = null;
      boost = 0;
    }

    function resize() {
      if (disposed || !canvas || !context) return;

      const nextWidth = canvas.clientWidth;
      const nextHeight = canvas.clientHeight;
      if (!nextWidth || !nextHeight) return;

      const nav = window.navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean };
      };
      const isCoarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
      const isConstrainedDevice =
        Boolean(nav.connection?.saveData) ||
        (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2) ||
        (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2);
      const maxDpr = isConstrainedDevice ? 1.15 : isCoarsePointer ? 1.35 : 1.65;
      const ratio = Math.min(window.devicePixelRatio || 1, maxDpr, Math.sqrt(maxCanvasPixels / (nextWidth * nextHeight)));
      const pixelWidth = Math.max(1, Math.floor(nextWidth * ratio));
      const pixelHeight = Math.max(1, Math.floor(nextHeight * ratio));
      if (width === nextWidth && height === nextHeight && canvas.width === pixelWidth && canvas.height === pixelHeight) return;

      width = nextWidth;
      height = nextHeight;
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      context.lineCap = "round";

      const maxStars = isConstrainedDevice ? 110 : 190;
      const minStars = isConstrainedDevice ? 48 : 68;
      const count = Math.min(maxStars, Math.max(minStars, Math.round(width * height / 7_500)));
      stars.length = Math.min(stars.length, count);
      while (stars.length < count) {
        const star = { x: 0, y: 0, depth: 1 };
        placeStar(star, 0.22 + Math.random() * 0.78);
        stars.push(star);
      }

      if (inView && !document.hidden) paint(0);
      schedule();
    }

    function syncPlayback() {
      if (disposed) return;

      if (document.hidden || !inView || reducedMotion) {
        pause();
        if (reducedMotion && inView && !document.hidden && width && height) paint(0);
      } else {
        schedule();
      }
    }

    function onMotionChange() {
      const next = hasReducedMotion();
      if (next === reducedMotion) return;

      reducedMotion = next;
      syncPlayback();
    }

    function press(event: PointerEvent) {
      if (reducedMotion || pressedPointer !== null || event.button !== 0 || !event.isPrimary) return;
      if (!(event.target instanceof Element) || event.target.closest(interactiveTarget)) return;

      pressedPointer = event.pointerId;
      schedule();
    }

    function release(event: PointerEvent) {
      if (pressedPointer === event.pointerId) pressedPointer = null;
    }

    function releaseOutside(event: PointerEvent) {
      // A pointer released outside the window may not deliver a pointerup here.
      if (event.relatedTarget === null) release(event);
    }

    function releaseHold() {
      pressedPointer = null;
    }

    const resizeObserver = new ResizeObserver(resize);
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncPlayback();
    });
    const preferenceObserver = new MutationObserver(onMotionChange);

    resizeObserver.observe(canvas);
    visibilityObserver.observe(backdrop);
    preferenceObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduce-motion"] });
    motionQuery.addEventListener("change", onMotionChange);
    document.addEventListener("visibilitychange", syncPlayback);

    surface.addEventListener("pointerdown", press, { passive: true });
    surface.addEventListener("contextmenu", releaseHold, { passive: true });
    window.addEventListener("pointerup", release, { passive: true });
    window.addEventListener("pointercancel", release, { passive: true });
    window.addEventListener("pointerout", releaseOutside, { passive: true });
    window.addEventListener("blur", releaseHold);
    window.addEventListener("resize", resize);
    resize();

    return () => {
      disposed = true;
      pause();
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      preferenceObserver.disconnect();
      motionQuery.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", syncPlayback);
      surface.removeEventListener("pointerdown", press);
      surface.removeEventListener("contextmenu", releaseHold);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("pointerout", releaseOutside);
      window.removeEventListener("blur", releaseHold);
      window.removeEventListener("resize", resize);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  return (
    <div className={styles.backdrop} ref={backdropRef} aria-hidden="true">
      <canvas className={styles.canvas} ref={canvasRef} data-browse-warp />
    </div>
  );
}
