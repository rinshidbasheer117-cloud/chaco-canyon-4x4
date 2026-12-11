import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { deriveSpec, stockBuild } from "./build";
import { flatTerrain } from "./analysis";
import { DAMPER_KNEE, PHYS_DT, VehicleSim, damperForce, telemetry } from "./vehicle";

describe("compliant suspension", () => {
  it("blows off at high shaft speed instead of hydraulic-locking", () => {
    const c = 3400;
    expect(damperForce(c, 0.2)).toBeCloseTo(c * 0.2);
    // 3 m/s rock hit: linear would be 10,200 N; digressive stays well under half
    expect(damperForce(c, 3)).toBeLessThan(c * 3 * 0.5);
    expect(damperForce(c, -3)).toBe(-damperForce(c, 3));
    expect(damperForce(c, DAMPER_KNEE + 1)).toBeGreaterThan(damperForce(c, DAMPER_KNEE));
  });
  it("rebound is stiffer than compression", () => {
    const s = deriveSpec(stockBuild("ridgeback"));
    expect(s.cRebF).toBeGreaterThan(s.cCompF * 1.8);
  });
  it("reports pitch and roll from chassis attitude", () => {
    const sim = new VehicleSim(deriveSpec(stockBuild("ridgeback")), flatTerrain());
    sim.q.copy(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (-20 * Math.PI) / 180));
    const t = telemetry(sim);
    expect(t.pitchDeg).toBeCloseTo(20, 0);
    expect(Math.abs(t.rollDeg)).toBeLessThan(0.5);
    expect(PHYS_DT).toBeGreaterThan(0);
  });
});
