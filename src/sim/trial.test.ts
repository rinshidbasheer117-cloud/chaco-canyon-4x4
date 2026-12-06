import { describe, expect, it } from "vitest";
import { grantTrialCredits, loadSave, newSave, writeSave } from "./save";
import { deriveSpec, stockBuild } from "./build";
import { flatTerrain } from "./analysis";
import { PHYS_DT, VehicleSim } from "./vehicle";

const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };

describe("trial credits", () => {
  it("adds exactly 10,000,000 cr to existing progress", () => {
    const old = { ...newSave(), credits: 42000, discovered: ["summit"] };
    const granted = grantTrialCredits(old);
    expect(granted.credits).toBe(10_042_000);
    expect(granted.discovered).toEqual(["summit"]);
    expect(granted.ownedVehicles).toEqual(old.ownedVehicles);
  });
  it("does not refill spent credits after a reload", () => {
    const data = new Map<string, string>();
    const kv = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
    };
    const granted = grantTrialCredits(newSave());
    writeSave(kv, { ...granted, credits: granted.credits - 80000 });
    expect(grantTrialCredits(loadSave(kv)).credits).toBe(9_980_000);
  });
});

describe("gravity and collisions", () => {
  it("accelerates an airborne chassis downward at Earth gravity", () => {
    const sim = new VehicleSim(deriveSpec(stockBuild("ridgeback")), flatTerrain());
    sim.pos.y = 30;
    sim.step(PHYS_DT, idle);
    expect(sim.vel.y).toBeCloseTo(-9.81 * PHYS_DT, 8);
    expect(sim.pos.y).toBeLessThan(30);
    expect(sim.wheels.every((w) => !w.contact)).toBe(true);
  });
  it("resists a hull strike and exposes an impact even with damage disabled", () => {
    const sim = new VehicleSim(deriveSpec(stockBuild("ridgeback")), flatTerrain());
    sim.pos.y = 0.15;
    sim.vel.set(0, -5, 12);
    sim.step(PHYS_DT, idle);
    expect(sim.vel.y).toBeGreaterThan(-5);
    expect(sim.impact).toBeGreaterThan(4);
    expect(sim.vel.z).toBeLessThan(12);
    expect(sim.engine.damage).toBe(0);
  });
  it("lands from a drop without falling through the terrain", () => {
    const sim = new VehicleSim(deriveSpec(stockBuild("ridgeback")), flatTerrain());
    sim.pos.y = 5;
    let minHeight = Infinity;
    for (let i = 0; i < 120 * 5; i++) {
      sim.step(PHYS_DT, idle);
      minHeight = Math.min(minHeight, sim.pos.y);
    }
    expect(minHeight).toBeGreaterThan(0);
    expect(sim.wheels.every((w) => w.contact)).toBe(true);
    expect(Math.abs(sim.vel.y)).toBeLessThan(0.1);
  });
});
