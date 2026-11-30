"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { getHeroDiveDistance, isReducedMotionPreferred, subscribeSceneLoop, wakeSceneLoop } from "@/lib/campus/scene-loop";
import {
  buildFishChoreographyPlan,
  computeFooterIdleMotion,
  sampleFishChoreography,
  type ChoreographyMetrics,
  type FishChoreographyPlan,
} from "@/lib/campus/fish-choreography";

interface ReflectedMaterialEntry {
  material: THREE.Material;
  baseOpacity: number;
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

const FISH_BACK_AZURE = new THREE.Color("#3ab3f8");
const FISH_HIGHLIGHT_AZURE = new THREE.Color("#bee6fc");
const FISH_FLANK_VIOLET = new THREE.Color("#8a6fd7");
const FISH_BELLY_MAGENTA = new THREE.Color("#bc5ae6");

const HERO_FILL_COLOR = new THREE.Color(0xff9aa5);
const OCEAN_FILL_COLOR = new THREE.Color(0x64d1ec);
const FOOTER_GOLD_FILL_COLOR = new THREE.Color(0xf5c04a);
const HERO_KEY_COLOR = new THREE.Color(0xfff7eb);
const FOOTER_GOLD_KEY_COLOR = new THREE.Color(0xffe7a8);
const HERO_GROUND_COLOR = new THREE.Color(0x685075);
const OCEAN_GROUND_COLOR = new THREE.Color(0x16396b);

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
  remapped.generateMipmaps = true;
  remapped.minFilter = THREE.LinearMipmapLinearFilter;
  remapped.magFilter = THREE.LinearFilter;
  remapped.anisotropy = 8;
  remapped.needsUpdate = true;
  return remapped;
}

function configureTextureFiltering(texture: THREE.Texture | null | undefined, maxAnisotropy: number, isColor: boolean): void {
  if (!texture) return;
  if (isColor) {
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
}

const SHARED_SWIM_UNIFORM = { value: 0 };

function applyFishPaletteShader(material: THREE.MeshStandardMaterial) {
  material.customProgramCacheKey = () => "peach-fish-recolor-v3-tail";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFishBackAzure = { value: FISH_BACK_AZURE };
    shader.uniforms.uFishHighlightAzure = { value: FISH_HIGHLIGHT_AZURE };
    shader.uniforms.uFishFlankViolet = { value: FISH_FLANK_VIOLET };
    shader.uniforms.uFishBellyMagenta = { value: FISH_BELLY_MAGENTA };
    shader.uniforms.uSwimPhase = SHARED_SWIM_UNIFORM;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vFishHeightT;\nuniform float uSwimPhase;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vFishHeightT = clamp((position.y + 0.42) / 0.84, 0.0, 1.0);
{
  float tailMask = smoothstep(0.06, 0.56, position.z);
  transformed.x += sin(uSwimPhase - position.z * 5.2) * (0.048 * tailMask);
}`,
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
  const hasCutoutAlpha = source.alphaTest > 0 || Boolean(source.alphaMap);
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
    alphaTest: 0,
    alphaToCoverage: hasCutoutAlpha || source.transparent,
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

function recolorFishModel(root: THREE.Object3D, maxAnisotropy: number): THREE.CanvasTexture[] {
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
            generated.anisotropy = maxAnisotropy;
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

      configureTextureFiltering(material.map, maxAnisotropy, true);
      configureTextureFiltering(material.emissiveMap, maxAnisotropy, true);
      configureTextureFiltering(material.normalMap, maxAnisotropy, false);
      configureTextureFiltering(material.roughnessMap, maxAnisotropy, false);
      configureTextureFiltering(material.metalnessMap, maxAnisotropy, false);
      configureTextureFiltering(material.aoMap, maxAnisotropy, false);
      configureTextureFiltering(material.alphaMap, maxAnisotropy, false);

      const physical = material instanceof THREE.MeshPhysicalMaterial ? material : upgradeToPhysicalFishMaterial(material);
      if (physical === material && material.name !== "fish_Eyes") {
        physical.alphaTest = 0;
        if (material.alphaMap || material.transparent) {
          physical.alphaToCoverage = true;
        }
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

function applyJellyGlowShader(material: THREE.MeshStandardMaterial, isHeart: boolean) {
  material.customProgramCacheKey = () => (isHeart ? "peach-jelly-glow-heart-v8" : "peach-jelly-glow-skin-v8");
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
float jOrigLum = clamp(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
{
  float marginTint = 1.0 - smoothstep(-0.35, 0.48, vJellyLocalY);
  vec3 jDeepBlue = vec3(0.05, 0.24, 0.72);
  vec3 jIceBlue = vec3(0.28, 0.68, 1.0);
  vec3 jBody = mix(jDeepBlue, jIceBlue, smoothstep(0.08, 0.78, jOrigLum));
  jBody = mix(jBody, vec3(0.58, 0.22, 0.92), marginTint * 0.45);
  diffuseColor.rgb = jBody * 0.04;
  ${
    isHeart
      ? "diffuseColor.a = clamp(0.12 + 0.18 * jOrigLum, 0.10, 0.30);"
      : "diffuseColor.a = clamp(diffuseColor.a * (0.16 + 0.44 * smoothstep(0.05, 0.88, jOrigLum)), 0.13, 0.66);"
  }
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{
  vec3 jViewDir = normalize(vViewPosition);
  float jNdotV = clamp(abs(dot(normalize(normal), jViewDir)), 0.0, 1.0);
  float jRim = pow(1.0 - jNdotV, 1.85);
  float marginTint = 1.0 - smoothstep(-0.35, 0.48, vJellyLocalY);
  vec3 jBlueWhiteCore = mix(vec3(0.16, 0.56, 1.0), vec3(0.84, 0.96, 1.0), pow(jOrigLum, 0.8));
  vec3 jVioletRim = vec3(0.52, 0.18, 1.0);
  vec3 jPinkRim = vec3(1.0, 0.24, 0.80);
  vec3 jEdgeGlow = mix(jVioletRim, jPinkRim, smoothstep(0.20, 0.85, jRim * 0.75 + marginTint * 0.45));
  float rimMix = smoothstep(0.14, 0.84, jRim * 0.85 + marginTint * 0.32);
  vec3 jFinalGlow = mix(jBlueWhiteCore * (0.24 + 0.74 * jOrigLum), jEdgeGlow * (0.55 + 0.75 * jRim), rimMix);
  ${
    isHeart
      ? "totalEmissiveRadiance = mix(jBlueWhiteCore * (0.22 + 0.30 * jOrigLum), jEdgeGlow * 0.55, rimMix * 0.65);"
      : "totalEmissiveRadiance = jFinalGlow;"
  }
  diffuseColor.a = clamp(max(diffuseColor.a, jRim * 0.76), 0.14, 0.84);
}`,
      );
  };
  material.needsUpdate = true;
}

function recolorJellyfishModel(root: THREE.Object3D, maxAnisotropy: number) {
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
      cloned.alphaTest = 0;
      if (cloned instanceof THREE.MeshStandardMaterial) {
        const isHeart = /heart/i.test(cloned.name);
        configureTextureFiltering(cloned.map, maxAnisotropy, true);
        configureTextureFiltering(cloned.normalMap, maxAnisotropy, false);
        cloned.color.setHex(0xffffff);
        cloned.emissive.setHex(0x000000);
        cloned.emissiveMap = null;
        cloned.emissiveIntensity = 1.0;
        cloned.envMapIntensity = 0.14;
        cloned.roughness = 0.56;
        cloned.metalness = 0.0;
        applyJellyGlowShader(cloned, isHeart);
      } else if (cloned instanceof THREE.MeshBasicMaterial) {
        configureTextureFiltering(cloned.map, maxAnisotropy, true);
        cloned.color.setHex(0x9ed8ff);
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
  metrics: ChoreographyMetrics,
): FishChoreographyPlan {
  return buildFishChoreographyPlan(
    camera.position.z,
    camera.position.y,
    camera.position.x,
    camera.fov,
    width,
    height,
    normalizedSize,
    metrics,
  );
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

    const getCappedPixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);

    const initialDims = getHostDimensions();
    const isInitiallyNarrow = initialDims.width <= 760;
    let reduceMotion = isReducedMotionPreferred();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.warn("Campus 3D scene unavailable; CSS ocean layer remains active.", error);
      return;
    }
    const initialPr = getCappedPixelRatio();
    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    renderer.setPixelRatio(initialPr);
    renderer.setSize(initialDims.width, initialDims.height, true);
    renderer.domElement.dataset.sceneCanvas = "true";
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setClearColor(0x000000, 0);
    renderer.localClippingEnabled = true;
    host.appendChild(renderer.domElement);

    let contextLost = false;
    const onWebglContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
    };
    const onWebglContextRestored = () => {
      contextLost = false;
      needsRender = true;
      wakeSceneLoop(true);
    };
    renderer.domElement.addEventListener("webglcontextlost", onWebglContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onWebglContextRestored);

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

    const supportsHalfFloatRT = renderer.capabilities.isWebGL2
      ? Boolean(renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float"))
      : Boolean(renderer.extensions.has("EXT_color_buffer_half_float") || renderer.extensions.has("OES_texture_half_float_linear"));
    const halfWidth = Math.max(1, Math.floor(initialDims.width * initialPr * 0.5));
    const halfHeight = Math.max(1, Math.floor(initialDims.height * initialPr * 0.5));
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
    let isInViewport = true;
    let needsRender = true;
    let hasActiveFishClip = false;
    let reflectionCurrentlyActive = true;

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
    let footerMetrics: ChoreographyMetrics = {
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
      const { sHeroEnd, sFaqEnter, sFooterArrive } = heroDiveLayout;

      const sampled = sampleFishChoreography(heroDiveLayout, scrollProgress, reduceMotion);
      const idle = computeFooterIdleMotion(elapsedSec, scrollProgress, heroDiveLayout, reduceMotion);
      SHARED_SWIM_UNIFORM.value = idle.swimPhase;

      heroFishRig.scale.setScalar(sampled.scale);
      heroFishRig.position.set(sampled.x + idle.dx, sampled.y + idle.dy, sampled.z);
      scratchEuler.set(sampled.pitch, sampled.yaw + idle.dYaw, sampled.roll + idle.dRoll, "YXZ");
      heroFishRig.quaternion.setFromEuler(scratchEuler);

      // Blend ambient & footer lighting smoothly from hero sunset -> mid ocean -> warm golden-hour ocean floor
      const oceanLightMix = THREE.MathUtils.smoothstep(scrollProgress, sHeroEnd * 0.55, sHeroEnd * 1.45);
      const footerGoldMix = THREE.MathUtils.smoothstep(scrollProgress, sFaqEnter, sFooterArrive);
      fill.color
        .copy(HERO_FILL_COLOR)
        .lerp(OCEAN_FILL_COLOR, oceanLightMix)
        .lerp(FOOTER_GOLD_FILL_COLOR, footerGoldMix * 0.34);
      key.color.copy(HERO_KEY_COLOR).lerp(FOOTER_GOLD_KEY_COLOR, footerGoldMix * 0.65);
      hemiLight.groundColor.copy(HERO_GROUND_COLOR).lerp(OCEAN_GROUND_COLOR, oceanLightMix);
      footerRimLight.intensity = footerGoldMix * 2.15;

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
      const heroMostlyInView = scrollProgress < sHeroEnd * 0.85;
      let surfaceFade = 0;
      if (heroMostlyInView) {
        const heroExitFade = 1 - THREE.MathUtils.smoothstep(scrollProgress, sHeroEnd * 0.55, sHeroEnd * 0.85);
        surfaceFade =
          THREE.MathUtils.smoothstep(
            heroFishRig.position.y,
            heroWaterlineY - 1.15,
            heroWaterlineY - 0.05,
          ) * heroExitFade;
      }
      reflectionCurrentlyActive = heroMostlyInView && surfaceFade > 0.004;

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
      renderer.domElement.style.opacity = "1";

      // Fade hero bubbles cleanly as fish dives into dark middle sections
      const bubbleFade = 1 - THREE.MathUtils.smoothstep(scrollProgress, sHeroEnd * 0.45, sHeroEnd * 0.85);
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
      if (disposed || document.visibilityState === "hidden") return;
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
      const footerHeightRatio = footerMetrics.footerHeight / Math.max(height, 1);

      if (footerJellyEntries.length >= 2) {
        // Edge-framed glowing jellyfish matching the reference footer:
        // [0] left edge (~19% x, ~40% y), [1] bigger right edge (~87.5% x, ~62% y),
        // [2] small delicate accent to the right of the headline/buttons (desktop only)
        const specs = isNarrow
          ? [
              { normX: 0.12, normY: 0.24, z: -0.45, desireHeight: 0.52, rotZ: 0.16, visible: true },
              { normX: 0.88, normY: 0.34, z: -0.35, desireHeight: 0.66, rotZ: -0.2, visible: true },
              { normX: 0.85, normY: 0.6, z: -0.65, desireHeight: 0.4, rotZ: -0.1, visible: false },
            ]
          : [
              { normX: 0.19, normY: 0.4, z: -0.28, desireHeight: 1.55, rotZ: 0.14, visible: true },
              { normX: 0.875, normY: 0.62, z: -0.14, desireHeight: 2.5, rotZ: -0.22, visible: true },
              { normX: 0.725, normY: 0.6, z: -0.65, desireHeight: 0.66, rotZ: -0.12, visible: true },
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
          entry.normX = spec.normX;
          entry.normY = spec.normY;
          entry.baseZ = spec.z;
          entry.rotZ = spec.rotZ;
          entry.baseScale = spec.desireHeight;
          entry.basePos.set(
            (spec.normX - 0.5) * 2 * halfWAtZ,
            (0.5 - spec.normY) * footerHeightRatio * 2 * halfHAtZ,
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

          const jellySpecs = [
            { phase: 0, pulsePeriod: 3.6, timeScale: 1.0 },
            { phase: 1.85, pulsePeriod: 3.3, timeScale: 0.88 },
            { phase: 3.1, pulsePeriod: 3.9, timeScale: 0.94 },
          ];

          // Clone untouched skeletons first so recolorJellyfishModel wraps each instance cleanly once
          const innerInstances = jellySpecs.map((_, idx) =>
            idx === 0 ? rawJelly : cloneSkeleton(rawJelly),
          );

          innerInstances.forEach((inner, idx) => {
            const spec = jellySpecs[idx];
            recolorJellyfishModel(inner, maxAnisotropy);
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
              phase: spec.phase,
              pulsePeriod: spec.pulsePeriod,
              tentacleBones: collectJellyTentacleBones(inner),
            });

            if (jellyfishGltf.animations.length) {
              const jellyMixer = new THREE.AnimationMixer(inner);
              const action = jellyMixer.clipAction(jellyfishGltf.animations[0]);
              action.timeScale = spec.timeScale;
              action.play();
              footerJellyMixers.push(jellyMixer);
            }
          });

          const dims = getHostDimensions();
          layoutFooterSceneObjects(dims.width, dims.height);
          const prevJellyVisible = footerJellyGroup.visible;
          footerJellyGroup.visible = true;
          footerJellyGroup.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const mat of mats) {
                for (const prop of ["map", "emissiveMap", "roughnessMap", "normalMap", "alphaMap"] as const) {
                  const tex = (mat as unknown as Record<string, unknown>)[prop];
                  if (tex instanceof THREE.Texture) renderer.initTexture(tex);
                }
              }
            }
          });
          renderer.compile(scene, camera);
          footerJellyGroup.visible = prevJellyVisible;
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
          recolorFishModel(model, maxAnisotropy);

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
      if (disposed || reduceMotion || !isInViewport) return false;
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
          Math.max(1, Math.floor(width * pr * 0.5)),
          Math.max(1, Math.floor(height * pr * 0.5)),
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
      renderer.domElement.removeEventListener("webglcontextlost", onWebglContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onWebglContextRestored);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="peach-webgl" aria-hidden="true" />;
}
