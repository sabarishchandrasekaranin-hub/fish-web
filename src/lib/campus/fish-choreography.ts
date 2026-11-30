export interface ChoreographyMetrics {
  heroEndDoc: number;
  faqEnterScrollY: number;
  footer60InViewScrollY: number;
  footerTopDoc: number;
  footerHeight: number;
  ctaTopRelFooter: number;
  docMaxScroll: number;
}

export interface ChoreographyKeyframe {
  s: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  pitch: number;
  yaw: number;
  roll: number;
}

export interface FishChoreographyPlan {
  keyframes: ChoreographyKeyframe[];
  sHeroEnd: number;
  sPass1Start: number;
  sFaqEnter: number;
  sFooterArrive: number;
  footerWorldX: number;
  footerWorldY_60: number;
  footerWorldY_100: number;
  footerZ: number;
  pxPerUnitFooter: number;
  targetSize: number;
  footerScale: number;
}

export interface SampledFishPose {
  x: number;
  y: number;
  z: number;
  scale: number;
  pitch: number;
  yaw: number;
  roll: number;
}

export interface FooterIdleOffset {
  dx: number;
  dy: number;
  dRoll: number;
  dYaw: number;
  swimPhase: number;
}

export const MAX_OUTSIDE_DIVE_TILT_DEG = 15;
export const MAX_OUTSIDE_DIVE_TILT_RAD = (MAX_OUTSIDE_DIVE_TILT_DEG * Math.PI) / 180;
export const BASE_RESTING_YAW = -1.674062;
export const BASE_FOOTER_YAW = -Math.PI + BASE_RESTING_YAW;
export const FOOTER_ARRIVE_YAW = -Math.PI * 2 + 1.78;

const TUNABLES = {
  heroRestXFraction: 0.12,
  heroRestYDesktop: 0.75,
  heroRestYMobile: 0.96,
  divePitchRad: -0.82,
  diveEndRightCropFactor: 0.16,
  pass1StartFrac: 0.06,
  pass1EndFrac: 0.42,
  pass1WaveAmpY: 0.24,
  pass1WaveAmpZ: 0.18,
  pass2StartFrac: 0.50,
  pass2EndFrac: 0.88,
  pass2WaveAmpY: 0.20,
  offLeftClearance: 1.38,
  footerWidthFractionDesktop: 0.21,
  footerWidthFractionMobile: 0.54,
  footerCenterXDesktop: 0.49,
  footerCenterXMobile: 0.49,
  footerVerticalSlotFracDesktop: 0.31,
  footerVerticalSlotFracMobile: 0.20,
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}

/**
 * Monotone C1 PCHIP / damped cubic Hermite interpolator in true normalized scroll `s` space.
 * Prevents segment overshoot, velocity spikes, or sudden vertical discontinuities entering the footer.
 */
function evaluateHermiteSeries(
  xs: readonly number[],
  ys: readonly number[],
  s: number,
): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (n === 1 || s <= xs[0]) return ys[0];
  if (s >= xs[n - 1]) return ys[n - 1];

  let i = 0;
  while (i < n - 2 && s > xs[i + 1]) i += 1;

  const x0 = xs[i];
  const x1 = xs[i + 1];
  const h = Math.max(x1 - x0, 1e-6);
  const t = clamp((s - x0) / h, 0, 1);

  const slopes: number[] = [];
  for (let k = 0; k < n - 1; k += 1) {
    slopes.push((ys[k + 1] - ys[k]) / Math.max(xs[k + 1] - xs[k], 1e-6));
  }

  const tangentAt = (idx: number): number => {
    if (idx === 0) return slopes[0] * 0.85;
    if (idx === n - 1) return slopes[n - 2] * 0.55;
    const prev = slopes[idx - 1];
    const next = slopes[idx];
    if (prev * next <= 0) return 0;
    return (2 * prev * next) / (prev + next);
  };

  const m0 = tangentAt(i);
  const m1 = tangentAt(i + 1);
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return h00 * ys[i] + h10 * h * m0 + h01 * ys[i + 1] + h11 * h * m1;
}

export function buildFishChoreographyPlan(
  cameraZ: number,
  cameraY: number,
  cameraX: number,
  cameraFovDeg: number,
  width: number,
  height: number,
  normalizedSize: { x: number; y: number; z: number },
  metrics: ChoreographyMetrics,
): FishChoreographyPlan {
  const aspect = Math.max(width / Math.max(height, 1), 0.32);
  const isNarrow = width <= 760;
  const fovRad = (cameraFovDeg * Math.PI) / 180;
  const halfViewH0 = cameraZ * Math.tan(fovRad * 0.5);
  const visibleWidth0 = halfViewH0 * 2 * aspect;
  const visibleHalfW0 = visibleWidth0 * 0.5;

  const targetSize = isNarrow
    ? Math.min(2.15, Math.max(1.45, visibleWidth0 * 0.64))
    : Math.min(3.2, Math.max(2.2, visibleWidth0 * 0.48));
  const fishHalfLen = normalizedSize.z * targetSize * 0.5;

  const docMax = Math.max(metrics.docMaxScroll, 1);
  const sHeroEnd = clamp(metrics.heroEndDoc / docMax, 0.02, 0.55);
  const sFaqEnter = clamp(metrics.faqEnterScrollY / docMax, sHeroEnd + 0.14, 0.80);
  const sFooterArrive = clamp(metrics.footer60InViewScrollY / docMax, sFaqEnter + 0.10, 0.96);

  const xStart = isNarrow ? 0.04 : visibleHalfW0 * TUNABLES.heroRestXFraction;
  const yStart = isNarrow ? TUNABLES.heroRestYMobile : TUNABLES.heroRestYDesktop;
  const xRightEntry = visibleHalfW0 - fishHalfLen * (isNarrow ? 0.12 : TUNABLES.diveEndRightCropFactor);
  const xOffLeft = -(visibleHalfW0 + fishHalfLen * (isNarrow ? 1.25 : TUNABLES.offLeftClearance));

  const footerZ = isNarrow ? 0.34 : 0.32;
  const halfViewHFooter = (cameraZ - footerZ) * Math.tan(fovRad * 0.5);
  const visibleHeightFooter = Math.max(2 * halfViewHFooter, 1e-4);
  const visibleWidthFooter = visibleHeightFooter * aspect;
  const pxPerUnitFooter = height / visibleHeightFooter;

  const projectedLenFactor = Math.max(Math.abs(Math.sin(FOOTER_ARRIVE_YAW)), 0.85);
  const desiredWidthWorld = visibleWidthFooter *
    (isNarrow ? TUNABLES.footerWidthFractionMobile : TUNABLES.footerWidthFractionDesktop);
  const footerScale = desiredWidthWorld / Math.max(normalizedSize.z * projectedLenFactor, 0.45);
  const footerCenterX = isNarrow ? TUNABLES.footerCenterXMobile : TUNABLES.footerCenterXDesktop;
  const footerWorldX = cameraX + (footerCenterX - 0.5) * visibleWidthFooter;

  const halfFishHeightPx = normalizedSize.y * footerScale * 0.5 * pxPerUnitFooter;
  const verticalSlotFrac = isNarrow
    ? TUNABLES.footerVerticalSlotFracMobile
    : TUNABLES.footerVerticalSlotFracDesktop;
  const maxSafeSlotOffsetPx = Math.max(
    halfFishHeightPx + 14,
    metrics.ctaTopRelFooter - halfFishHeightPx - (isNarrow ? 16 : 30),
  );
  const footerSlotOffsetPx = clamp(
    metrics.footerHeight * verticalSlotFrac,
    halfFishHeightPx + (isNarrow ? 82 : 24),
    maxSafeSlotOffsetPx,
  );

  const vpYArrive = clamp(
    metrics.footerTopDoc - metrics.footer60InViewScrollY + footerSlotOffsetPx,
    halfFishHeightPx + 76,
    height - halfFishHeightPx - 28,
  );
  const vpY100 = clamp(
    metrics.footerTopDoc - metrics.docMaxScroll + footerSlotOffsetPx,
    halfFishHeightPx + 76,
    height - halfFishHeightPx - 24,
  );

  const footerWorldY_60 = cameraY + (height * 0.5 - vpYArrive) / pxPerUnitFooter;
  const footerWorldY_100 = cameraY + (height * 0.5 - vpY100) / pxPerUnitFooter;

  const xPass2PeakRight = Math.min(
    visibleHalfW0 - fishHalfLen * 0.12,
    Math.max(footerWorldX + (isNarrow ? 0.52 : 0.96), visibleHalfW0 * 0.48),
  );

  const sPass1Start = lerp(sHeroEnd, sFaqEnter, TUNABLES.pass1StartFrac);
  const sPass1End = lerp(sHeroEnd, sFaqEnter, TUNABLES.pass1EndFrac);
  const sTurnMid = lerp(sHeroEnd, sFaqEnter, (TUNABLES.pass1EndFrac + TUNABLES.pass2StartFrac) * 0.5);
  const sPass2Start = lerp(sHeroEnd, sFaqEnter, TUNABLES.pass2StartFrac);
  const sPass2End = lerp(sHeroEnd, sFaqEnter, TUNABLES.pass2EndFrac);

  // Spread the upward swim into the footer across Pass 2 + FAQ so there is NEVER a sudden climb.
  const yPass2Mid = lerp(-0.08, footerWorldY_60, 0.25);
  const yFaqStart = lerp(-0.08, footerWorldY_60, 0.56);
  const yPreFooter = lerp(yFaqStart, footerWorldY_60, easeOutCubic(0.68));
  const yawTurnMid = lerp(BASE_FOOTER_YAW, BASE_RESTING_YAW, 0.5);

  const keyframes: ChoreographyKeyframe[] = [
    {
      s: 0.0,
      x: xStart,
      y: yStart,
      z: 0,
      scale: targetSize,
      pitch: 0,
      yaw: BASE_RESTING_YAW,
      roll: 0,
    },
    {
      s: sHeroEnd * 0.5,
      x: lerp(xStart, xRightEntry, 0.54),
      y: isNarrow ? -0.46 : -0.66,
      z: 0.40,
      scale: targetSize,
      pitch: TUNABLES.divePitchRad,
      yaw: -2.06,
      roll: 0.88,
    },
    {
      s: sHeroEnd,
      x: xRightEntry + fishHalfLen * 0.10,
      y: isNarrow ? -0.52 : -0.72,
      z: 0.22,
      scale: targetSize,
      pitch: -0.52,
      yaw: -2.45,
      roll: 0.56,
    },
    {
      s: sPass1Start,
      x: xRightEntry,
      y: isNarrow ? 0.22 : 0.30,
      z: 0.16,
      scale: targetSize,
      pitch: clamp(0.06, -MAX_OUTSIDE_DIVE_TILT_RAD, MAX_OUTSIDE_DIVE_TILT_RAD),
      yaw: BASE_FOOTER_YAW,
      roll: clamp(-0.08, -MAX_OUTSIDE_DIVE_TILT_RAD, MAX_OUTSIDE_DIVE_TILT_RAD),
    },
    {
      s: lerp(sPass1Start, sPass1End, 0.32),
      x: lerp(xRightEntry, xOffLeft, 0.32),
      y: (isNarrow ? 0.20 : 0.26) + TUNABLES.pass1WaveAmpY * 0.65,
      z: 0.16 + TUNABLES.pass1WaveAmpZ,
      scale: targetSize,
      pitch: 0.10,
      yaw: BASE_FOOTER_YAW + 0.07,
      roll: 0.12,
    },
    {
      s: lerp(sPass1Start, sPass1End, 0.68),
      x: lerp(xRightEntry, xOffLeft, 0.68),
      y: -0.06 - TUNABLES.pass1WaveAmpY * 0.45,
      z: 0.16 + TUNABLES.pass1WaveAmpZ * 0.40,
      scale: targetSize,
      pitch: -0.09,
      yaw: BASE_FOOTER_YAW - 0.05,
      roll: -0.10,
    },
    {
      s: sPass1End,
      x: xOffLeft,
      y: -0.10,
      z: 0.16,
      scale: targetSize,
      pitch: 0,
      yaw: BASE_FOOTER_YAW,
      roll: 0,
    },
    {
      s: sTurnMid,
      x: xOffLeft * 1.04,
      y: 0.04,
      z: 0.18,
      scale: targetSize,
      pitch: 0.02,
      yaw: yawTurnMid,
      roll: 0.12,
    },
    {
      s: sPass2Start,
      x: xOffLeft,
      y: 0.14,
      z: 0.20,
      scale: targetSize,
      pitch: 0.03,
      yaw: BASE_RESTING_YAW,
      roll: 0.06,
    },
    {
      s: lerp(sPass2Start, sPass2End, 0.35),
      x: lerp(xOffLeft, xPass2PeakRight, 0.35),
      y: 0.16 + TUNABLES.pass2WaveAmpY * 0.55,
      z: 0.32,
      scale: targetSize,
      pitch: 0.05,
      yaw: BASE_RESTING_YAW + 0.05,
      roll: 0.10,
    },
    {
      s: lerp(sPass2Start, sPass2End, 0.72),
      x: lerp(xOffLeft, xPass2PeakRight, 0.74),
      y: yPass2Mid,
      z: 0.36,
      scale: lerp(targetSize, footerScale, 0.08),
      pitch: 0.08,
      yaw: BASE_RESTING_YAW - 0.04,
      roll: -0.06,
    },
    {
      s: sFaqEnter,
      x: xPass2PeakRight,
      y: yFaqStart,
      z: 0.38,
      scale: lerp(targetSize, footerScale, 0.32),
      pitch: 0.06,
      yaw: lerp(BASE_RESTING_YAW, FOOTER_ARRIVE_YAW, 0.24),
      roll: 0.07,
    },
    {
      s: lerp(sFaqEnter, sFooterArrive, 0.54),
      x: lerp(xPass2PeakRight, footerWorldX, easeOutCubic(0.58)),
      y: yPreFooter,
      z: 0.35,
      scale: lerp(targetSize, footerScale, easeOutCubic(0.76)),
      pitch: 0.03,
      yaw: lerp(BASE_RESTING_YAW, FOOTER_ARRIVE_YAW, easeOutCubic(0.76)),
      roll: 0.08,
    },
    {
      s: sFooterArrive,
      x: footerWorldX,
      y: footerWorldY_60,
      z: footerZ,
      scale: footerScale,
      pitch: 0,
      yaw: FOOTER_ARRIVE_YAW,
      roll: 0,
    },
    {
      s: 1.0,
      x: footerWorldX,
      y: footerWorldY_100,
      z: footerZ,
      scale: footerScale,
      pitch: 0,
      yaw: FOOTER_ARRIVE_YAW,
      roll: 0,
    },
  ];

  // Guarantee strict monotonic s and clamp pitch/roll outside the hero dive window.
  const sTiltClampStart = sPass1Start;
  for (let i = 1; i < keyframes.length; i += 1) {
    if (keyframes[i].s <= keyframes[i - 1].s) {
      keyframes[i].s = Math.min(1, keyframes[i - 1].s + 0.002);
    }
    if (keyframes[i].s >= sTiltClampStart) {
      keyframes[i].pitch = clamp(keyframes[i].pitch, -MAX_OUTSIDE_DIVE_TILT_RAD, MAX_OUTSIDE_DIVE_TILT_RAD);
      keyframes[i].roll = clamp(keyframes[i].roll, -MAX_OUTSIDE_DIVE_TILT_RAD, MAX_OUTSIDE_DIVE_TILT_RAD);
    }
  }

  return {
    keyframes,
    sHeroEnd,
    sPass1Start,
    sFaqEnter,
    sFooterArrive,
    footerWorldX,
    footerWorldY_60,
    footerWorldY_100,
    footerZ,
    pxPerUnitFooter,
    targetSize,
    footerScale,
  };
}

export function sampleFishChoreography(
  plan: FishChoreographyPlan,
  scrollProgress: number,
  reduceMotion = false,
): SampledFishPose {
  const s = clamp(scrollProgress, 0, 1);
  const effectiveS = reduceMotion && s < plan.sFooterArrive
    ? (s < plan.sHeroEnd ? 0 : plan.sPass1Start)
    : s;

  const kf = plan.keyframes;
  const xs = kf.map((k) => k.s);

  const x = evaluateHermiteSeries(xs, kf.map((k) => k.x), effectiveS);
  const y = evaluateHermiteSeries(xs, kf.map((k) => k.y), effectiveS);
  const z = evaluateHermiteSeries(xs, kf.map((k) => k.z), effectiveS);
  const scale = evaluateHermiteSeries(xs, kf.map((k) => k.scale), effectiveS);
  const yaw = evaluateHermiteSeries(xs, kf.map((k) => k.yaw), effectiveS);
  let pitch = evaluateHermiteSeries(xs, kf.map((k) => k.pitch), effectiveS);
  let roll = evaluateHermiteSeries(xs, kf.map((k) => k.roll), effectiveS);

  if (effectiveS >= plan.sPass1Start) {
    pitch = clamp(pitch, -MAX_OUTSIDE_DIVE_TILT_RAD, MAX_OUTSIDE_DIVE_TILT_RAD);
    roll = clamp(roll, -MAX_OUTSIDE_DIVE_TILT_RAD, MAX_OUTSIDE_DIVE_TILT_RAD);
  }

  return { x, y, z, scale, pitch, yaw, roll };
}

export function computeFooterIdleMotion(
  elapsedSec: number,
  sNow: number,
  plan: FishChoreographyPlan,
  reduceMotion: boolean,
): FooterIdleOffset {
  if (reduceMotion) {
    return { dx: 0, dy: 0, dRoll: 0, dYaw: 0, swimPhase: 0 };
  }

  const footerBlend = clamp((sNow - (plan.sFooterArrive - 0.14)) / 0.14, 0, 1);
  const smoothFooter = footerBlend * footerBlend * (3 - 2 * footerBlend);
  const pxUnit = Math.max(plan.pxPerUnitFooter, 60);

  // Target in footer: bob +-14px (3.5s), slow horizontal drift +-24px, roll +-3deg, continuous tail swim wave
  const bobWorld = (14 / pxUnit) * smoothFooter + 0.022 * (1 - smoothFooter);
  const driftWorld = (24 / pxUnit) * smoothFooter;
  const dy = Math.sin((elapsedSec * Math.PI * 2) / 3.5) * bobWorld;
  const dx = Math.sin((elapsedSec * Math.PI * 2) / 7.0 + 0.45) * driftWorld;
  const rollAmp = ((3 * Math.PI) / 180) * smoothFooter + 0.015 * (1 - smoothFooter);
  const dRoll = Math.cos((elapsedSec * Math.PI * 2) / 3.8) * rollAmp;
  const dYaw = Math.sin((elapsedSec * Math.PI * 2) / 4.6) * (((2.6 * Math.PI) / 180) * smoothFooter + 0.024);

  return {
    dx,
    dy,
    dRoll,
    dYaw,
    swimPhase: elapsedSec * 4.2,
  };
}
