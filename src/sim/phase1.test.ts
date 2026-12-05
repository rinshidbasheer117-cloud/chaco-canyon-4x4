import { describe, expect, it } from "vitest";
import { canyonTerrain } from "./terrain";
import { createBakedTerrain } from "./terrain-grid";
import { advanceFixedStep, MAX_SUBSTEPS } from "./stepper";
import { DEFAULT_SETTINGS, loadSave, SAVE_KEY, type KV } from "./save";
import { PHYS_DT } from "./vehicle";

describe("Phase 1 — Smoothness foundation", () => {
  it("baked terrain matches analytic terrain within <= 1 cm and identical surface IDs", () => {
    const baked = createBakedTerrain();
    const samples: [number, number][] = [];

    // Slot canyon corridor (steep walls + sand floor)
    for (let i = 0; i < 600; i++) {
      const x = -295 + (i / 600) * 200;
      const z = 230 + 22 * Math.sin(x / 35) + ((i % 25) - 12) * 0.7;
      samples.push([x, z]);
    }
    // Rock garden boulders
    for (let i = 0; i < 600; i++) {
      const x = 35 + (i / 600) * 45;
      const z = -34 + ((i % 60) / 60) * 48;
      samples.push([x, z]);
    }
    // Pad, test strips, river, hill climb
    for (let i = 0; i < 800; i++) {
      const x = -28 + (i / 800) * 56;
      const z = -85 + ((i % 160) / 160) * 310;
      samples.push([x, z]);
    }
    // Dunes, ponds, mesas across full world
    for (let i = 0; i < 1000; i++) {
      const x = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 430;
      const z = ((Math.sin(i * 78.233) * 12345.678) % 1) * 430;
      samples.push([x, z]);
    }

    let maxErr = 0;
    let surfaceMismatches = 0;
    for (const [x, z] of samples) {
      const exactH = canyonTerrain.height(x, z);
      const bakedH = baked.height(x, z);
      const err = Math.abs(bakedH - exactH);
      if (err > maxErr) maxErr = err;
      if (baked.surface(x, z) !== canyonTerrain.surface(x, z)) surfaceMismatches++;
    }

    expect(maxErr).toBeLessThanOrEqual(0.01);
    expect(surfaceMismatches).toBe(0);
  }, 60000);

  it("substep cap never exceeds maxSubsteps, never moves sim or render time backwards, and never double-steps", () => {
    let acc = 0;
    let simTime = 0;
    let prevRenderTime = -PHYS_DT;
    const deltas = [0.004, 0.008, 0.016, 0.05, 0.25, 0.002, 0.12, 0.001, 0.016, 0.033, 0, -0.05];

    for (const d of deltas) {
      const simBefore = simTime;
      const res = advanceFixedStep(acc, d, PHYS_DT, MAX_SUBSTEPS, (stepDt) => {
        expect(stepDt).toBe(PHYS_DT);
        simTime += stepDt;
      });
      acc = res.acc;

      expect(res.steps).toBeLessThanOrEqual(MAX_SUBSTEPS);
      expect(res.steps).toBeGreaterThanOrEqual(0);
      expect(simTime).toBeGreaterThanOrEqual(simBefore);
      expect(simTime - simBefore).toBeCloseTo(res.steps * PHYS_DT, 10);
      expect(res.alpha).toBeGreaterThanOrEqual(0);
      expect(res.alpha).toBeLessThan(1);

      const renderTime = simTime - PHYS_DT + res.alpha * PHYS_DT;
      expect(renderTime).toBeGreaterThanOrEqual(prevRenderTime - 1e-12);
      prevRenderTime = renderTime;
    }

    // Specifically verify a massive hitch (0.2s) caps at MAX_SUBSTEPS and drops remainder
    let hitchSteps = 0;
    const hitch = advanceFixedStep(0, 0.2, PHYS_DT, MAX_SUBSTEPS, () => {
      hitchSteps++;
    });
    expect(hitchSteps).toBe(MAX_SUBSTEPS);
    expect(hitch.steps).toBe(MAX_SUBSTEPS);
    expect(hitch.acc).toBe(0);
    expect(hitch.dropped).toBeGreaterThan(0);
  });

  it("preserves save v1 compatibility when loading older saves without graphics settings", () => {
    const legacySave = JSON.stringify({
      v: 1,
      credits: 42000,
      ownedParts: [],
      ownedVehicles: ["ridgeback"],
      active: "ridgeback",
      current: {},
      builds: [],
      discovered: ["garden"],
      settings: {
        damage: true,
        autoShift: false,
        camDistance: 1.2,
        camHeight: 1.0,
        fov: 70,
        sensitivity: 1.1,
        timeOfDay: 14,
        timeSpeed: 2,
        weather: "dust",
        autoWeather: false,
      },
    });
    const memKv: KV = {
      getItem: (k) => (k === SAVE_KEY ? legacySave : null),
      setItem: () => {},
    };
    const loaded = loadSave(memKv);
    expect(loaded.credits).toBe(42000);
    expect(loaded.settings.damage).toBe(true);
    expect(loaded.settings.fov).toBe(70);
    expect(loaded.settings.graphicsPreset).toBe(DEFAULT_SETTINGS.graphicsPreset);
    expect(loaded.settings.resolutionScale).toBe(DEFAULT_SETTINGS.resolutionScale);
    expect(loaded.settings.adaptiveResolution).toBe(DEFAULT_SETTINGS.adaptiveResolution);
    expect(loaded.settings.showPerfOverlay).toBe(DEFAULT_SETTINGS.showPerfOverlay);
  });
});
