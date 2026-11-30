"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { getHeroDiveDistance, isReducedMotionPreferred, subscribeSceneLoop, wakeSceneLoop } from "@/lib/campus/scene-loop";

interface ReflectedMaterialEntry {
  material: THREE.Material;
  baseOpacity: number;
}

interface ScrollKeyframe {
  s: number;
  pos: THREE.Vector3;
  scale: number;
  pitch: number;
  yaw: number;
  roll: number;
}

interface HeroDiveLayout {
  globalCurve: THREE.CatmullRomCurve3;
  keyframes: ScrollKeyframe[];
  sHeroEnd: number;
  sPass1Start: number;
  sFaqEnter: number;
  sFooterArrive: number;
  footerWorldX: number;
  footerWorldY_60: number;
  footerWorldY_100: number;
  footerZ: number;
  targetSize: number;
  footerScale: number;
}

interface FooterLayoutMetrics {
  heroEndDoc: number;
  faqEnterScrollY: number;
  footer60InViewScrollY: number;
  footerTopDoc: number;
  footerHeight: number;
  ctaTopRelFooter: number;
  docMaxScroll: number;
}

interface FooterJellyEntry {
  mesh: THREE.Object3D;
  normX: number;
  normY: number;
  baseZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  baseScale: number;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  phase: number;
  pulsePeriod: number;
  tentacleBones: Array<{
    bone: THREE.Object3D;
    phaseOffset: number;
    weight: number;
  }>;
}

const BASE_RESTING_YAW = -1.674062; // facing RIGHT (hero rest & Pass 2 left->right)
const BASE_FOOTER_YAW = -Math.PI + BASE_RESTING_YAW; // -4.815655 (facing LEFT for Pass 1 right->left)
const FOOTER_ARRIVE_YAW = -Math.PI * 2 + 1.62; // -4.663185 (head LEFT, slight 3/4 view matching screenshot-footer.png)

/**
 * Exposed scroll-choreography tunables so passes, wave amplitude, yaw, and footer pose stay easy to refine.
 */
const FISH_CHOREOGRAPHY_TUNABLES = {
  heroRestXFraction: 0.12,
  heroRestYDesktop: 0.75,
  heroRestYMobile: 0.96,
  divePitchRad: -0.82,
  diveEndRightCropFactor: 0.16,
  pass1StartFrac: 0.065,
  pass1EndFrac: 0.44,
  pass1WaveAmpY: 0.34,
  pass1WaveAmpZ: 0.24,
  pass2StartFrac: 0.52,
  pass2EndFrac: 0.92,
  pass2WaveAmpY: 0.28,
  offLeftClearance: 1.42, // guarantees tail exits completely off the left edge between Pass 1 & Pass 2
  footerWidthFractionDesktop: 0.455,
  footerWidthFractionMobile: 0.66,
  footerCenterXDesktop: 0.588,
  footerCenterXMobile: 0.56,
  footerVerticalSlotFracDesktop: 0.72,
  footerVerticalSlotFracMobile: 0.72,
} as const;

const FISH_BACK_AZURE = new THREE.Color("#3ab3f8");
const FISH_HIGHLIGHT_AZURE = new THREE.Color("#bee6fc");
const FISH_FLANK_VIOLET = new THREE.Color("#8a6fd7");
const FISH_BELLY_MAGENTA = new THREE.Color("#bc5ae6");

const HERO_FILL_COLOR = new THREE.Color(0xff9aa5);
const OCEAN_FILL_COLOR = new THREE.Color(0x64d1ec);
const HERO_GROUND_COLOR = new THREE.Color(0x685075);
const OCEAN_GROUND_COLOR = new THREE.Color(0x234879);

function remapFishBaseTexture(sourceTexture: THREE.Texture): THREE.CanvasTexture | null {
  const sourceImage = sourceTexture.image as { width?: number; height?: number } | undefined;
  const width = sourceImage?.width ?? 0;
  const height = sourceImage?.height ?? 0;
  if (!sourceImage || width <= 0 || height <= 0) return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.drawImage(sourceImage as CanvasImageSource, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  for (let idx = 0; idx < data.length; idx += 4) {
    const px = (idx >> 2) % width;
    const py = Math.floor((idx >> 2) / width);
    const nx = px / width;
    const ny = py / height;

    const r = data[idx] / 255;
    const g = data[idx + 1] / 255;
    const b = data[idx + 2] / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const sat = mx > 0.001 ? (mx - mn) / mx : 0;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    // Eye iris & pupil live at normalized (0.7593, 0.8276) on the fish atlas (flipY=false)
    const eyeDist = Math.hypot(nx - 0.7593, ny - 0.8276);
    const pupilMask = 1 - THREE.MathUtils.smoothstep(eyeDist, 0.013, 0.0185);
    const irisMask =
      THREE.MathUtils.smoothstep(eyeDist, 0.014, 0.0205) *
      (1 - THREE.MathUtils.smoothstep(eyeDist, 0.036, 0.043));
    const eyeMask = Math.min(1, pupilMask + irisMask);

    const darkW = (1 - THREE.MathUtils.smoothstep(mx, 0.08, 0.38)) * (1 - eyeMask);

    // Warm orange/red fins, mouth, and gill edges (excluding eye)
    const warmRaw =
      THREE.MathUtils.clamp((r - b - 0.12) / 0.36, 0, 1) *
      THREE.MathUtils.clamp((sat - 0.18) / 0.26, 0, 1);
    const warmW = warmRaw * (1 - darkW) * (1 - eyeMask);
    const whiteW = Math.max(0, 1 - darkW - warmW - eyeMask);

    // Target colors in sRGB 0..255 matching reference art:
    // - indigo (#2d1662), peach-orange (#f8858d), gold eye (#e1b764)
    const indigoMul = 0.5 + 0.8 * THREE.MathUtils.smoothstep(mx, 0, 0.36);
    const indR = 45 * indigoMul;
    const indG = 22 * indigoMul;
    const indB = 98 * indigoMul;

    const warmHighlight = THREE.MathUtils.smoothstep(g / Math.max(r, 0.01), 0.42, 0.72);
    const warmLum = 0.56 + 0.46 * lum;
    const peachR = THREE.MathUtils.lerp(248, 255, warmHighlight * 0.4) * warmLum;
    const peachG = THREE.MathUtils.lerp(133, 158, warmHighlight * 0.4) * warmLum;
    const peachB = THREE.MathUtils.lerp(141, 150, warmHighlight * 0.4) * warmLum;

    const irisMul = 0.88 + 0.72 * lum;
    const goldR = 225 * irisMul;
    const goldG = 183 * irisMul;
    const goldB = 100 * irisMul;

    const pupilR = 20;
    const pupilG = 9;
    const pupilB = 50;

    // Preserve scale pattern shading cleanly without clipping to white so azure scales stay vibrant.
    const neutralGray = THREE.MathUtils.clamp(0.16 + lum * 0.76, 0.34, 0.92) * 255;

    const totalW = Math.max(darkW + warmW + whiteW + irisMask + pupilMask, 1e-4);
    const outR =
      (darkW * indR + warmW * peachR + whiteW * neutralGray + irisMask * goldR + pupilMask * pupilR) / totalW;
    const outG =
      (darkW * indG + warmW * peachG + whiteW * neutralGray + irisMask * goldG + pupilMask * pupilG) / totalW;
    const outB =
      (darkW * indB + warmW * peachB + whiteW * neutralGray + irisMask * goldB + pupilMask * pupilB) / totalW;

    data[idx] = THREE.MathUtils.clamp(Math.round(outR), 0, 255);
    data[idx + 1] = THREE.MathUtils.clamp(Math.round(outG), 0, 255);
    data[idx + 2] = THREE.MathUtils.clamp(Math.round(outB), 0, 255);
  }

  ctx.putImageData(imageData, 0, 0);
  const remapped = new THREE.CanvasTexture(canvas);
  remapped.flipY = false;
  remapped.colorSpace = THREE.SRGBColorSpace;
  remapped.wrapS = sourceTexture.wrapS;
  remapped.wrapT = sourceTexture.wrapT;
  remapped.anisotropy = 4;
  remapped.needsUpdate = true;
  return remapped;
}

function applyFishPaletteShader(material: THREE.MeshStandardMaterial) {
  material.customProgramCacheKey = () => "peach-fish-recolor-v2";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFishBackAzure = { value: FISH_BACK_AZURE };
    shader.uniforms.uFishHighlightAzure = { value: FISH_HIGHLIGHT_AZURE };
    shader.uniforms.uFishFlankViolet = { value: FISH_FLANK_VIOLET };
    shader.uniforms.uFishBellyMagenta = { value: FISH_BELLY_MAGENTA };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vFishHeightT;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFishHeightT = clamp((position.y + 0.42) / 0.84, 0.0, 1.0);",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vFishHeightT;
uniform vec3 uFishBackAzure;
uniform vec3 uFishHighlightAzure;
uniform vec3 uFishFlankViolet;
uniform vec3 uFishBellyMagenta;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  float mxC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
  float mnC = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  float satC = (mxC - mnC) / max(mxC, 0.0001);
  float neutralBody = clamp(1.0 - satC * 4.5, 0.0, 1.0) * smoothstep(0.14, 0.36, mxC);
  vec3 ventralBlend = mix(uFishBellyMagenta, uFishFlankViolet, smoothstep(0.06, 0.44, vFishHeightT));
  vec3 bodyGrad = mix(ventralBlend, uFishBackAzure, smoothstep(0.32, 0.72, vFishHeightT));
  float dorsalCrown = smoothstep(0.84, 1.0, vFishHeightT);
  bodyGrad = mix(bodyGrad, uFishFlankViolet, dorsalCrown * 0.28);
  float topSpec = smoothstep(0.68, 0.94, vFishHeightT) * smoothstep(0.72, 0.94, mxC);
  bodyGrad = mix(bodyGrad, uFishHighlightAzure, topSpec * 0.24);
  vec3 tintedNeutral = bodyGrad * clamp(mxC * 0.82 + 0.03, 0.0, 0.88);
  diffuseColor.rgb = mix(diffuseColor.rgb, tintedNeutral, neutralBody);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
  vec3 fishViewDir = normalize(vViewPosition);
  float fishFresnel = pow(1.0 - clamp(abs(dot(normalize(normal), fishViewDir)), 0.0, 1.0), 2.8);
  vec3 fishSheen = mix(uFishBellyMagenta, uFishHighlightAzure, smoothstep(0.18, 0.84, vFishHeightT));
  totalEmissiveRadiance += fishSheen * (fishFresnel * 0.14);
}`,
      );
  };
  material.needsUpdate = true;
}

function upgradeToPhysicalFishMaterial(source: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial {
  const isEyeCornea = source.name === "fish_Eyes";
  const physical = new THREE.MeshPhysicalMaterial({
    name: source.name,
    color: source.color.clone(),
    map: source.map,
    normalMap: source.normalMap,
    normalScale: source.normalScale.clone(),
    roughnessMap: source.roughnessMap,
    metalnessMap: source.metalnessMap,
    aoMap: source.aoMap,
    aoMapIntensity: source.aoMapIntensity,
    emissive: source.emissive.clone(),
    emissiveMap: source.emissiveMap,
    emissiveIntensity: source.emissiveIntensity,
    alphaMap: source.alphaMap,
    alphaTest: source.alphaTest,
    transparent: source.transparent,
    opacity: source.opacity,
    side: source.side,
    depthWrite: source.depthWrite,
    metalness: source.metalness,
    roughness: isEyeCornea ? source.roughness : Math.max(source.roughness, 0.46),
    envMapIntensity: isEyeCornea ? source.envMapIntensity : Math.min(source.envMapIntensity, 0.38),
    iridescence: isEyeCornea ? 0.15 : 0.5,
    iridescenceIOR: 1.35,
    iridescenceThicknessRange: [180, 520],
    clearcoat: isEyeCornea ? 0.45 : 0.2,
    clearcoatRoughness: isEyeCornea ? 0.08 : 0.26,
  });
  if (!isEyeCornea) {
    applyFishPaletteShader(physical);
  }
  return physical;
}

function recolorFishModel(root: THREE.Object3D): THREE.CanvasTexture[] {
  const texCache = new Map<THREE.Texture, THREE.CanvasTexture>();
  const matCache = new Map<THREE.Material, THREE.Material>();
  const created: THREE.CanvasTexture[] = [];
  const replacedSources = new Set<THREE.Texture>();
  const replacedMaterials = new Set<THREE.Material>();

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const isArray = Array.isArray(object.material);
    const materials: THREE.Material[] = isArray ? object.material : [object.material];
    const upgraded: THREE.Material[] = materials.map((material: THREE.Material) => {
      const cachedMat = matCache.get(material);
      if (cachedMat) return cachedMat;
      if (!(material instanceof THREE.MeshStandardMaterial)) return material;

      if (material.map) {
        const origMap = material.map;
        let remapped = texCache.get(origMap);
        if (!remapped) {
          const generated = remapFishBaseTexture(origMap);
          if (generated) {
            remapped = generated;
            texCache.set(origMap, remapped);
            created.push(remapped);
            replacedSources.add(origMap);
          }
        }
        if (remapped) {
          material.map = remapped;
        }
      }

      const physical = material instanceof THREE.MeshPhysicalMaterial ? material : upgradeToPhysicalFishMaterial(material);
      if (physical === material && material.name !== "fish_Eyes") {
        physical.envMapIntensity = Math.min(physical.envMapIntensity, 0.38);
        physical.roughness = Math.max(physical.roughness, 0.46);
        physical.iridescence = 0.5;
        physical.iridescenceIOR = 1.35;
        physical.iridescenceThicknessRange = [180, 520];
        physical.clearcoat = 0.2;
        physical.clearcoatRoughness = 0.26;
        applyFishPaletteShader(physical);
      } else if (physical !== material) {
        replacedMaterials.add(material);
      }
      matCache.set(material, physical);
      return physical;
    });
    object.material = isArray ? upgraded : upgraded[0];
  });

  for (const oldMat of replacedMaterials) {
    oldMat.dispose();
  }
  for (const src of replacedSources) {
    src.dispose();
  }
  return created;
}

function applyJellyGlowShader(material: THREE.MeshStandardMaterial) {
  material.customProgramCacheKey = () => "peach-jelly-glow-v4";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vJellyLocalY;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvJellyLocalY = clamp(position.y, -1.5, 1.5);",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vJellyLocalY;",
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  float jLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  float marginTint = 1.0 - smoothstep(-0.35, 0.45, vJellyLocalY);
  vec3 jShadowBlue = vec3(0.14, 0.34, 0.88);
  vec3 jBodyBlueWhite = vec3(0.62, 0.86, 1.0);
  vec3 jBody = mix(jShadowBlue, jBodyBlueWhite, smoothstep(0.08, 0.72, jLum));
  jBody = mix(jBody, vec3(0.72, 0.38, 0.96), marginTint * 0.48);
  diffuseColor.rgb = jBody * (0.18 + 0.18 * smoothstep(0.04, 0.86, jLum));
  diffuseColor.a = clamp(diffuseColor.a * (0.28 + 0.42 * jLum), 0.14, 0.84);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
  vec3 jViewDir = normalize(vViewPosition);
  float jNdotV = clamp(abs(dot(normalize(normal), jViewDir)), 0.0, 1.0);
  float jRim = pow(1.0 - jNdotV, 1.4);
  float marginTint = 1.0 - smoothstep(-0.35, 0.45, vJellyLocalY);
  vec3 jCoreGlow = vec3(0.32, 0.72, 1.0);
  vec3 jVioletRim = vec3(0.58, 0.32, 1.0);
  vec3 jPinkRim = vec3(0.98, 0.34, 0.86);
  vec3 jEdgeGlow = mix(jVioletRim, jPinkRim, smoothstep(0.2, 0.86, jRim * 0.75 + marginTint * 0.45));
  totalEmissiveRadiance = jCoreGlow * (0.08 + 0.16 * diffuseColor.a) + jEdgeGlow * (0.14 + 0.62 * jRim);
  diffuseColor.a = clamp(max(diffuseColor.a, jRim * 0.82), 0.14, 0.88);
}`,
      );
  };
  material.needsUpdate = true;
}

function recolorJellyfishModel(root: THREE.Object3D) {
  const matCache = new Map<THREE.Material, THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.frustumCulled = false;
    const origMats = Array.isArray(object.material) ? object.material : [object.material];
    const clonedMats = origMats.map((orig) => {
      const existing = matCache.get(orig);
      if (existing) return existing;
      const cloned = orig.clone();
      cloned.side = THREE.DoubleSide;
      cloned.transparent = true;
      cloned.depthWrite = false;
      if (cloned instanceof THREE.MeshStandardMaterial) {
        cloned.color.setHex(0xffffff);
        cloned.emissive.setHex(0x000000);
        cloned.emissiveIntensity = 1.0;
        cloned.envMapIntensity = 0.14;
        cloned.roughness = 0.72;
        cloned.metalness = 0.0;
        applyJellyGlowShader(cloned);
      } else if (cloned instanceof THREE.MeshBasicMaterial) {
        cloned.color.setHex(0x8bc8ff);
        cloned.opacity = Math.min(cloned.opacity, 0.65);
      }
      matCache.set(orig, cloned);
      return cloned;
    });
    object.material = Array.isArray(object.material) ? clonedMats : clonedMats[0];
  });
}

function disposeObjectResources(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) {
          value.dispose();
        }
      }
      material.dispose();
    }
  });
}

function computeHeroDiveLayout(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  normalizedSize: THREE.Vector3,
  metrics: FooterLayoutMetrics,
): HeroDiveLayout {
  const t = FISH_CHOREOGRAPHY_TUNABLES;
  const aspect = Math.max(width / Math.max(height, 1), 0.32);
  const isNarrow = width <= 760;
  const halfViewH0 = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const visibleWidth0 = halfViewH0 * 2 * aspect;
  const visibleHalfW0 = visibleWidth0 * 0.5;

  const targetSize = isNarrow
    ? Math.min(2.15, Math.max(1.45, visibleWidth0 * 0.64))
    : Math.min(3.2, Math.max(2.2, visibleWidth0 * 0.48));

  const fishHalfLen = normalizedSize.z * targetSize * 0.5;

  // Normalized landmarks along total page scroll [0..1]
  const docMax = Math.max(metrics.docMaxScroll, 1);
  const sHeroEnd = THREE.MathUtils.clamp(metrics.heroEndDoc / docMax, 0.001, 0.65);
  const sFaqEnter = THREE.MathUtils.clamp(metrics.faqEnterScrollY / docMax, sHeroEnd + 0.12, 0.86);
  const sFooterArrive = THREE.MathUtils.clamp(metrics.footer60InViewScrollY / docMax, sFaqEnter + 0.08, 0.98);

  // Hero anchors: float facing RIGHT left of centre-right of headline, then dive left->right to cropped RIGHT edge
  const xStart = isNarrow ? 0.04 : visibleHalfW0 * t.heroRestXFraction;
  const yStart = isNarrow ? t.heroRestYMobile : t.heroRestYDesktop;
  const xRightEntry = visibleHalfW0 - fishHalfLen * (isNarrow ? 0.12 : t.diveEndRightCropFactor);
  const xOffLeft = -(visibleHalfW0 + fishHalfLen * (isNarrow ? 1.25 : t.offLeftClearance));

  // Footer resting pose matching 03-current-look/screenshot-footer.png: large, right of center, head LEFT
  const footerZ = isNarrow ? 0.34 : 0.32;
  const halfViewHFooter = (camera.position.z - footerZ) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const visibleHeightFooter = Math.max(2 * halfViewHFooter, 1e-4);
  const visibleWidthFooter = visibleHeightFooter * aspect;
  const pxPerUnitH = height / visibleHeightFooter;

  const projectedLenFactor = Math.max(Math.abs(Math.sin(FOOTER_ARRIVE_YAW)), 0.85);
  const desiredWidthWorld = visibleWidthFooter *
    (isNarrow ? t.footerWidthFractionMobile : t.footerWidthFractionDesktop);
  const footerScale = desiredWidthWorld / Math.max(normalizedSize.z * projectedLenFactor, 0.45);
  const footerCenterX = isNarrow ? t.footerCenterXMobile : t.footerCenterXDesktop;
  const footerWorldX = camera.position.x + (footerCenterX - 0.5) * visibleWidthFooter;

  const halfFishHeightPx = normalizedSize.y * footerScale * 0.5 * pxPerUnitH;
  const verticalSlotFrac = isNarrow ? t.footerVerticalSlotFracMobile : t.footerVerticalSlotFracDesktop;
  const footerSlotOffsetPx = THREE.MathUtils.clamp(
    metrics.footerHeight * verticalSlotFrac,
    halfFishHeightPx + 96,
    Math.max(halfFishHeightPx + 96, metrics.footerHeight - halfFishHeightPx - (isNarrow ? 34 : 42)),
  );

  // Footer viewport Y at initial arrival vs settled bottom scroll (locked directly over the footer link columns)
  const vpYArrive = THREE.MathUtils.clamp(
    metrics.footerTopDoc - metrics.footer60InViewScrollY + footerSlotOffsetPx,
    halfFishHeightPx + 84,
    height - halfFishHeightPx - 28,
  );
  const vpY100 = THREE.MathUtils.clamp(
    metrics.footerTopDoc - metrics.docMaxScroll + footerSlotOffsetPx,
    halfFishHeightPx + 84,
    height - halfFishHeightPx - 24,
  );
  const footerWorldY_60 = camera.position.y + (height * 0.5 - vpYArrive) / pxPerUnitH;
  const footerWorldY_100 = camera.position.y + (height * 0.5 - vpY100) / pxPerUnitH;

  const xPass2PeakRight = Math.min(
    visibleHalfW0 - fishHalfLen * 0.12,
    Math.max(footerWorldX + (isNarrow ? 0.55 : 1.05), visibleHalfW0 * 0.52),
  );

  const sPass1Start = THREE.MathUtils.lerp(sHeroEnd, sFaqEnter, t.pass1StartFrac);
  const sPass1End = THREE.MathUtils.lerp(sHeroEnd, sFaqEnter, t.pass1EndFrac);
  const sTurnMid = THREE.MathUtils.lerp(sHeroEnd, sFaqEnter, (t.pass1EndFrac + t.pass2StartFrac) * 0.5);
  const sPass2Start = THREE.MathUtils.lerp(sHeroEnd, sFaqEnter, t.pass2StartFrac);
  const sPass2End = THREE.MathUtils.lerp(sHeroEnd, sFaqEnter, t.pass2EndFrac);

  const yawTurnMid = THREE.MathUtils.lerp(BASE_FOOTER_YAW, BASE_RESTING_YAW, 0.5);
  const approachEase1 = THREE.MathUtils.smoothstep(0.34, 0, 1);
  const approachEase2 = THREE.MathUtils.smoothstep(0.68, 0, 1);
  const yFaqStart = isNarrow ? -0.14 : -0.1;

  // Single continuous path over total scroll [0..1] (hero rest -> dive -> Pass 1 R->L -> off-left turn -> Pass 2 L->R -> footer)
  const keyframes: ScrollKeyframe[] = [
    {
      s: 0.0,
      pos: new THREE.Vector3(xStart, yStart, 0),
      scale: targetSize,
      pitch: 0,
      yaw: BASE_RESTING_YAW,
      roll: 0,
    },
    {
      s: sHeroEnd * 0.5,
      pos: new THREE.Vector3(THREE.MathUtils.lerp(xStart, xRightEntry, 0.54), isNarrow ? -0.56 : -0.82, 0.42),
      scale: targetSize,
      pitch: t.divePitchRad,
      yaw: -2.06,
      roll: 1.02,
    },
    {
      s: sHeroEnd,
      pos: new THREE.Vector3(xRightEntry + fishHalfLen * 0.14, isNarrow ? -0.66 : -0.88, 0.23),
      scale: targetSize,
      pitch: -0.72,
      yaw: -2.45,
      roll: 0.89,
    },
    {
      s: sPass1Start,
      pos: new THREE.Vector3(xRightEntry, isNarrow ? 0.24 : 0.34, 0.16),
      scale: targetSize,
      pitch: 0.08,
      yaw: BASE_FOOTER_YAW,
      roll: -0.08,
    },
    {
      s: THREE.MathUtils.lerp(sPass1Start, sPass1End, 0.28),
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xRightEntry, xOffLeft, 0.28),
        (isNarrow ? 0.22 : 0.3) + t.pass1WaveAmpY * 0.72,
        0.16 + t.pass1WaveAmpZ,
      ),
      scale: targetSize,
      pitch: 0.12,
      yaw: BASE_FOOTER_YAW + 0.08,
      roll: 0.14,
    },
    {
      s: THREE.MathUtils.lerp(sPass1Start, sPass1End, 0.58),
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xRightEntry, xOffLeft, 0.58),
        -0.12 - t.pass1WaveAmpY * 0.55,
        0.16 + t.pass1WaveAmpZ * 0.45,
      ),
      scale: targetSize,
      pitch: -0.14,
      yaw: BASE_FOOTER_YAW - 0.06,
      roll: -0.14,
    },
    {
      s: THREE.MathUtils.lerp(sPass1Start, sPass1End, 0.86),
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xRightEntry, xOffLeft, 0.88),
        -0.26,
        0.16,
      ),
      scale: targetSize,
      pitch: -0.08,
      yaw: BASE_FOOTER_YAW - 0.04,
      roll: -0.08,
    },
    {
      s: sPass1End,
      pos: new THREE.Vector3(xOffLeft, -0.18, 0.16),
      scale: targetSize,
      pitch: 0,
      yaw: BASE_FOOTER_YAW,
      roll: 0,
    },
    {
      s: sTurnMid,
      pos: new THREE.Vector3(xOffLeft * 1.06, 0.02, 0.18),
      scale: targetSize,
      pitch: 0,
      yaw: yawTurnMid,
      roll: 0.14,
    },
    {
      s: sPass2Start,
      pos: new THREE.Vector3(xOffLeft, 0.16, 0.2),
      scale: targetSize,
      pitch: -0.04,
      yaw: BASE_RESTING_YAW,
      roll: 0.06,
    },
    {
      s: THREE.MathUtils.lerp(sPass2Start, sPass2End, 0.34),
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xOffLeft, xPass2PeakRight, 0.34),
        0.18 + t.pass2WaveAmpY * 0.65,
        0.32,
      ),
      scale: targetSize,
      pitch: -0.08,
      yaw: BASE_RESTING_YAW + 0.06,
      roll: 0.12,
    },
    {
      s: THREE.MathUtils.lerp(sPass2Start, sPass2End, 0.68),
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xOffLeft, xPass2PeakRight, 0.72),
        -0.18 - t.pass2WaveAmpY * 0.45,
        0.36,
      ),
      scale: THREE.MathUtils.lerp(targetSize, footerScale, 0.05),
      pitch: 0.06,
      yaw: BASE_RESTING_YAW - 0.06,
      roll: -0.1,
    },
    {
      s: sPass2End,
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xOffLeft, xPass2PeakRight, 0.94),
        yFaqStart,
        0.38,
      ),
      scale: THREE.MathUtils.lerp(targetSize, footerScale, 0.1),
      pitch: 0.04,
      yaw: BASE_RESTING_YAW,
      roll: 0.04,
    },
    {
      s: sFaqEnter,
      pos: new THREE.Vector3(xPass2PeakRight, yFaqStart, 0.38),
      scale: THREE.MathUtils.lerp(targetSize, footerScale, 0.22),
      pitch: 0.05,
      yaw: THREE.MathUtils.lerp(BASE_RESTING_YAW, FOOTER_ARRIVE_YAW, 0.16),
      roll: 0.08,
    },
    {
      s: THREE.MathUtils.lerp(sFaqEnter, sFooterArrive, 0.34),
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xPass2PeakRight, footerWorldX, 0.38),
        THREE.MathUtils.lerp(yFaqStart, footerWorldY_60, approachEase1),
        0.4,
      ),
      scale: THREE.MathUtils.lerp(targetSize, footerScale, THREE.MathUtils.lerp(0.22, 1, approachEase1)),
      pitch: 0.05,
      yaw: THREE.MathUtils.lerp(BASE_RESTING_YAW, FOOTER_ARRIVE_YAW, THREE.MathUtils.lerp(0.16, 1, approachEase1)),
      roll: 0.14,
    },
    {
      s: THREE.MathUtils.lerp(sFaqEnter, sFooterArrive, 0.68),
      pos: new THREE.Vector3(
        THREE.MathUtils.lerp(xPass2PeakRight, footerWorldX, 0.78),
        THREE.MathUtils.lerp(yFaqStart, footerWorldY_60, approachEase2),
        0.35,
      ),
      scale: THREE.MathUtils.lerp(targetSize, footerScale, THREE.MathUtils.lerp(0.22, 1, approachEase2)),
      pitch: 0.02,
      yaw: THREE.MathUtils.lerp(BASE_RESTING_YAW, FOOTER_ARRIVE_YAW, THREE.MathUtils.lerp(0.16, 1, approachEase2)),
      roll: 0.16,
    },
    {
      s: sFooterArrive,
      pos: new THREE.Vector3(footerWorldX, footerWorldY_60, footerZ),
      scale: footerScale,
      pitch: 0,
      yaw: FOOTER_ARRIVE_YAW,
      roll: 0,
    },
    {
      s: 1.0,
      pos: new THREE.Vector3(footerWorldX, footerWorldY_100, footerZ),
      scale: footerScale,
      pitch: 0,
      yaw: FOOTER_ARRIVE_YAW,
      roll: 0,
    },
  ];

  const globalCurve = new THREE.CatmullRomCurve3(
    keyframes.map((k) => k.pos),
    false,
    "centripetal",
  );

  return {
    globalCurve,
    keyframes,
    sHeroEnd,
    sPass1Start,
    sFaqEnter,
    sFooterArrive,
    footerWorldX,
    footerWorldY_60,
    footerWorldY_100,
    footerZ,
    targetSize,
    footerScale,
  };
}

export default function PeachScene() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const getHostDimensions = () => ({
      width: Math.max(host.clientWidth || window.innerWidth, 1),
      height: Math.max(host.clientHeight || window.innerHeight, 1),
    });

    const nav = window.navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    const isConstrainedDevice =
      Boolean(nav.connection?.saveData) ||
      (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2) ||
      (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2);

    const initialDims = getHostDimensions();
    const isInitiallyNarrow = initialDims.width <= 760;
    let reduceMotion = isReducedMotionPreferred();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isConstrainedDevice,
        powerPreference: isConstrainedDevice || isInitiallyNarrow ? "default" : "high-performance",
      });
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.warn("Campus 3D scene unavailable; CSS ocean layer remains active.", error);
      return;
    }

    const gl = renderer.getContext();
    let isSoftwareRenderer = false;
    try {
      const debugInfo = gl?.getExtension("WEBGL_debug_renderer_info");
      const rawRenderer = debugInfo && gl ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? "") : "";
      isSoftwareRenderer = /swiftshader|llvmpipe|software|angle.*basic|mesa offscreen/i.test(rawRenderer);
    } catch {
      // Blocked in hardened privacy browsers (e.g. Brave strict, Firefox RFP) — treat as normal hardware.
    }
    const qualityTier = isSoftwareRenderer || isConstrainedDevice ? "lightweight" : isInitiallyNarrow ? "balanced" : "high";
    const supportsMirrorReflection = qualityTier !== "lightweight";
    const supportsHalfFloatRT = Boolean(
      gl &&
        (renderer.capabilities.isWebGL2
          ? gl.getExtension("EXT_color_buffer_half_float") || gl.getExtension("EXT_color_buffer_float")
          : gl.getExtension("OES_texture_half_float") && gl.getExtension("OES_texture_half_float_linear")),
    );

    const getCappedPixelRatio = () => {
      const dpr = window.devicePixelRatio || 1;
      if (qualityTier === "lightweight") return Math.min(dpr, 1.25);
      if (qualityTier === "balanced") return Math.min(dpr, 1.5);
      return Math.min(dpr, 2);
    };
    const initialPr = getCappedPixelRatio();
    renderer.setPixelRatio(initialPr);
    renderer.setSize(initialDims.width, initialDims.height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setClearColor(0x000000, 0);
    renderer.localClippingEnabled = true;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, initialDims.width / initialDims.height, 0.1, 100);
    camera.position.set(0, 0.15, 8.76);
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x685075, 2.15);
    scene.add(hemiLight);
    const key = new THREE.DirectionalLight(0xfff7eb, 3.2);
    key.position.set(-3, 5, 6);
    scene.add(key);
    const fill = new THREE.PointLight(0xff9aa5, 14, 25);
    fill.position.set(3, 0.5, 4);
    scene.add(fill);
    scene.environmentIntensity = 1.15;

    const reflectionScene = new THREE.Scene();
    const reflHemiLight = new THREE.HemisphereLight(0xffffff, 0x685075, 2.15);
    const reflKey = new THREE.DirectionalLight(0xfff7eb, 3.2);
    const reflFill = new THREE.PointLight(0xff9aa5, 14, 25);
    reflKey.position.set(-3, 5, 6);
    reflFill.position.set(3, 0.5, 4);
    reflectionScene.add(reflHemiLight, reflKey, reflFill);
    reflectionScene.environmentIntensity = 1.15;

    const reflectionScale = qualityTier === "high" ? 0.5 : 0.35;
    const halfWidth = Math.max(1, Math.floor(initialDims.width * initialPr * reflectionScale));
    const halfHeight = Math.max(1, Math.floor(initialDims.height * initialPr * reflectionScale));
    const reflectionRT = new THREE.WebGLRenderTarget(halfWidth, halfHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      type: supportsHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
    });
    const reflectionBlitGeo = new THREE.PlaneGeometry(2, 2);
    const reflectionBlitMat = new THREE.ShaderMaterial({
      uniforms: { tReflection: { value: reflectionRT.texture } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tReflection;
        varying vec2 vUv;
        void main() {
          vec4 texel = texture2D(tReflection, vUv);
          if (texel.a <= 0.001) discard;
          gl_FragColor = vec4(texel.rgb / texel.a, texel.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb *= gl_FragColor.a;
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const reflectionBlitScene = new THREE.Scene();
    const reflectionBlitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    reflectionBlitScene.add(new THREE.Mesh(reflectionBlitGeo, reflectionBlitMat));

    const pmrem = new THREE.PMREMGenerator(renderer);
    let environmentTarget: THREE.WebGLRenderTarget | undefined;
    let disposed = false;
    let contextLost = false;
    let isInViewport = true;
    let needsRender = true;
    let hasActiveFishClip = false;
    let reflectionCurrentlyActive = supportsMirrorReflection;

    let mixer: THREE.AnimationMixer | undefined;
    const footerJellyMixers: THREE.AnimationMixer[] = [];
    let reflectionMixer: THREE.AnimationMixer | undefined;

  const footerJellyGroup = new THREE.Group();
    footerJellyGroup.visible = false;
    scene.add(footerJellyGroup);

    const isMobileFooter = initialDims.width <= 760;
    const footerRimLight = new THREE.DirectionalLight(0xeb9cff, 0);
    footerRimLight.position.set(1.5, 1.8, -4.5);
    scene.add(footerRimLight);
    void isMobileFooter;

    let heroFishRig: THREE.Group | undefined;
    let heroReflectionRig: THREE.Group | undefined;
    let heroReflectionGroup: THREE.Group | undefined;
    const heroReflectedMaterials: ReflectedMaterialEntry[] = [];
    const heroTailBones: Array<{ bone: THREE.Object3D; restQuat: THREE.Quaternion; phaseOffset: number; weight: number }> = [];
    const bubbles: THREE.Mesh[] = [];
    const footerJellyEntries: FooterJellyEntry[] = [];
    let heroNormalizedSize = new THREE.Vector3(0.56, 0.61, 1);
    let footerMetrics: FooterLayoutMetrics = {
      heroEndDoc: Math.max(initialDims.height, 790),
      faqEnterScrollY: Math.max(initialDims.height * 3.2, 2200),
      footer60InViewScrollY: Math.max(initialDims.height * 4.4, 3400),
      footerTopDoc: Math.max(initialDims.height * 4.5, 3600),
      footerHeight: THREE.MathUtils.clamp(initialDims.height, 780, 940),
      ctaTopRelFooter: 410,
      docMaxScroll: Math.max(initialDims.height * 4.8, 3800),
    };
    let heroDiveLayout = computeHeroDiveLayout(
      camera,
      initialDims.width,
      initialDims.height,
      heroNormalizedSize,
      footerMetrics,
    );
    let heroWaterlineY = -0.615;
    // Clip any mirrored reflection pixels above the water surface so submerged parts never appear in the sky.
    const reflectionClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), heroWaterlineY);

    // Cached layout metrics updated only on mount/resize (never inside rAF or scroll)
    const heroScrollContainer =
      document.querySelector<HTMLElement>("[data-hero-scroll]") ??
      host.closest("section") ??
      host.parentElement;
    let cachedHeroElRectHeight = Math.max(initialDims.height, 1);
    let cachedFooterEl: Element | null = null;
    let cachedFaqEl: Element | null = null;

    const scratchPosition = new THREE.Vector3();
    const scratchEuler = new THREE.Euler(0, 0, 0, "YXZ");
    const scratchBoneEuler = new THREE.Euler(0, 0, 0, "XYZ");
    const scratchBoneQuat = new THREE.Quaternion();

    const updateCachedHeroMetrics = () => {
      if (!heroScrollContainer) return;
      const rect = heroScrollContainer.getBoundingClientRect();
      const cachedHeroTopDoc = rect.top + window.scrollY;
      cachedHeroElRectHeight = Math.max(rect.height, 1);
      const viewportH = Math.max(window.innerHeight, 1);
      const docMaxScroll = Math.max(document.documentElement.scrollHeight - viewportH, 1);
      const heroDiveDistance = getHeroDiveDistance(cachedHeroElRectHeight, viewportH);
      const heroEndDoc = cachedHeroTopDoc + heroDiveDistance;

      const footerEl = cachedFooterEl ?? document.querySelector("footer");
      cachedFooterEl = footerEl;
      if (!cachedFaqEl) {
        const mainSections = Array.from(document.querySelectorAll("main section"));
        cachedFaqEl = mainSections.find((el) => Boolean(el.querySelector("details"))) ?? mainSections.at(-1) ?? null;
      }

      const faqTopDoc = cachedFaqEl
        ? cachedFaqEl.getBoundingClientRect().top + window.scrollY
        : docMaxScroll * 0.66;
      const faqEnterScrollY = THREE.MathUtils.clamp(
        faqTopDoc - viewportH,
        heroEndDoc + 120,
        Math.max(docMaxScroll - 220, heroEndDoc + 120),
      );

      if (footerEl) {
        const fRect = footerEl.getBoundingClientRect();
        const fTopDoc = fRect.top + window.scrollY;
        const fHeight = Math.max(fRect.height, 680);
        const ctaTextEl =
          footerEl.querySelector('[class*="ctaCopy"]') ?? footerEl.querySelector('[class*="cta"]');
        const ctaTopRelFooter = ctaTextEl
          ? ctaTextEl.getBoundingClientRect().top - fRect.top
          : fHeight * 0.44;
        const footer60InViewScrollY = THREE.MathUtils.clamp(
          fTopDoc + fHeight * 0.6 - viewportH,
          faqEnterScrollY + 180,
          docMaxScroll,
        );
        footerMetrics = {
          heroEndDoc,
          faqEnterScrollY,
          footer60InViewScrollY,
          footerTopDoc: fTopDoc,
          footerHeight: fHeight,
          ctaTopRelFooter,
          docMaxScroll,
        };
      } else {
        const fallbackHeight = THREE.MathUtils.clamp(viewportH, 780, 940);
        const fallbackTop = docMaxScroll + viewportH * 0.3;
        footerMetrics = {
          heroEndDoc,
          faqEnterScrollY,
          footer60InViewScrollY: Math.max(faqEnterScrollY + 200, docMaxScroll * 0.92),
          footerTopDoc: fallbackTop,
          footerHeight: fallbackHeight,
          ctaTopRelFooter: fallbackHeight * 0.44,
          docMaxScroll,
        };
      }
    };

    const updateHeroLayoutAndWaterline = () => {
      const { width, height } = getHostDimensions();
      const isNarrow = width <= 760;
      heroDiveLayout = computeHeroDiveLayout(
        camera,
        width,
        height,
        heroNormalizedSize,
        footerMetrics,
      );

      const waterlineFraction = isNarrow ? 0.615 : 0.69;
      const halfViewHeight = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      heroWaterlineY = camera.position.y + (0.5 - waterlineFraction) * halfViewHeight * 2;
      reflectionClipPlane.constant = heroWaterlineY;
      if (heroReflectionGroup) {
        heroReflectionGroup.position.y = heroWaterlineY * (1 - heroReflectionGroup.scale.y);
        heroReflectionGroup.position.y += isNarrow ? 0 : 0.02;
      }
    };

    const applyHeroDivePose = (smoothedScrollY: number, elapsedSec = 0) => {
      if (!heroFishRig) return;
      const docMax = Math.max(footerMetrics.docMaxScroll, 1);
      const scrollProgress = THREE.MathUtils.clamp(smoothedScrollY / docMax, 0, 1);
      const { keyframes, globalCurve, sHeroEnd, sPass1Start, sFaqEnter, sFooterArrive } = heroDiveLayout;
      let s = scrollProgress;
      if (reduceMotion && scrollProgress < sFooterArrive) {
        s = scrollProgress < sHeroEnd ? 0 : sPass1Start;
      }
      const n = keyframes.length;

      let idx = 0;
      while (idx < n - 2 && s > keyframes[idx + 1].s) {
        idx += 1;
      }
      const k0 = keyframes[idx];
      const k1 = keyframes[idx + 1];
      const segU = THREE.MathUtils.clamp((s - k0.s) / Math.max(k1.s - k0.s, 1e-5), 0, 1);
      const smoothSeg = segU * segU * (3 - 2 * segU);

      // Single continuous parametric curve lookup over total scroll [0..1] (zero discontinuity between FAQ and footer)
      const curveU = (idx + segU) / Math.max(n - 1, 1);
      globalCurve.getPoint(THREE.MathUtils.clamp(curveU, 0, 1), scratchPosition);

      const currentScale = THREE.MathUtils.lerp(k0.scale, k1.scale, smoothSeg);
      const pitch = THREE.MathUtils.lerp(k0.pitch, k1.pitch, smoothSeg);
      const yaw = THREE.MathUtils.lerp(k0.yaw, k1.yaw, smoothSeg);
      const roll = THREE.MathUtils.lerp(k0.roll, k1.roll, smoothSeg);

      // Continuous buoyant ocean swim float everywhere along scroll, keeping fish vividly hovering in hero & footer
      const heroIdleWeight = reduceMotion ? 0 : 1 - THREE.MathUtils.smoothstep(s, 0, sHeroEnd * 0.45);
      const footerIdleWeight = reduceMotion ? 0 : THREE.MathUtils.smoothstep(s, sFooterArrive - 0.14, sFooterArrive);
      const bobAmplitude = reduceMotion ? 0 : 0.024 + heroIdleWeight * 0.008 + footerIdleWeight * 0.02;
      const bobY = reduceMotion ? 0 : Math.sin(elapsedSec * ((Math.PI * 2) / 3.2)) * bobAmplitude;
      const idleYaw = reduceMotion ? 0 : Math.sin(elapsedSec * ((Math.PI * 2) / 4.0)) * (0.03 + 0.032 * footerIdleWeight);
      const idleRoll = reduceMotion ? 0 : Math.cos(elapsedSec * ((Math.PI * 2) / 3.7)) * (0.016 + 0.012 * footerIdleWeight);

      heroFishRig.scale.setScalar(currentScale);
      heroFishRig.position.set(scratchPosition.x, scratchPosition.y + bobY, scratchPosition.z);
      scratchEuler.set(pitch, yaw + idleYaw, roll + idleRoll, "YXZ");
      heroFishRig.quaternion.setFromEuler(scratchEuler);

      // Blend ambient & footer rim lighting seamlessly from hero sunset into deep marine water
      const oceanLightMix =
        THREE.MathUtils.smoothstep(s, sHeroEnd * 0.55, sHeroEnd * 1.45) * 0.72 +
        THREE.MathUtils.smoothstep(s, sFaqEnter, sFooterArrive) * 0.28;
      fill.color.copy(HERO_FILL_COLOR).lerp(OCEAN_FILL_COLOR, oceanLightMix);
      hemiLight.groundColor.copy(HERO_GROUND_COLOR).lerp(OCEAN_GROUND_COLOR, oceanLightMix);
      footerRimLight.intensity = THREE.MathUtils.smoothstep(s, sFaqEnter, sFooterArrive) * 2.25;

      // Sync footer jellyfish group vertically with footer section scroll position (one shared WebGL canvas)
      const { height } = getHostDimensions();
      const footerTopVp = footerMetrics.footerTopDoc - smoothedScrollY;
      footerJellyGroup.visible = footerJellyEntries.length > 0 && footerTopVp < height + 260;
      if (footerJellyGroup.visible) {
        const halfViewH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const pxPerUnit = height / Math.max(halfViewH * 2, 1e-4);
        const footerCenterVp = footerTopVp + footerMetrics.footerHeight * 0.5;
        footerJellyGroup.position.set(0, (height * 0.5 - footerCenterVp) / pxPerUnit, 0);
      }

      // Water reflection: update ONLY while hero is mostly in view; skip completely elsewhere
      const heroMostlyInView = s < sHeroEnd * 0.85;
      let surfaceFade = 0;
      if (heroMostlyInView) {
        const heroExitFade = 1 - THREE.MathUtils.smoothstep(s, sHeroEnd * 0.55, sHeroEnd * 0.85);
        surfaceFade =
          THREE.MathUtils.smoothstep(
            heroFishRig.position.y,
            heroWaterlineY - 1.15,
            heroWaterlineY - 0.05,
          ) * heroExitFade;
      }
      reflectionCurrentlyActive = supportsMirrorReflection && heroMostlyInView && surfaceFade > 0.004;

      if (heroReflectionRig && heroReflectionGroup) {
        heroReflectionGroup.visible = reflectionCurrentlyActive;
        if (reflectionCurrentlyActive) {
          heroReflectionRig.position.copy(heroFishRig.position);
          heroReflectionRig.quaternion.copy(heroFishRig.quaternion);
          heroReflectionRig.scale.copy(heroFishRig.scale);
          reflFill?.color.copy(fill.color);
          reflHemiLight?.groundColor.copy(hemiLight.groundColor);
          for (const entry of heroReflectedMaterials) {
            entry.material.opacity = entry.baseOpacity * surfaceFade;
          }
        }
      }

      // Keep canvas visible across the entire page so the shared fish swims continuously
      renderer.domElement.style.opacity = contextLost ? "0" : "1";

      // Fade hero bubbles cleanly as fish dives into dark middle sections
      const bubbleFade = 1 - THREE.MathUtils.smoothstep(s, sHeroEnd * 0.45, sHeroEnd * 0.85);
      for (const bubble of bubbles) {
        bubble.visible = bubbleFade > 0.01;
        if (bubble.material instanceof THREE.Material) {
          bubble.material.opacity = 0.34 * bubbleFade;
        }
      }
    };

    const applyFooterJellyfishAnimation = (elapsed: number, isStatic: boolean) => {
      for (const entry of footerJellyEntries) {
        if (isStatic) {
          entry.mesh.position.copy(entry.basePos);
          entry.mesh.rotation.copy(entry.baseRot);
          entry.mesh.scale.setScalar(entry.baseScale);
          continue;
        }
        const cycle = (elapsed / entry.pulsePeriod) * Math.PI * 2 + entry.phase;
        const pulse = Math.sin(cycle) + 0.22 * Math.sin(cycle * 2 - 0.6);
        const scaleXZ = entry.baseScale * (1 + 0.056 * pulse);
        const scaleY = entry.baseScale * (1 - 0.042 * pulse);
        entry.mesh.scale.set(scaleXZ, scaleY, scaleXZ);

        const bobY = Math.sin(elapsed * 0.88 + entry.phase) * 0.075 - Math.cos(cycle) * 0.025;
        const driftX = Math.sin(elapsed * 0.42 + entry.phase * 1.3) * 0.058;
        entry.mesh.position.set(entry.basePos.x + driftX, entry.basePos.y + bobY, entry.basePos.z);

        entry.mesh.rotation.set(
          entry.baseRot.x + Math.cos(elapsed * 0.44 + entry.phase) * 0.04,
          entry.baseRot.y + Math.sin(elapsed * 0.34 + entry.phase * 0.8) * 0.09,
          entry.baseRot.z + Math.sin(elapsed * 0.56 + entry.phase) * 0.068,
        );

        for (const item of entry.tentacleBones) {
          const sway = Math.sin(elapsed * 1.45 + entry.phase + item.phaseOffset) * 0.048 * item.weight;
          const swirl = Math.cos(elapsed * 1.05 + item.phaseOffset * 1.4) * 0.03 * item.weight;
          scratchBoneEuler.set(sway, 0, swirl);
          scratchBoneQuat.setFromEuler(scratchBoneEuler);
          item.bone.quaternion.multiply(scratchBoneQuat);
        }
      }
    };

    const renderSceneOutput = () => {
      if (disposed || contextLost || document.visibilityState === "hidden") return;
      if (reflectionCurrentlyActive) {
        renderer.setRenderTarget(reflectionRT);
        renderer.render(reflectionScene, camera);
        renderer.setRenderTarget(null);
        renderer.render(reflectionBlitScene, reflectionBlitCam);
        const prevAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(scene, camera);
        renderer.autoClear = prevAutoClear;
        return;
      }
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    };

    const renderStaticFrame = () => {
      if (disposed || contextLost || document.visibilityState === "hidden") return;
      scene.rotation.y = 0;
      reflectionScene.rotation.y = 0;
      if (mixer && mixer.time !== 0) mixer.setTime(0);
      if (reflectionMixer && reflectionMixer.time !== 0) reflectionMixer.setTime(0);
      applyHeroDivePose(window.scrollY);
      footerJellyMixers.forEach((jellyMixer) => {
        if (jellyMixer.time !== 0) jellyMixer.setTime(0);
      });
      applyFooterJellyfishAnimation(0, true);
      renderSceneOutput();
    };

    void new HDRLoader()
      .loadAsync("/sites/peachweb/environment.hdr")
      .then((environment) => {
        if (disposed) {
          environment.dispose();
          return;
        }
        environmentTarget = pmrem.fromEquirectangular(environment);
        scene.environment = environmentTarget.texture;
        reflectionScene.environment = environmentTarget.texture;
        environment.dispose();
        pmrem.dispose();
        needsRender = true;
        if (reduceMotion) renderStaticFrame();
        else wakeSceneLoop(true);
      })
      .catch(() => pmrem.dispose());

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const collectJellyTentacleBones = (root: THREE.Object3D) => {
      const bones: FooterJellyEntry["tentacleBones"] = [];
      let index = 0;
      root.traverse((obj) => {
        const name = obj.name;
        if (!name.startsWith("Cen.") && !name.startsWith("Top.D")) return;
        const depthMatch = /\.(\d+)_/.exec(name);
        const chainStep = depthMatch ? Number.parseInt(depthMatch[1], 10) : 1;
        const weight = THREE.MathUtils.clamp(chainStep / 12, 0.2, 1.15);
        bones.push({
          bone: obj,
          phaseOffset: (index % 17) * 0.37,
          weight,
        });
        index += 1;
      });
      return bones;
    };

    const layoutFooterSceneObjects = (width: number, height: number) => {
      const aspect = Math.max(width / Math.max(height, 1), 0.32);
      const isNarrow = width <= 760;
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(40 / 2));

      if (footerJellyEntries.length >= 2) {
        // Two jellyfish matching 03-current-look/screenshot-footer.png:
        // [0] larger jellyfish beside/over the footer headline question mark
        // [1] smaller jellyfish floating behind the fish's upper back
        const specs = isNarrow
          ? [
              { normX: 0.68, normY: 0.23, z: -0.18, desireHeight: 1.15, rotZ: -0.15, visible: true },
              { normX: 0.28, normY: 0.47, z: -0.58, desireHeight: 0.74, rotZ: 0.22, visible: true },
            ]
          : [
              { normX: 0.365, normY: 0.37, z: -0.18, desireHeight: 2.34, rotZ: -0.14, visible: true },
              { normX: 0.615, normY: 0.495, z: -0.62, desireHeight: 1.48, rotZ: 0.21, visible: true },
            ];

        footerJellyEntries.forEach((entry, idx) => {
          const spec = specs[idx];
          if (!spec) {
            entry.mesh.visible = false;
            return;
          }
          entry.mesh.visible = spec.visible;
          const halfHAtZ = (camera.position.z - spec.z) * tanHalfFov;
          const halfWAtZ = halfHAtZ * aspect;
          entry.baseZ = spec.z;
          entry.baseScale = spec.desireHeight;
          entry.basePos.set(
            (spec.normX - 0.5) * 2 * halfWAtZ,
            (0.5 - spec.normY) * 2 * halfHAtZ,
            spec.z,
          );
          entry.baseRot.set(0.08, 0.12, spec.rotZ);
          entry.mesh.position.copy(entry.basePos);
          entry.mesh.rotation.copy(entry.baseRot);
          entry.mesh.scale.setScalar(entry.baseScale);
        });
      }
    };

    const loadFooterJellyfish = () => {
      loader.load(
        "/sites/peachweb/jellyfish.glb",
        (jellyfishGltf) => {
          if (disposed) {
            disposeObjectResources(jellyfishGltf.scene);
            return;
          }
          const rawJelly = jellyfishGltf.scene;
          rawJelly.updateMatrixWorld(true);
          const rawBox = new THREE.Box3().setFromObject(rawJelly);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const rawCenter = rawBox.getCenter(new THREE.Vector3());
          const unitScale = 1 / Math.max(rawSize.x, rawSize.y, rawSize.z, 1);

          recolorJellyfishModel(rawJelly);

          const makeJellyInstance = (phase: number, pulsePeriod: number, timeScale: number) => {
            const inner = footerJellyEntries.length === 0 ? rawJelly : cloneSkeleton(rawJelly);
            recolorJellyfishModel(inner);
            inner.scale.setScalar(unitScale);
            inner.position.copy(rawCenter.clone().negate().multiplyScalar(unitScale));

            const pivot = new THREE.Group();
            pivot.add(inner);
            footerJellyGroup.add(pivot);

            footerJellyEntries.push({
              mesh: pivot,
              normX: 0.5,
              normY: 0.5,
              baseZ: -0.1,
              rotX: 0.08,
              rotY: 0.12,
              rotZ: 0,
              baseScale: 1,
              basePos: pivot.position.clone(),
              baseRot: pivot.rotation.clone(),
              phase,
              pulsePeriod,
              tentacleBones: collectJellyTentacleBones(inner),
            });

            if (jellyfishGltf.animations.length) {
              const jellyMixer = new THREE.AnimationMixer(inner);
              const action = jellyMixer.clipAction(jellyfishGltf.animations[0]);
              action.timeScale = timeScale;
              action.play();
              footerJellyMixers.push(jellyMixer);
            }
          };

          makeJellyInstance(0, 3.6, 1.0);
          makeJellyInstance(1.85, 3.3, 0.88);

          const dims = getHostDimensions();
          layoutFooterSceneObjects(dims.width, dims.height);
          renderer.compile(scene, camera);
          needsRender = true;
          if (reduceMotion) renderStaticFrame();
          else wakeSceneLoop(true);
        },
        undefined,
        () => {
          // Keep the fish and underwater lighting if the jellyfish load fails.
        },
      );
    };

    loader.load(
      "/sites/peachweb/fish.glb",
      (gltf) => {
          if (disposed) {
            disposeObjectResources(gltf.scene);
            return;
          }
          const model = gltf.scene;

          // Normalize hero fish to 1 unit along its longest axis and center around its body pivot.
          model.rotation.set(0, 0, 0);
          model.scale.setScalar(1);
          const rawBox = new THREE.Box3().setFromObject(model);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const maxDimension = Math.max(rawSize.x, rawSize.y, rawSize.z) || 1;
          const unitScale = 1 / maxDimension;
          model.scale.setScalar(unitScale);
          model.scale.y *= isInitiallyNarrow ? 0.98 : 1.1;
          if (isInitiallyNarrow) model.scale.z *= 0.95;

          const scaledBox = new THREE.Box3().setFromObject(model);
          const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
          heroNormalizedSize = scaledBox.getSize(new THREE.Vector3());
          model.position.copy(scaledCenter.negate());

          model.traverse((object) => {
            if (object instanceof THREE.Mesh) {
              object.frustumCulled = false;
              const materials = Array.isArray(object.material) ? object.material : [object.material];
              materials.forEach((material) => {
                material.side = THREE.DoubleSide;
              });
            }
            if (/tail/i.test(object.name)) {
              heroTailBones.push({
                bone: object,
                restQuat: object.quaternion.clone(),
                phaseOffset: heroTailBones.length * 0.45,
                weight: Math.min(0.45 + heroTailBones.length * 0.08, 1.0),
              });
            }
          });

          // Apply shared palette recoloring once on the hero/edge/footer model before cloning the hero reflection.
          recolorFishModel(model);

          const rig = new THREE.Group();
          rig.add(model);
          scene.add(rig);
          heroFishRig = rig;

          hasActiveFishClip = gltf.animations.length > 0;
          if (hasActiveFishClip) {
            mixer = new THREE.AnimationMixer(model);
            mixer.clipAction(gltf.animations[0]).play();
          }

          const reflection = cloneSkeleton(model);
          reflection.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return;
            object.frustumCulled = false;
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            const reflectedMaterials = materials.map((material) => {
              const reflectedMaterial = material.clone();
              if (reflectedMaterial instanceof THREE.MeshStandardMaterial && reflectedMaterial.name !== "fish_Eyes") {
                applyFishPaletteShader(reflectedMaterial);
              }
              const baseOpacity = Math.min(reflectedMaterial.opacity, 0.58);
              reflectedMaterial.transparent = true;
              reflectedMaterial.opacity = baseOpacity;
              reflectedMaterial.depthWrite = false;
              reflectedMaterial.side = THREE.DoubleSide;
              reflectedMaterial.clippingPlanes = [reflectionClipPlane];
              heroReflectedMaterials.push({ material: reflectedMaterial, baseOpacity });
              return reflectedMaterial;
            });
            object.material = Array.isArray(object.material) ? reflectedMaterials : reflectedMaterials[0];
          });

          const reflectionRig = new THREE.Group();
          reflectionRig.add(reflection);
          const reflectionGroup = new THREE.Group();
          reflectionGroup.scale.y = -1;
          reflectionGroup.add(reflectionRig);
          if (reflectionScene) {
            reflectionScene.add(reflectionGroup);
          } else {
            scene.add(reflectionGroup);
          }
          heroReflectionRig = reflectionRig;
          heroReflectionGroup = reflectionGroup;

          if (hasActiveFishClip) {
            reflectionMixer = new THREE.AnimationMixer(reflection);
            reflectionMixer.clipAction(gltf.animations[0]).play();
          }

          updateCachedHeroMetrics();
          updateHeroLayoutAndWaterline();
          applyHeroDivePose(window.scrollY);
          loadFooterJellyfish();

          renderer.compile(reflectionScene, camera);
          renderer.compile(scene, camera);

          needsRender = true;
          if (reduceMotion) renderStaticFrame();
          else {
            renderSceneOutput();
            wakeSceneLoop(true);
          }
        },
        undefined,
        () => {
          // Keep ocean background intact if WebGL or model load fails.
        },
      );

    if (!isInitiallyNarrow) {
      const bubbleGeometry = new THREE.SphereGeometry(1, 16, 12);
      const bubbleLayout = [
        { x: -4.05, y: 0.65, z: 0.35, radius: 0.72, rise: 0.025 },
        { x: 2.55, y: -1.1, z: 0.15, radius: 0.48, rise: 0.04 },
        { x: -2.55, y: 0.18, z: -0.2, radius: 0.06, rise: 0.055 },
      ];
      for (const spec of bubbleLayout) {
        const material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.34,
          roughness: 0.08,
          metalness: 0.12,
        });
        const bubble = new THREE.Mesh(bubbleGeometry, material);
        bubble.scale.setScalar(spec.radius);
        bubble.position.set(spec.x, spec.y, spec.z);
        bubble.userData.rise = spec.rise;
        bubble.userData.phase = spec.x * 2;
        scene.add(bubble);
        bubbles.push(bubble);
      }
    }

    const isMainSceneActive = (): boolean => {
      if (disposed || contextLost || reduceMotion || !isInViewport) return false;
      if (needsRender) return true;
      if (!heroFishRig) return bubbles.length > 0;
      return true;
    };

    const unsubscribeLoop = subscribeSceneLoop({
      isActive: isMainSceneActive,
      onFrame: (frame) => {
        if (disposed || document.visibilityState === "hidden") return;

        if (frame.reduceMotion) {
          reduceMotion = true;
          if (frame.forceRender || needsRender) {
            needsRender = false;
            renderStaticFrame();
          }
          return;
        }
        reduceMotion = false;

        if (!isInViewport) return;
        if (!heroFishRig && bubbles.length === 0) {
          if (needsRender) {
            needsRender = false;
            renderSceneOutput();
          }
          return;
        }

        const sNow = THREE.MathUtils.clamp(
          frame.smoothedScrollY / Math.max(footerMetrics.docMaxScroll, 1),
          0,
          1,
        );
        const inHeroRegion = sNow < heroDiveLayout.sHeroEnd * 0.85;

        mixer?.update(frame.dt);
        if (!hasActiveFishClip && heroTailBones.length > 0) {
          for (const item of heroTailBones) {
            scratchBoneEuler.set(
              0,
              Math.sin(frame.elapsedSec * 4.2 - item.phaseOffset) * 0.09 * item.weight,
              0,
            );
            scratchBoneQuat.setFromEuler(scratchBoneEuler);
            item.bone.quaternion.copy(item.restQuat).multiply(scratchBoneQuat);
          }
        }
        applyHeroDivePose(frame.smoothedScrollY, frame.elapsedSec);
        if (reflectionCurrentlyActive && mixer) {
          reflectionMixer?.setTime(mixer.time);
        }
        if (footerJellyGroup.visible) {
          for (const jellyMixer of footerJellyMixers) {
            jellyMixer.update(frame.dt);
          }
          applyFooterJellyfishAnimation(frame.elapsedSec, false);
        }
        needsRender = false;

        const swayAmp = THREE.MathUtils.lerp(
          0.032,
          0.022,
          THREE.MathUtils.smoothstep(sNow, heroDiveLayout.sFaqEnter, heroDiveLayout.sFooterArrive),
        );
        scene.rotation.y = Math.sin(frame.elapsedSec * 0.14) * swayAmp;
        if (reflectionCurrentlyActive) reflectionScene.rotation.y = scene.rotation.y;

        if (inHeroRegion) {
          for (const bubble of bubbles) {
            if (!bubble.visible) continue;
            bubble.position.y += bubble.userData.rise * frame.dt;
            bubble.position.x += Math.sin(frame.elapsedSec + bubble.userData.phase) * 0.12 * frame.dt;
            if (bubble.position.y > 2.6) bubble.position.y = -2.6;
          }
        }

        renderSceneOutput();
      },
      onReduceMotionChange: (nextReduceMotion) => {
        reduceMotion = nextReduceMotion;
        needsRender = true;
        updateCachedHeroMetrics();
        if (reduceMotion) renderStaticFrame();
        else wakeSceneLoop(true);
      },
      onVisibilityChange: (visible) => {
        if (!visible) return;
        needsRender = true;
        updateCachedHeroMetrics();
        if (reduceMotion) renderStaticFrame();
        else wakeSceneLoop(true);
      },
    });

    let lastHostW = initialDims.width;
    let lastHostH = initialDims.height;
    let lastPr = initialPr;

    const onContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      renderer.domElement.style.opacity = "0";
    };

    const onContextRestored = () => {
      contextLost = false;
      needsRender = true;
      renderer.domElement.style.opacity = "1";
      updateCachedHeroMetrics();
      if (reduceMotion) renderStaticFrame();
      else wakeSceneLoop(true);
    };

    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    const handleResizeOrLayout = () => {
      const { width, height } = getHostDimensions();
      const pr = getCappedPixelRatio();
      if (width !== lastHostW || height !== lastHostH || pr !== lastPr) {
        lastHostW = width;
        lastHostH = height;
        lastPr = pr;
        renderer.setPixelRatio(pr);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        reflectionRT.setSize(
          Math.max(1, Math.floor(width * pr * reflectionScale)),
          Math.max(1, Math.floor(height * pr * reflectionScale)),
        );
      }
      updateCachedHeroMetrics();
      updateHeroLayoutAndWaterline();
      layoutFooterSceneObjects(width, height);
      needsRender = true;
      if (reduceMotion) renderStaticFrame();
      else if (isInViewport && document.visibilityState !== "hidden") wakeSceneLoop(true);
    };

    const resizeObserver = new ResizeObserver(handleResizeOrLayout);
    resizeObserver.observe(host);
    if (heroScrollContainer && heroScrollContainer !== host) {
      resizeObserver.observe(heroScrollContainer);
    }
    resizeObserver.observe(document.documentElement);
    resizeObserver.observe(document.body);
    const mainEl = document.querySelector("main");
    if (mainEl) resizeObserver.observe(mainEl);
    const footerEl = document.querySelector("footer");
    if (footerEl) resizeObserver.observe(footerEl);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isInViewport = entry.isIntersecting;
        if (isInViewport) {
          needsRender = true;
          updateCachedHeroMetrics();
          if (reduceMotion) renderStaticFrame();
          else wakeSceneLoop(true);
        }
      },
      { threshold: 0 },
    );
    intersectionObserver.observe(host);

    updateCachedHeroMetrics();

    if (reduceMotion) renderStaticFrame();
    else wakeSceneLoop(true);

    return () => {
      disposed = true;
      unsubscribeLoop();
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      mixer?.stopAllAction();
      footerJellyMixers.forEach((jellyMixer) => jellyMixer.stopAllAction());
      reflectionMixer?.stopAllAction();
      environmentTarget?.dispose();
      pmrem.dispose();
      reflectionRT.dispose();
      reflectionBlitGeo.dispose();
      reflectionBlitMat.dispose();
      disposeObjectResources(reflectionScene);
      disposeObjectResources(reflectionBlitScene);
      disposeObjectResources(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="peach-webgl" aria-hidden="true" />;
}
