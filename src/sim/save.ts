// VehicleSaveSystem: versioned, validated persistence of builds, money and settings.
import { stockBuild, validateBuild, type Build } from "./build";
import { VEHICLES } from "./vehicles";

export interface SavedBuild {
  id: string;
  name: string;
  build: Build;
  savedAt: number;
}
export type GraphicsPreset = "low" | "medium" | "high" | "ultra";
export interface Settings {
  damage: boolean;
  autoShift: boolean;
  camDistance: number;
  camHeight: number;
  fov: number;
  sensitivity: number;
  timeOfDay: number;
  timeSpeed: number;
  weather: "clear" | "overcast" | "rain" | "dust";
  autoWeather: boolean;
  graphicsPreset: GraphicsPreset;
  resolutionScale: number;
  adaptiveResolution: boolean;
  showPerfOverlay: boolean;
}
export interface SaveData {
  v: 1;
  credits: number;
  trialCreditsGranted?: boolean;
  ownedParts: string[];
  ownedVehicles: string[];
  active: string;
  current: Record<string, Build>;
  builds: SavedBuild[];
  settings: Settings;
  discovered: string[];
}
export const DEFAULT_SETTINGS: Settings = {
  damage: false,
  autoShift: true,
  camDistance: 1,
  camHeight: 1,
  fov: 60,
  sensitivity: 1,
  timeOfDay: 16,
  timeSpeed: 1,
  weather: "clear",
  autoWeather: true,
  graphicsPreset: "high",
  resolutionScale: 1,
  adaptiveResolution: true,
  showPerfOverlay: false,
};
export function newSave(): SaveData {
  return {
    v: 1,
    credits: 60000,
    ownedParts: [],
    ownedVehicles: ["ridgeback"],
    active: "ridgeback",
    current: {},
    builds: [],
    settings: { ...DEFAULT_SETTINGS },
    discovered: [],
  };
}

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}
export const SAVE_KEY = "chaco4x4.save.v1";
export const TRIAL_CREDITS = 10_000_000;

/** One-time trial grant; purchases and all existing progress remain intact. */
export function grantTrialCredits(save: SaveData): SaveData {
  if (save.trialCreditsGranted) return save;
  return { ...save, credits: save.credits + TRIAL_CREDITS, trialCreditsGranted: true };
}

function sanitizeBuild(b: Build | undefined, vid: string): Build {
  if (!b || typeof b !== "object" || !VEHICLES.some((v) => v.id === b.vehicleId))
    return stockBuild(vid);
  const base = stockBuild(b.vehicleId);
  const merged: Build = {
    vehicleId: b.vehicleId,
    parts: { ...(b.parts ?? {}) },
    tune: { ...base.tune, ...(b.tune ?? {}) },
  };
  return validateBuild(merged).build;
}

export function loadSave(kv: KV | null): SaveData {
  const fresh = newSave();
  if (!kv) return fresh;
  try {
    const raw = kv.getItem(SAVE_KEY);
    if (!raw) return fresh;
    const d = JSON.parse(raw) as Partial<SaveData>;
    if (d.v !== 1) return fresh;
    const current: Record<string, Build> = {};
    for (const [k, b] of Object.entries(d.current ?? {})) current[k] = sanitizeBuild(b, k);
    return {
      ...fresh,
      ...d,
      v: 1,
      current,
      builds: (d.builds ?? []).map((sb) => ({
        ...sb,
        build: sanitizeBuild(sb.build, sb.build?.vehicleId ?? "ridgeback"),
      })),
      settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
      ownedVehicles: d.ownedVehicles?.length ? d.ownedVehicles : ["ridgeback"],
    };
  } catch {
    return fresh;
  }
}
export function writeSave(kv: KV | null, d: SaveData) {
  kv?.setItem(SAVE_KEY, JSON.stringify(d));
}
