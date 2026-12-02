// EngineSystem + EngineTuningSystem. Air flow, boost, ignition, fuel delivery and internals are
// combined into one torque model so parts interact (e.g. a big turbo is capped by injector flow).

export interface ForcedSpec {
  kind: "none" | "turbo" | "super";
  maxBoost: number; // bar, hardware capability
  spool: number; // fraction of redline where full boost arrives (turbo)
  tau: number; // turbo lag time constant, s
  choke: number; // high-rpm boost fall-off (small turbos)
  loss: number; // supercharger parasitic loss at redline (fraction)
}

export interface EngineDef {
  id: string;
  name: string;
  type: string;
  diesel: boolean;
  displacement: number;
  mass: number;
  size: number; // bay class 1..3
  price: number;
  idleRpm: number;
  redlineRpm: number;
  valvetrainRpm: number;
  /** atmospheric (zero boost) wide-open-throttle torque, [rpm, Nm] */
  baseCurve: [number, number][];
  stockForced: ForcedSpec;
  engineBrake: number;
  bsfc: number; // g/kWh
}

const NONE: ForcedSpec = { kind: "none", maxBoost: 0, spool: 0, tau: 0, choke: 0, loss: 0 };
const T = (maxBoost: number, spool: number, tau: number, choke: number): ForcedSpec => ({ kind: "turbo", maxBoost, spool, tau, choke, loss: 0 });

export const ENGINES: EngineDef[] = [
  { id: "i4-20", name: "2.0 NA Petrol I4", type: "Naturally aspirated petrol", diesel: false, displacement: 2.0, mass: 140, size: 1, price: 4000,
    idleRpm: 850, redlineRpm: 6500, valvetrainRpm: 7000, baseCurve: [[850, 120], [2500, 175], [4200, 195], [5600, 182], [6500, 150]],
    stockForced: NONE, engineBrake: 55, bsfc: 270 },
  { id: "i4-27t", name: "2.7 Turbo Petrol I4", type: "Turbocharged petrol", diesel: false, displacement: 2.7, mass: 165, size: 1, price: 9000,
    idleRpm: 800, redlineRpm: 6200, valvetrainRpm: 6800, baseCurve: [[800, 150], [2000, 215], [3500, 240], [5000, 230], [6200, 195]],
    stockForced: T(1.1, 0.38, 0.35, 0.2), engineBrake: 60, bsfc: 255 },
  { id: "v6-35s", name: "3.5 Supercharged V6", type: "Supercharged petrol", diesel: false, displacement: 3.5, mass: 205, size: 2, price: 14000,
    idleRpm: 750, redlineRpm: 6600, valvetrainRpm: 7000, baseCurve: [[750, 220], [2500, 320], [4200, 345], [5600, 330], [6600, 290]],
    stockForced: { kind: "super", maxBoost: 0.6, spool: 0, tau: 0.05, choke: 0, loss: 0.07 }, engineBrake: 70, bsfc: 265 },
  { id: "i6-30td", name: "3.0 Turbo Diesel I6", type: "Turbo diesel", diesel: true, displacement: 3.0, mass: 235, size: 2, price: 11000,
    idleRpm: 750, redlineRpm: 4300, valvetrainRpm: 4600, baseCurve: [[750, 170], [1500, 235], [2500, 250], [3500, 225], [4300, 180]],
    stockForced: T(1.4, 0.45, 0.5, 0.1), engineBrake: 120, bsfc: 215 },
  { id: "v8-45td", name: "4.5 V8 High-Torque Diesel", type: "High-torque diesel", diesel: true, displacement: 4.5, mass: 380, size: 3, price: 22000,
    idleRpm: 650, redlineRpm: 4000, valvetrainRpm: 4300, baseCurve: [[650, 280], [1400, 390], [2400, 410], [3300, 370], [4000, 300]],
    stockForced: T(1.5, 0.45, 0.55, 0.1), engineBrake: 180, bsfc: 210 },
  { id: "v8-57", name: "5.7 V8 NA Petrol", type: "Naturally aspirated petrol", diesel: false, displacement: 5.7, mass: 250, size: 2, price: 12000,
    idleRpm: 700, redlineRpm: 5800, valvetrainRpm: 6200, baseCurve: [[700, 350], [2000, 505], [3600, 535], [5000, 470], [5800, 400]],
    stockForced: NONE, engineBrake: 110, bsfc: 280 },
  { id: "v8-62p", name: "6.2 V8 Performance Swap", type: "Performance engine swap", diesel: false, displacement: 6.2, mass: 230, size: 2, price: 26000,
    idleRpm: 750, redlineRpm: 6600, valvetrainRpm: 7000, baseCurve: [[750, 380], [2500, 560], [4600, 600], [5900, 560], [6600, 500]],
    stockForced: NONE, engineBrake: 100, bsfc: 270 },
  { id: "i6-40", name: "4.0 NA Petrol I6 (classic)", type: "Naturally aspirated petrol", diesel: false, displacement: 4.0, mass: 230, size: 2, price: 5000,
    idleRpm: 650, redlineRpm: 5000, valvetrainRpm: 5300, baseCurve: [[650, 260], [1600, 310], [3000, 320], [4200, 290], [5000, 250]],
    stockForced: NONE, engineBrake: 90, bsfc: 290 },
];
export const engineById = (id: string): EngineDef => ENGINES.find((e) => e.id === id) ?? ENGINES[0]!;

export function baseTorque(def: EngineDef, rpm: number) {
  const c = def.baseCurve;
  const first = c[0]!;
  if (rpm <= first[0]) return first[1] * Math.max(0.3, rpm / first[0]);
  for (let i = 1; i < c.length; i++) {
    const prev = c[i - 1]!, cur = c[i]!;
    if (rpm <= cur[0]) {
      const t = (rpm - prev[0]) / (cur[0] - prev[0]);
      return prev[1] + t * (cur[1] - prev[1]);
    }
  }
  const last = c[c.length - 1]!;
  return last[1] * Math.max(0.2, 1 - (rpm - last[0]) / 2500);
}

/** Resolved engine after all parts and ECU tune. Produced by deriveSpec. */
export interface EngineSpec {
  def: EngineDef;
  forced: ForcedSpec;
  boostTarget: number;
  boostLimitedBy: string;
  icEff: number;
  iatOffset: number;
  timing: number;
  knockControl: boolean;
  knockBonus: number;
  revLimit: number;
  flowLow: number;
  flowHigh: number;
  lowEndLoss: number;
  spoolMul: number;
  fuelCapW: number;
  fuelMap: number;
  torqueCap: number;
  ignitionSupport: number; // max boost before misfire (petrol)
  throttleTau: number;
}

export function stockEngineSpec(def: EngineDef): EngineSpec {
  const e: EngineSpec = {
    def, forced: def.stockForced, boostTarget: def.stockForced.maxBoost, boostLimitedBy: "stock",
    icEff: def.stockForced.kind === "none" ? 0 : 0.55, iatOffset: 0, timing: 0, knockControl: true, knockBonus: 0,
    revLimit: def.redlineRpm, flowLow: 1, flowHigh: 1, lowEndLoss: 0, spoolMul: 1,
    fuelCapW: Infinity, fuelMap: 0, torqueCap: Infinity, ignitionSupport: 1.6, throttleTau: 0.15,
  };
  return e;
}

const _stockCache = new Map<string, { peakW: number; peakNm: number }>();
export function stockPeaks(def: EngineDef) {
  const c = _stockCache.get(def.id);
  if (c) return c;
  const curve = steadyCurve(stockEngineSpec(def));
  const r = { peakW: Math.max(...curve.map((p) => p.powerW)), peakNm: Math.max(...curve.map((p) => p.torque)) };
  _stockCache.set(def.id, r);
  return r;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** steady-state boost available at an rpm with full throttle */
export function boostAvailable(e: EngineSpec, rpm: number) {
  const f = e.forced;
  if (f.kind === "none") return 0;
  const red = e.def.redlineRpm;
  if (f.kind === "super") return e.boostTarget * Math.min(1, rpm / (0.45 * red));
  const full = f.spool * red * e.spoolMul;
  return e.boostTarget * smoothstep(full * 0.5, full, rpm) * (1 - f.choke * Math.max(0, rpm / red - 0.7) * 2);
}

export function steadyIat(e: EngineSpec, boost: number, ambient = 25) {
  return ambient + boost * 55 * (1 - e.icEff) + e.iatOffset;
}

export interface EngineOut {
  torque: number;
  airTorque: number;
  fuelTorque: number;
  lean: boolean;
  knock: boolean; // detonation actually occurring
  knockRetard: boolean; // ECU pulled timing
  misfire: number; // 0..1 severity
  overTorque: boolean;
}

/** Core torque model at given operating point. */
export function engineOutput(e: EngineSpec, rpm: number, throttle: number, boost: number, iat: number, phase = 0): EngineOut {
  const d = e.def;
  const t = Math.min(1, Math.max(0, (rpm - d.idleRpm) / (d.redlineRpm - d.idleRpm)));
  const flow = e.flowLow * (1 - t) + e.flowHigh * t - (rpm < 2200 ? e.lowEndLoss : 0);
  const density = (1 + boost / 1.013) * (298 / (273 + iat));
  // ignition / knock
  let timing = e.timing;
  let knock = false, knockRetard = false;
  if (!d.diesel) {
    const safe = 8 - 3.5 * boost + e.knockBonus - Math.max(0, iat - 40) * 0.06 + Math.min(0, e.fuelMap) * 0.15;
    if (timing > safe) {
      if (e.knockControl) { timing = safe - 0.5; knockRetard = true; } else knock = true;
    }
  }
  const ign = 1 + 0.012 * timing - (timing > 0 ? 0.0004 * timing * timing : 0) - (knock ? 0.12 : 0);
  const mapF = 1 - 0.0006 * (e.fuelMap - 3) ** 2 + 0.0054;
  const parasitic = e.forced.kind === "super" ? e.forced.loss * (rpm / d.redlineRpm) : 0;
  const airTorque = baseTorque(d, rpm) * flow * density * ign * mapF * (1 - parasitic);
  const omega = Math.max(rpm, 300) * (2 * Math.PI) / 60;
  const fuelTorque = e.fuelCapW / omega / (1 + e.fuelMap / 100);
  const demand = airTorque * throttle;
  const lean = demand > fuelTorque;
  let torque = Math.min(demand, fuelTorque);
  let misfire = 0;
  if (!d.diesel && boost > e.ignitionSupport) {
    misfire = Math.min(0.6, (boost - e.ignitionSupport) * 0.8);
    const s = Math.sin(phase * 7.3);
    torque *= 1 - misfire * (0.6 + 0.4 * s * s);
  }
  return { torque, airTorque, fuelTorque, lean, knock, knockRetard, misfire, overTorque: torque > e.torqueCap };
}

export interface CurvePoint { rpm: number; torque: number; powerW: number; boost: number; lean: boolean }
export function steadyCurve(e: EngineSpec, ambient = 25): CurvePoint[] {
  const pts: CurvePoint[] = [];
  for (let rpm = e.def.idleRpm; rpm <= e.revLimit; rpm += 100) {
    const b = boostAvailable(e, rpm);
    const o = engineOutput(e, rpm, 1, b, steadyIat(e, b, ambient));
    pts.push({ rpm, torque: o.torque, powerW: (o.torque * rpm * 2 * Math.PI) / 60, boost: b, lean: o.lean });
  }
  return pts;
}

/** Live engine state: boost lag, temperatures, fuel and damage. */
export class EngineState {
  boost = 0;
  throttle = 0;
  iat = 25;
  coolant = 88;
  oil = 86;
  fuel = 1; // fraction of tank
  damage = 0; // 0..1
  coolingDamage = 0;
  phase = 0;
  stalled = false;
  last: EngineOut = { torque: 0, airTorque: 0, fuelTorque: 0, lean: false, knock: false, knockRetard: false, misfire: 0, overTorque: false };

  step(e: EngineSpec, dt: number, rpm: number, throttleIn: number, ambient: number, speed: number, radiator: number, tankL: number, simDamage: boolean) {
    const runnable = !this.stalled && this.damage < 1 && this.fuel > 0;
    this.throttle += ((runnable ? throttleIn : 0) - this.throttle) * (1 - Math.exp(-dt / e.throttleTau));
    this.phase += (rpm / 60) * dt;
    // boost with turbo lag (or instantly for superchargers)
    const target = boostAvailable(e, rpm) * this.throttle;
    const tau = e.forced.kind === "turbo" ? e.forced.tau / e.spoolMul : 0.05;
    this.boost += (target - this.boost) * (1 - Math.exp(-dt / Math.max(0.01, tau)));
    const iatTarget = steadyIat(e, this.boost, ambient);
    this.iat += (iatTarget - this.iat) * (1 - Math.exp(-dt / 3));
    const out = engineOutput(e, rpm, this.throttle, this.boost, this.iat, this.phase);
    let tq = runnable ? out.torque : 0;
    if (simDamage) {
      if (this.coolant > 112) tq *= Math.max(0.3, 1 - (this.coolant - 112) / 30);
      tq *= 1 - 0.7 * this.damage;
      if (out.knock) this.damage += dt * 0.01 * this.throttle;
      if (out.lean && this.boost > 0.3) this.damage += dt * 0.004;
      if (out.overTorque) this.damage += dt * 0.02 * (out.torque / e.torqueCap - 1);
      if (rpm > e.revLimit * 1.12) this.damage += dt * 0.05;
      if (this.coolant > 118) this.damage += dt * 0.004 * (this.coolant - 118);
      this.damage = Math.min(1, this.damage);
    }
    this.last = { ...out, torque: tq };
    // thermal model
    const powerW = Math.max(0, (tq * rpm * 2 * Math.PI) / 60);
    const heat = powerW * 0.95 + 3000;
    const stat = Math.min(1, Math.max(0.05, (this.coolant - 82) / 10));
    const cooling = radiator * (1 - this.coolingDamage) * stat * (this.coolant - ambient) * (0.35 + Math.min(1, Math.abs(speed) / 18) * 0.9);
    this.coolant += ((heat - cooling) / 160000) * dt;
    const peakW = stockPeaks(e.def).peakW;
    this.oil += (this.coolant + 6 + (25 * powerW) / peakW - this.oil) * (dt / 40);
    // fuel use
    const lph = Math.max(0.8, ((powerW / 1000) * e.def.bsfc) / 1000 / (e.def.diesel ? 0.835 : 0.745));
    this.fuel = Math.max(0, this.fuel - (lph / 3600) * dt / tankL);
    return tq;
  }
}
