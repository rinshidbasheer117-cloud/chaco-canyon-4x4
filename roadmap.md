# Roadmap
- [x] Phase 1 – sim architecture, registry, design system
- [x] Phase 2 – 4-wheel raycast physics, drivetrain, 2H/4H/4L, lockers, brakes, test pad
- [x] Phase 3 – suspension parts + tuning, tyres/wheels/pressure
- [x] Phase 4 – engines, swaps, tuning parts, compatibility
- [x] Phase 5 – gearbox types, ratios, final drive, LSD, drivetrain strength
- [x] Phase 6 – garage (7 vehicles), workshop, 3D inspection, exterior parts
- [x] Phase 7 – world: water, boulders, day/night, weather, dust, mud
- [x] Phase 8 – full dashboard, 6 cameras, damage, saved builds, touch controls
- [x] Phase 9 – optimization + full acceptance tests (10 tests from brief)

## Realism & Performance Upgrade
- [x] Upgrade Phase 0 – Audit and baseline plan
- [x] Upgrade Phase 1 – Smoothness foundation (perf overlay, reusable camera maths, substep cap, baked height cache with exact surface IDs, garage frameloop pause, cached vehicle materials, graphics presets + adaptive DPR)
- [x] Upgrade Phase 2 – Graphics & world realism: textured terrain, animated water, clouds, stable shadows, real headlights; desktop/mobile and nighttime rendering checked
- [ ] Upgrade Phase 3 – Full vehicle redesign (awaiting approval; small mirrors/handles and paint improvements completed with Phase 2)
- [ ] Upgrade Phase 4 – SUPRA-Tex vehicle/component integration (requested; awaiting a supplied SUPRA-Tex GLB to validate and mount without replacing vehicle physics)
- [ ] Upgrade Phase 5 – Optional procedural WebAudio & dynamic camera (awaiting approval)

## Trial request
- [x] Add a one-time 10,000,000 cr bonus without resetting saved builds or refilling on reload (purchase and reload verified)
- [x] Verify gravity, landing collisions and impact effects; correct collision friction and prevent negative tyre grip under extreme landing loads (26 tests passed)
- [x] Check available 3D visualization connections and verify desktop/mobile rendering (no suitable connected app available; graphics implemented directly)
- [ ] Real-device graphics, frame rate and driving feel (requires the user's GPU/device; press P in the preview to check performance)

## SUPRA-Tex request
- [x] Check upstream requirements and license: Linux/NVIDIA/CUDA 12.4 generation; original code/completion weights MIT, image material adapter subject to non-commercial Qwen Research License.
- [x] Check hosted demo: Hugging Face Space is running with per-user OAuth/ZeroGPU operations; no generation performed and no model incorporated.
- [ ] Generate or receive an appropriate textured vehicle/component GLB (blocked: no NVIDIA GPU in this sandbox; user upload requested, or an authorized external generation service is needed).
- [ ] Validate asset licensing, geometry budget, scale and component separation, then integrate and verify rendering without changing the simulation (blocked by the preceding asset).

References: https://github.com/Supra-3D/SUPRA-Tex#installation · https://github.com/Supra-3D/SUPRA-Tex#license · https://huggingface.co/spaces/UniLat3D/Supra-Tex
