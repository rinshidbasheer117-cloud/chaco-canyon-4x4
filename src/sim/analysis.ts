// Performance analysis: every number comes from the engine model or from running the real sim.
import { deriveSpec, type Build, type VehicleSpec } from "./build";
import { steadyCurve } from "./engine";
import { VehicleSim, PHYS_DT } from "./vehicle";
import type { SurfaceId, Terrain } from "./terrain";

export const flatTerrain = (surface: SurfaceId = "asphalt"): Terrain => ({ height: () => 0, surface: () => surface });

export function settle(spec: VehicleSpec, secs = 2.5) {
  const sim = new VehicleSim(spec, flatTerrain());
  for (let t = 0; t < secs; t += PHYS_DT) sim.step(PHYS_DT, { throttle: 0, brake: 0, steer: 0, handbrake: false });
  return sim;
}

export function groundClearance(sim: VehicleSim) {
  let min = Infinity;
  for (const h of sim.spec.hull.slice(4, 8)) {
    const p = sim.pos.clone().add(new (sim.pos.constructor as never as typeof import("three").Vector3)(...h).applyQuaternion(sim.q));
    min = Math.min(min, p.y - sim.terrain.height(p.x, p.z));
  }
  const { solidFront, solidRear } = sim.spec.def.suspension;
  sim.wheels.forEach((w, i) => {
    if ((i < 2 && solidFront) || (i >= 2 && solidRear)) min = Math.min(min, w.center.y - 0.14 - sim.terrain.height(w.center.x, w.center.z));
  });
  return min;
}

/** height of the chassis underside (frame/belly) above ground, ignoring axle housings */
export function chassisClearance(sim: VehicleSim) {
  let min = Infinity;
  for (const h of sim.spec.hull.slice(4, 8)) {
    const p = sim.pos.clone().add(new (sim.pos.constructor as never as typeof import("three").Vector3)(...h).applyQuaternion(sim.q));
    min = Math.min(min, p.y - sim.terrain.height(p.x, p.z));
  }
  return min;
}

export function zeroTo(spec: VehicleSpec, kmh = 100, limit = 30, surface: SurfaceId = "asphalt") {
  const sim = new VehicleSim(spec, flatTerrain(surface));
  for (let t = 0; t < 1.5; t += PHYS_DT) sim.step(PHYS_DT, { throttle: 0, brake: 0, steer: 0, handbrake: false });
  sim.range = "4H";
  for (let t = 0; t < limit; t += PHYS_DT) {
    sim.step(PHYS_DT, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    if (sim.speed() * 3.6 >= kmh) return t;
  }
  return Infinity;
}

export function topSpeed(spec: VehicleSpec) {
  const curve = steadyCurve(spec.engine);
  const r = spec.tyre.radius;
  let best = 0;
  for (const g of spec.trans.gears) {
    const ratio = g * spec.trans.finalDrive;
    for (let v = 1; v < 90; v += 0.5) {
      const rpm = ((v / r) * ratio * 60) / (2 * Math.PI);
      if (rpm > spec.engine.revLimit) break;
      const pt = curve.find((p) => p.rpm >= rpm) ?? curve[curve.length - 1]!;
      const F = (pt.torque * ratio * spec.trans.efficiency) / r;
      if (F >= 0.6 * spec.cdA * v * v + spec.mass * 9.81 * 0.015) best = Math.max(best, v);
    }
  }
  return best * 3.6;
}

export interface Stats {
  massKg: number; frontPct: number; cogHeight: number; clearance: number;
  peakHp: number; peakHpRpm: number; peakNm: number; peakNmRpm: number; lean: boolean;
  zeroTo100: number; topSpeed: number; crawlRatio: number; crawlWheelNm: number; tyreIn: number; price: number;
}

const cache = new Map<string, Stats>();
export function buildStats(b: Build): Stats {
  const key = JSON.stringify(b);
  const c = cache.get(key);
  if (c) return c;
  const spec = deriveSpec(b);
  const curve = steadyCurve(spec.engine);
  const pHp = curve.reduce((a, p) => (p.powerW > a.powerW ? p : a));
  const pNm = curve.reduce((a, p) => (p.torque > a.torque ? p : a));
  const sim = settle(spec);
  const crawl = (spec.trans.gears[0] ?? 1) * spec.trans.finalDrive * spec.trans.lowRange;
  const s: Stats = {
    massKg: spec.mass, frontPct: spec.frontShare * 100, cogHeight: sim.cgHeight(), clearance: groundClearance(sim),
    peakHp: pHp.powerW / 745.7, peakHpRpm: pHp.rpm, peakNm: pNm.torque, peakNmRpm: pNm.rpm, lean: curve.some((p) => p.lean),
    zeroTo100: zeroTo(spec), topSpeed: topSpeed(spec), crawlRatio: crawl, crawlWheelNm: pNm.torque * crawl * spec.trans.efficiency,
    tyreIn: b.tune.tyreDiameterIn, price: spec.totalPrice,
  };
  if (cache.size > 200) cache.clear();
  cache.set(key, s);
  return s;
}
