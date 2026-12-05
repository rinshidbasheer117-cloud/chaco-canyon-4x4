// GarageSystem state: credits, owned parts/vehicles, current builds, saved builds, settings.
import { useSyncExternalStore } from "react";
import { getPart, stockBuild, validateBuild, type Build, type Tune } from "@/sim/build";
import { ALL_SLOTS, partById, type Part, type Slot } from "@/sim/parts";
import { grantTrialCredits, loadSave, writeSave, type SaveData, type Settings } from "@/sim/save";
import { vehicleById } from "@/sim/vehicles";

const kv = typeof window !== "undefined" ? window.localStorage : null;
let state: SaveData = grantTrialCredits(loadSave(kv));
writeSave(kv, state);
const stockCache = new Map<string, Build>();
const subs = new Set<() => void>();
function set(next: SaveData) { state = next; writeSave(kv, state); subs.forEach((f) => f()); }
export function useGame() { return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state, () => state); }
export const getGame = () => state;

export function currentBuild(d: SaveData = state): Build {
  const cur = d.current[d.active];
  if (cur) return cur;
  let cached = stockCache.get(d.active);
  if (!cached) { cached = stockBuild(d.active); stockCache.set(d.active, cached); }
  return cached;
}
function putBuild(b: Build, extra: Partial<SaveData> = {}) {
  set({ ...state, ...extra, current: { ...state.current, [b.vehicleId]: b } });
}
const owned = (p: Part) => p.price === 0 || state.ownedParts.includes(p.id);

export type Result = { ok: true; msg?: string } | { ok: false; msg: string };

export function installPart(slot: Slot, id: string): Result {
  const b = currentBuild();
  const part = partById(slot, id);
  const cand: Build = { ...b, parts: { ...b.parts, [slot]: id } };
  if (id.endsWith(":stock")) delete cand.parts[slot];
  if (part.check) { const why = part.check({ ...ctx(cand) }); if (why) return { ok: false, msg: why }; }
  const cost = owned(part) ? 0 : part.price;
  if (cost > state.credits) return { ok: false, msg: `Need ${cost.toLocaleString()} cr` };
  const { build, removed } = validateBuild(cand);
  putBuild(build, { credits: state.credits - cost, ownedParts: cost ? [...state.ownedParts, part.id] : state.ownedParts });
  return removed.length ? { ok: true, msg: `Removed incompatible: ${removed.map((r) => r.name).join(", ")}` } : { ok: true };
}
import { compatCtx as ctx } from "@/sim/build";

export function setTune(patch: Partial<Tune>) {
  const b = currentBuild();
  putBuild(validateBuild({ ...b, tune: { ...b.tune, ...patch } }).build);
}
export function revertToStock() { putBuild(stockBuild(state.active)); }
export function selectVehicle(id: string) { if (state.ownedVehicles.includes(id)) set({ ...state, active: id }); }
export function buyVehicle(id: string): Result {
  const v = vehicleById(id);
  if (state.ownedVehicles.includes(id)) return { ok: true };
  if (v.price > state.credits) return { ok: false, msg: `Need ${v.price.toLocaleString()} cr` };
  set({ ...state, credits: state.credits - v.price, ownedVehicles: [...state.ownedVehicles, id], active: id });
  return { ok: true };
}
export function saveBuildAs(name: string) {
  const b = currentBuild();
  set({ ...state, builds: [...state.builds, { id: crypto.randomUUID(), name: name || `${vehicleById(b.vehicleId).name} build`, build: b, savedAt: Date.now() }] });
}
export function renameBuild(id: string, name: string) { set({ ...state, builds: state.builds.map((x) => (x.id === id ? { ...x, name } : x)) }); }
export function deleteBuild(id: string) { set({ ...state, builds: state.builds.filter((x) => x.id !== id) }); }
export function unownedCost(b: Build) {
  let c = 0;
  for (const s of ALL_SLOTS) { const p = getPart(b, s); if (!owned(p)) c += p.price; }
  return c;
}
export function loadBuild(id: string): Result {
  const sb = state.builds.find((x) => x.id === id);
  if (!sb) return { ok: false, msg: "Build not found" };
  if (!state.ownedVehicles.includes(sb.build.vehicleId)) return { ok: false, msg: `You don't own the ${vehicleById(sb.build.vehicleId).name}` };
  const cost = unownedCost(sb.build);
  if (cost > state.credits) return { ok: false, msg: `Parts cost ${cost.toLocaleString()} cr` };
  const newly = ALL_SLOTS.map((s) => getPart(sb.build, s)).filter((p) => !owned(p)).map((p) => p.id);
  set({ ...state, active: sb.build.vehicleId, credits: state.credits - cost, ownedParts: [...state.ownedParts, ...newly], current: { ...state.current, [sb.build.vehicleId]: sb.build } });
  return cost ? { ok: true, msg: `Bought parts for ${cost.toLocaleString()} cr` } : { ok: true };
}
export function updateSettings(p: Partial<Settings>) { set({ ...state, settings: { ...state.settings, ...p } }); }
export function spend(n: number): boolean { if (n > state.credits) return false; set({ ...state, credits: state.credits - n }); return true; }
export function discover(id: string, reward: number) {
  if (state.discovered.includes(id)) return false;
  set({ ...state, discovered: [...state.discovered, id], credits: state.credits + reward });
  return true;
}
export function resetProgress() { kv?.removeItem("chaco4x4.save.v1"); set(loadSave(null)); }
