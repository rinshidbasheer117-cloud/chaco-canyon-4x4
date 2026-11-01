# Chaco Canyon – Extreme 4x4 Simulator: Audit & Plan

## Phase 1 audit result
This project is a blank starter template. None of the claimed features exist here (no 3D scene, physics, vehicles, terrain, cameras, HUD, winch, 4WD/diff locks). Nothing to preserve — everything is built new. If the original Chaco Canyon game lives in another Lovable project, I can pull code from it instead; say so before approval.

## Honest scope limits (browser game)
- Physics is a custom raycast-vehicle model on Rapier rigid bodies: real per-wheel suspension, tyre slip, drivetrain, diffs. Not a full multibody suspension/tyre-carcass sim.
- Tyre deformation = load-based sidewall squish + contact patch approximation. Terrain deformation = wheel sinkage + visual ruts, not true soil deformation.
- Vehicles use CC0 low-poly models (Kenney/Quaternius) or procedural bodies; exterior parts are procedural meshes attached to the real chassis.
- Open world = heightfield terrain chunks (~2–4 km²), not a streamed AAA map.
- The sandbox has no GPU: I verify logic with unit tests + scripted sim runs and screenshots; feel/FPS you check on your device.
- Saving uses browser storage (persists across refresh on the same device). Cross-device saves would need Lovable Cloud accounts — optional later.

## Architecture (pure TypeScript sim, React/three only draws)
```text
sim/
  registry/      components.ts, vehicles.ts (data-only definitions + compatibility)
  config/        VehicleCustomization: build -> derived VehicleSpec (mass, CoG, inertia, curves)
  engine/        EngineSystem + EngineTuningSystem (airflow/fuel/ignition limits -> torque curve)
  drivetrain/    TransmissionSystem, DifferentialSystem (open/LSD/locker), transfer case
  wheels/        WheelPhysics, TyreSystem (slip/friction/pressure), SuspensionSystem, BrakeSystem
  terrain/       TerrainPhysics (surface table: grip, rolling resistance, sinkage)
  damage/        VehicleDamage (heat, failures; casual/simulation modes)
  VehiclePhysics + VehicleController (fixed 120 Hz step, render interpolation)
game/  Scene, CameraController (6 cams), HUDController, Garage/Workshop UI
save/  VehicleSaveSystem (versioned builds)
```
Every component exposes mass, offsets and physical params; the derived spec is recomputed on every install/tune. Rendering reads chassis/wheel transforms from the sim — lift moves the chassis mounting points, never scales the model.

## Phases (each: build -> run -> unit tests + sim test -> screenshot -> report)
1. Design system, Rapier + R3F setup, sim skeleton, component registry.
2. Vehicle controller: 4 raycast wheels, suspension, tyre friction, weight transfer, steering, brakes, rollover recovery; test terrain.
3. Suspension (9 types, front/rear tuning, lift 0/2/4/6") and tyres/wheels (size, pressure, compound) — Acceptance tests 1, 2.
4. Engines (6 types, own curves/mass) + 17 tuning parts with airflow/fuel/ignition limits — tests 3, 4, 5.
5. Gearbox types, ratios, final drive, 2H/4H/4L, diffs/lockers, driveshaft strength — tests 6, 7.
6. Garage (7 vehicles, one per category, distinct specs), workshop with 3D inspection, part select, compare, cost, install animation; exteriors with mass.
7. Open world: canyon terrain, dunes, mud, rock gardens, water, surfaces, day/night, weather, dust, mud buildup — test 8.
8. HUD/dashboard from live sim, 6 cameras with settings, damage, multi-build saving — tests 9, 10.
9. Optimization (instancing, chunk LOD, culling), full acceptance test suite.

Visual direction: dark graphite/metal UI, lime accent, engineering-style gauges.

This is a large build that runs over many turns and uses a lot of credits. After approval I start with Phases 1–2 and report back.
