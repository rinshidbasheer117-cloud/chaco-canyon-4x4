// Graphics quality presets, hardware auto-detection, and adaptive DPR helpers.
import type { GraphicsPreset } from "@/sim/save";

export interface QualityConfig {
  label: string;
  minDpr: number;
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  shadowCascades: number;
  terrainSegHigh: number;
  terrainSegLow: number;
  terrainLodDist: number;
  vegetationCount: number;
  particleCount: number;
  viewDistance: number;
  postEffects: boolean;
}

export const QUALITY_PRESETS: Record<GraphicsPreset, QualityConfig> = {
  low: {
    label: "Low",
    minDpr: 0.65,
    maxDpr: 1.0,
    shadows: false,
    shadowMapSize: 512,
    shadowCascades: 1,
    terrainSegHigh: 32,
    terrainSegLow: 12,
    terrainLodDist: 180,
    vegetationCount: 180,
    particleCount: 180,
    viewDistance: 360,
    postEffects: false,
  },
  medium: {
    label: "Medium",
    minDpr: 0.75,
    maxDpr: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    shadowCascades: 1,
    terrainSegHigh: 48,
    terrainSegLow: 16,
    terrainLodDist: 230,
    vegetationCount: 420,
    particleCount: 400,
    viewDistance: 500,
    postEffects: false,
  },
  high: {
    label: "High",
    minDpr: 0.9,
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    shadowCascades: 2,
    terrainSegHigh: 72,
    terrainSegLow: 24,
    terrainLodDist: 260,
    vegetationCount: 700,
    particleCount: 700,
    viewDistance: 650,
    postEffects: true,
  },
  ultra: {
    label: "Ultra",
    minDpr: 1.0,
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    shadowCascades: 2,
    terrainSegHigh: 96,
    terrainSegLow: 32,
    terrainLodDist: 320,
    vegetationCount: 1100,
    particleCount: 1100,
    viewDistance: 850,
    postEffects: true,
  },
};

export const PRESET_ORDER: readonly GraphicsPreset[] = ["low", "medium", "high", "ultra"];

/** Auto-detect a sensible starting graphics preset from browser hardware hints. */
export function detectGraphicsPreset(): GraphicsPreset {
  if (typeof window === "undefined") return "high";
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (coarse && (cores <= 4 || mem <= 4)) return "low";
  if (coarse || cores <= 4 || mem <= 4) return "medium";
  if (cores >= 8 && mem >= 8) return "high";
  return "medium";
}

export function computeTargetDpr(
  preset: GraphicsPreset,
  resolutionScale: number,
  adaptiveFactor: number,
): number {
  const cfg = QUALITY_PRESETS[preset];
  const baseDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const clampedBase = Math.min(cfg.maxDpr, Math.max(cfg.minDpr, baseDpr));
  const scaled = clampedBase * resolutionScale * adaptiveFactor;
  return Math.max(0.5, Math.min(2.0, Math.round(scaled * 100) / 100));
}