import { describe, expect, it } from "vitest";
import { deriveSpec } from "./registry";
import { VehicleSim, PHYS_DT } from "./vehicle";
import type { SurfaceId, Terrain } from "./terrain";

const flat = (surface: SurfaceId): Terrain => ({ height: () => 0, surface: () => surface });
// left wheels on ice-like mud, right wheels on rock: split-mu
const split: Terrain = { height: () => 0, surface: (x) => (x > 0 ? "mud" : "rock") };
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function run(sim: VehicleSim, secs: number, inp = idle) {
  for (let t = 0; t < secs; t += PHYS_DT) sim.step(PHYS_DT, inp);
}

describe("vehicle physics", () => {
  it("settles at rest on four wheels", () => {
    const sim = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0 }), flat("asphalt"));
    run(sim, 4);
    expect(sim.vel.length()).toBeLessThan(0.05);
    expect(sim.wheels.every((w) => w.contact)).toBe(true);
    const total = sim.wheels.reduce((s, w) => s + w.load, 0);
    expect(total / (sim.spec.mass * 9.81)).toBeCloseTo(1, 1);
  });

  it("a 4-inch lift raises the settled chassis and CoG by ~0.1 m", () => {
    const a = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0 }), flat("asphalt"));
    const b = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0.1016 }), flat("asphalt"));
    run(a, 4); run(b, 4);
    expect(b.cgHeight() - a.cgHeight()).toBeGreaterThan(0.09);
    expect(b.cgHeight() - a.cgHeight()).toBeLessThan(0.11);
  });

  it("accelerates faster on asphalt than in sand", () => {
    const go = { ...idle, throttle: 1 };
    const a = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0 }), flat("asphalt"));
    const s = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0 }), flat("sand"));
    run(a, 1); run(s, 1); run(a, 5, go); run(s, 5, go);
    expect(a.speed()).toBeGreaterThan(s.speed() * 1.2);
    expect(a.speed()).toBeGreaterThan(8);
  });

  it("4L multiplies wheel torque by the low-range ratio", () => {
    const sim = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0 }), flat("asphalt"));
    const hi = sim.totalRatio();
    sim.range = "4L";
    expect(sim.totalRatio() / hi).toBeCloseTo(2.72, 2);
  });

  it("rear locker equalises rear wheel speeds on split traction", () => {
    const go = { ...idle, throttle: 1 };
    const mk = (lock: boolean) => {
      const sim = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0 }), split);
      sim.range = "2H"; sim.rearLock = lock;
      run(sim, 1); run(sim, 1.5, go);
      return sim;
    };
    const open = mk(false), locked = mk(true);
    const diff = (s: VehicleSim) => Math.abs(s.wheels[2].omega - s.wheels[3].omega);
    expect(diff(open)).toBeGreaterThan(1);
    expect(diff(locked)).toBeLessThan(0.01);
    expect(locked.speed()).toBeGreaterThan(open.speed());
  });

  it("brakes stop the vehicle", () => {
    const sim = new VehicleSim(deriveSpec({ vehicleId: "ridgeback", lift: 0 }), flat("asphalt"));
    run(sim, 1); run(sim, 4, { ...idle, throttle: 1 });
    const v0 = sim.speed();
    run(sim, 2, { ...idle, brake: 1 });
    // >= ~0.45 g average deceleration from the brake torque
    expect(v0 - sim.speed()).toBeGreaterThan(9);
  });
});
