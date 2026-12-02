import { describe, expect, it } from "vitest";
import { deriveSpec, stockBuild, IN, type Build } from "./build";
import { VehicleSim, PHYS_DT, telemetry } from "./vehicle";
import { buildStats, flatTerrain, settle, zeroTo, chassisClearance } from "./analysis";
import { steadyCurve } from "./engine";
import { loadSave, newSave, writeSave, SAVE_KEY } from "./save";
import type { Terrain } from "./terrain";

const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const go = { ...idle, throttle: 1 };
function run(sim: VehicleSim, secs: number, inp = idle) { for (let t = 0; t < secs; t += PHYS_DT) sim.step(PHYS_DT, inp); }
const pickup = () => stockBuild("ridgeback");
const withParts = (b: Build, parts: Build["parts"], tune: Partial<Build["tune"]> = {}): Build => ({ ...b, parts: { ...b.parts, ...parts }, tune: { ...b.tune, ...tune } });
const peakNm = (b: Build) => Math.max(...steadyCurve(deriveSpec(b).engine).map((p) => p.torque));

describe("core physics", () => {
  it("settles at rest with loads summing to weight", () => {
    const sim = settle(deriveSpec(pickup()), 4);
    expect(sim.vel.length()).toBeLessThan(0.05);
    const total = sim.wheels.reduce((s, w) => s + w.load, 0);
    expect(total / (sim.spec.mass * 9.81)).toBeCloseTo(1, 1);
  });
  it("every vehicle has distinct physical specs and settles", () => {
    const ids = ["ridgeback", "sierra", "marmot", "goat", "sidewinder", "atlas", "pioneer"];
    const masses = new Set(ids.map((id) => Math.round(deriveSpec(stockBuild(id)).mass)));
    expect(masses.size).toBe(7);
    for (const id of ids) expect(settle(deriveSpec(stockBuild(id)), 3).wheels.every((w) => w.contact)).toBe(true);
  });
});

describe("acceptance tests", () => {
  it("T1 suspension lift: 4\" lift raises chassis and CoG, geometry updates", () => {
    const stock = deriveSpec(pickup());
    const lifted = deriveSpec(withParts(pickup(), { suspension: "suspension:coilover" }, { lift: 4 * IN }));
    expect(lifted.restLength - stock.restLength).toBeGreaterThan(0.1);
    const a = settle(stock), b = settle(lifted);
    expect(b.cgHeight() - a.cgHeight()).toBeGreaterThan(0.09);
    expect(chassisClearance(b)).toBeGreaterThan(chassisClearance(a) + 0.09);
    // stock suspension cannot be lifted
    expect(deriveSpec(withParts(pickup(), {}, { lift: 4 * IN })).lift).toBe(0);
  });

  it("T2 tyres: 35\" changes dimensions, clearance, gearing and inertia", () => {
    const s31 = deriveSpec(pickup());
    const b35 = withParts(pickup(), { tyre: "tyre:mt", flares: "flares:flares", suspension: "suspension:offroad" }, { tyreDiameterIn: 35, tyreWidthMm: 315, lift: 2 * IN });
    const s35 = deriveSpec(b35);
    expect(s35.tyre.radius).toBeCloseTo((35 * IN) / 2, 4);
    expect(s35.wheelInertia).toBeGreaterThan(s31.wheelInertia * 1.2);
    expect(s35.mass).toBeGreaterThan(s31.mass);
    const st31 = buildStats(pickup()), st35 = buildStats(b35);
    expect(st35.clearance).toBeGreaterThan(st31.clearance + 0.04);
    expect(st35.zeroTo100).toBeGreaterThan(st31.zeroTo100); // taller effective gearing + inertia
    // speedometer reads low on bigger tyres
    const sim = new VehicleSim(s35, flatTerrain());
    run(sim, 1); run(sim, 6, go); run(sim, 1);
    expect(sim.indicatedSpeed() / sim.speed()).toBeLessThan(0.97);
  });

  it("T3 engine swap: mass, torque curve, weight distribution and acceleration change", () => {
    const stock = pickup();
    const swap = withParts(stock, { engine: "engine:v8-45td" });
    const a = deriveSpec(stock), b = deriveSpec(swap);
    expect(b.mass - a.mass).toBeCloseTo(380 - 235, 0);
    expect(b.frontShare).toBeGreaterThan(a.frontShare);
    expect(peakNm(swap)).toBeGreaterThan(peakNm(stock) * 1.3);
    expect(zeroTo(b)).toBeLessThan(zeroTo(a));
  });

  it("T4 ECU: boost & timing raise output only within hardware limits", () => {
    const stockNm = peakNm(pickup());
    const flashStockTurbo = withParts(pickup(), { ecu: "ecu:flash" }, { boost: 2.0 });
    expect(deriveSpec(flashStockTurbo).engine.boostTarget).toBeCloseTo(1.4, 5); // stock turbo caps it
    const full = withParts(pickup(), { ecu: "ecu:flash", turbo: "turbo:mid", injectors: "injectors:1000", fuelPump: "fuelPump:dual", intercooler: "intercooler:fmic" }, { boost: 1.8, timing: 4 });
    expect(peakNm(full)).toBeGreaterThan(stockNm * 1.15);
    // stock ECU ignores tune values
    expect(deriveSpec(withParts(pickup(), {}, { boost: 2.5 })).engine.boostTarget).toBeCloseTo(1.4, 5);
  });

  it("T5 compatibility: big turbo with stock injectors is fuel-limited", () => {
    const lean = withParts(pickup(), { ecu: "ecu:standalone", turbo: "turbo:big" }, { boost: 2.6 });
    const fed = withParts(lean, { injectors: "injectors:1000", fuelPump: "fuelPump:dual" });
    const curve = steadyCurve(deriveSpec(lean).engine);
    expect(curve.some((p) => p.lean)).toBe(true);
    const peakW = (b: Build) => Math.max(...steadyCurve(deriveSpec(b).engine).map((p) => p.powerW));
    expect(peakW(fed)).toBeGreaterThan(peakW(lean) * 1.1);
    expect(steadyCurve(deriveSpec(fed).engine).some((p) => p.lean)).toBe(false);
    // turbo on NA engine needs tunable ECU
    const marmot = stockBuild("marmot");
    expect(deriveSpec(withParts(marmot, { turbo: "turbo:small" })).engine.forced.kind).toBe("none");
  });

  it("T6 differential lock changes wheel speeds on split traction", () => {
    const split: Terrain = { height: () => 0, surface: (x) => (x > 0 ? "mud" : "rock") };
    const mk = (lock: boolean) => {
      const sim = new VehicleSim(deriveSpec(pickup()), split);
      sim.setRange("2H"); if (lock) sim.toggleLock("rear");
      run(sim, 1); run(sim, 1.5, go);
      return sim;
    };
    const open = mk(false), locked = mk(true);
    expect(Math.abs(open.wheels[2]!.omega - open.wheels[3]!.omega)).toBeGreaterThan(1);
    expect(Math.abs(locked.wheels[2]!.omega - locked.wheels[3]!.omega)).toBeLessThan(0.01);
    // open front diff has no locker to engage
    const sim = new VehicleSim(deriveSpec(pickup()), split);
    sim.toggleLock("front");
    expect(sim.frontLock).toBe(false);
  });

  it("T7 final drive changes acceleration and top speed", () => {
    const short = withParts(pickup(), {}, { finalDrive: 4.88 });
    const a = buildStats(pickup()), b = buildStats(short);
    // in-gear pull (3rd, manual box, no shifting): shorter final drive multiplies wheel torque
    const pull = (b: Build) => {
      const sim = new VehicleSim(deriveSpec(withParts(b, { transmission: "transmission:hdmanual" })), flatTerrain());
      sim.settings.autoShift = false;
      run(sim, 1); sim.gear = 3; sim.vel.set(0, 0, 20 / 3.6);
      sim.wheels.forEach((w) => (w.omega = 20 / 3.6 / sim.spec.tyre.radius));
      let t = 0;
      for (; t < 20 && sim.speed() < 45 / 3.6; t += PHYS_DT) sim.step(PHYS_DT, go);
      return t;
    };
    expect(pull(short)).toBeLessThan(pull(pickup()) * 0.9);
    expect(b.topSpeed).not.toBeCloseTo(a.topSpeed, 0);
    expect(deriveSpec(short).trans.finalDrive).toBe(4.88);
  });

  it("T8 terrain: sand, mud, gravel and rock behave differently", () => {
    const spec = deriveSpec(pickup());
    const speedOn = (surface: "sand" | "mud" | "gravel" | "rock" | "asphalt") => {
      const sim = new VehicleSim(spec, flatTerrain(surface));
      run(sim, 1); run(sim, 4, go);
      return { v: sim.speed(), slip: sim.wheels.reduce((a, w) => a + Math.abs(w.slip), 0), sink: sim.wheels[0]!.sink };
    };
    const r = { sand: speedOn("sand"), mud: speedOn("mud"), gravel: speedOn("gravel"), rock: speedOn("rock") };
    const vs = Object.values(r).map((x) => x.v.toFixed(1));
    expect(new Set(vs).size).toBe(4);
    expect(r.mud.slip).toBeGreaterThan(r.rock.slip);
    expect(r.sand.sink).toBeGreaterThan(0.02);
    expect(r.rock.sink).toBe(0);
  });

  it("T9 persistence restores the exact configuration", () => {
    const mem = new Map<string, string>();
    const kv = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const d = newSave();
    const b = withParts(pickup(), { suspension: "suspension:coilover", engine: "engine:v8-45td", ecu: "ecu:flash" }, { lift: 3 * IN, compF: 1.4, timing: 3, finalDrive: 4.56, psiF: 18 });
    d.current["ridgeback"] = b;
    d.builds.push({ id: "x", name: "Crawler", build: b, savedAt: 1 });
    writeSave(kv, d);
    expect(mem.has(SAVE_KEY)).toBe(true);
    const back = loadSave(kv);
    expect(back.current["ridgeback"]).toEqual(deriveSpec(b).build);
    expect(back.builds[0]!.build.tune.lift).toBeCloseTo(3 * IN, 6);
    expect(deriveSpec(back.current["ridgeback"]!).mass).toBeCloseTo(deriveSpec(b).mass, 6);
  });

  it("T10 dashboard values come from simulation state", () => {
    const sim = new VehicleSim(deriveSpec(pickup()), flatTerrain());
    run(sim, 1); run(sim, 3, go);
    const t = telemetry(sim);
    expect(t.rpm).toBe(sim.rpm);
    expect(t.boostBar).toBe(sim.engine.boost);
    expect(t.hp).toBeCloseTo((sim.engineTorque * sim.rpm) / 7127, 6);
    expect(t.wheels[0]!.load).toBe(sim.wheels[0]!.load);
    // changing a component changes the live reading
    const tuned = new VehicleSim(deriveSpec(withParts(pickup(), { turbo: "turbo:mid", ecu: "ecu:flash", injectors: "injectors:1000", fuelPump: "fuelPump:dual" }, { boost: 1.8 })), flatTerrain());
    run(tuned, 1); run(tuned, 3, go);
    expect(telemetry(tuned).boostBar).toBeGreaterThan(t.boostBar);
  });
});

describe("subsystems", () => {
  it("bigger brakes stop shorter", () => {
    const dist = (b: Build) => {
      const sim = new VehicleSim(deriveSpec(b), flatTerrain());
      run(sim, 1); run(sim, 5, go);
      const z0 = sim.pos.z;
      for (let t = 0; t < 6 && sim.speed() > 0.5; t += PHYS_DT) sim.step(PHYS_DT, { ...idle, brake: 1 });
      return sim.pos.z - z0;
    };
    const big = withParts(pickup(), { brakeDiscs: "brakeDiscs:slotted", calipers: "calipers:6pot", pads: "pads:perf" });
    expect(dist(big)).toBeLessThan(dist(pickup()));
  });
  it("low tyre pressure helps in sand", () => {
    const v = (psi: number) => {
      const sim = new VehicleSim(deriveSpec(withParts(pickup(), {}, { psiF: psi, psiR: psi })), flatTerrain("sand"));
      run(sim, 1); run(sim, 5, go);
      return sim.speed();
    };
    expect(v(15)).toBeGreaterThan(v(40));
  });
  it("4L multiplies gearing", () => {
    const sim = new VehicleSim(deriveSpec(pickup()), flatTerrain());
    const hi = sim.totalRatio(); sim.setRange("4L");
    expect(sim.totalRatio() / hi).toBeCloseTo(2.72, 2);
  });
  it("roof tent raises the centre of gravity", () => {
    const a = deriveSpec(pickup()), b = deriveSpec(withParts(pickup(), { roofRack: "roofRack:rack", roofTent: "roofTent:tent" }));
    expect(b.cog[1]).toBeGreaterThan(a.cog[1]);
    // tent without rack is rejected
    expect(deriveSpec(withParts(pickup(), { roofTent: "roofTent:tent" })).build.parts.roofTent).toBeUndefined();
  });
  it("simulation mode breaks a weak driveshaft under huge torque, casual does not", () => {
    const b = withParts(stockBuild("marmot"), { engine: "engine:i4-27t", ecu: "ecu:standalone", turbo: "turbo:big", injectors: "injectors:1000", fuelPump: "fuelPump:dual" }, { boost: 2.6 });
    const mk = (damage: boolean) => {
      const sim = new VehicleSim(deriveSpec(b), flatTerrain("rock"));
      sim.settings.damage = damage; sim.setRange("4L");
      run(sim, 1); run(sim, 6, go);
      return sim;
    };
    expect(Math.max(...mk(true).shaftDamage, ...mk(true).wheels.map((w) => w.axleDamage), mk(true).engine.damage)).toBeGreaterThan(0);
    expect(Math.max(...mk(false).shaftDamage)).toBe(0);
  });
});
