# Chaco Canyon 4x4

PROJECT: CHACO CANYON – EXTREME 4X4 OFF-ROAD SIMULATOR



1. CORE OBJECTIVE



Transform the existing Chaco Canyon 3D game into a comprehensive, free-roam, open-world 4x4 off-road driving simulator.



This must be a genuinely functional vehicle simulation and customization experience, not a visual prototype or collection of UI mockups.



The player must be able to:



- Freely explore a large open-world off-road environment.

- Drive different categories of 4x4 vehicles.

- Purchase, select, modify and customize vehicles.

- Replace individual mechanical components.

- Tune engine, suspension, drivetrain, transmission and other systems.

- Experience physically and mechanically meaningful changes after every modification.



The most important requirement:



EVERY INSTALLED COMPONENT MUST HAVE A REAL EFFECT ON THE VEHICLE'S PHYSICS, PERFORMANCE, APPEARANCE OR MECHANICAL BEHAVIOUR.



Never implement a modification that only changes a displayed statistic without affecting the underlying simulation.



2. PRESERVE AND AUDIT THE EXISTING PROJECT



Before making changes:



1. Inspect the existing Chaco Canyon project and its entire codebase.

2. Identify the current rendering engine, physics engine, vehicle architecture, terrain system, camera system and UI components.

3. Identify existing working features and preserve them.

4. Do not unnecessarily replace working systems.

5. Identify missing or simulated-only functionality.

6. Establish a modular architecture that allows new vehicles, components and terrain to be added later.



The existing project already claims to contain:



- 4WD High and Low range.

- Differential locking.

- Independent wheel suspension.

- Steering, braking and throttle.

- Winch mechanics.

- Canyon terrain and rock formations.

- Chase, cockpit and drone cameras.

- Dashboard and vehicle HUD.



Verify that these features genuinely work before assuming they are complete.



3. VEHICLE SELECTION SYSTEM



Create a garage with multiple selectable 4x4 vehicles.



Include different vehicle categories:



- 4x4 pickup trucks.

- Full-size off-road SUVs.

- Compact off-road SUVs.

- Rock crawlers.

- Dedicated off-road buggies.

- Heavy-duty expedition vehicles.

- Classic 4x4 vehicles.



Each vehicle must have its own:



- 3D model.

- Chassis dimensions.

- Mass and weight distribution.

- Engine configuration.

- Transmission.

- Suspension geometry.

- Wheelbase and track width.

- Tyre configuration.

- Drivetrain.

- Centre of gravity.

- Performance characteristics.



Vehicles must not simply be copies with different appearances.



Use a modular vehicle definition system so additional vehicles can be introduced without rewriting the physics engine.



4. ADVANCED VEHICLE CUSTOMIZATION



Create a comprehensive workshop where players can inspect, modify, replace and tune individual vehicle components.



A. Suspension system



This is one of the highest priorities.



Allow players to replace and configure:



- Stock suspension.

- Heavy-duty suspension.

- Off-road suspension.

- Long-travel suspension.

- Coilovers.

- Leaf springs.

- Air suspension.

- Adjustable shocks.

- Progressive springs.



Adjustable parameters:



- Lift height.

- Spring stiffness.

- Damping.

- Rebound.

- Compression.

- Suspension travel.

- Preload.

- Ride height.

- Front and rear suspension settings independently.



FUNCTIONAL REQUIREMENT:



If the player installs a suspension lift kit, the actual chassis and body must rise relative to the wheels.



For example:



- Stock: 0 inches lift.

- Upgrade: 2 inches.

- Upgrade: 4 inches.

- Upgrade: 6 inches.



The game must physically reposition the chassis, recalculate suspension geometry, adjust wheel positions and update the centre of gravity.



Do not simply scale the vehicle model vertically.



Suspension travel, wheel articulation and handling must change according to the installed components.



B. Tyres and wheels



Allow complete wheel customization.



Tyre parameters:



- Tyre diameter.

- Tyre width.

- Sidewall height.

- Tread pattern.

- Tyre compound.

- Tyre pressure.

- Off-road, mud, sand, rock and all-terrain configurations.



Wheel parameters:



- Rim diameter.

- Rim width.

- Offset.

- Backspacing.

- Material.

- Design.



FUNCTIONAL REQUIREMENT:



Changing tyre size must affect:



- Actual wheel dimensions.

- Ground clearance.

- Speedometer calibration.

- Effective gearing.

- Rotational inertia.

- Acceleration.

- Braking.

- Grip and traction.

- Suspension clearance.



Implement tyre deformation or a suitable approximation if supported by the physics engine.



Allow tyre pressure adjustments. Lower pressure should improve flotation and grip in appropriate terrain while increasing rolling resistance and heat or damage risk where simulated.



C. Engine replacement and upgrades



Create a complete engine customization system.



Allow different engine configurations:



- Naturally aspirated petrol.

- Turbocharged petrol.

- Supercharged petrol.

- Turbo diesel.

- High-torque diesel.

- Performance engine swaps.



Each engine must have its own actual performance characteristics.



Parameters:



- Horsepower.

- Torque.

- RPM limit.

- Idle RPM.

- Torque curve.

- Power curve.

- Engine mass.

- Fuel consumption.

- Turbo boost.

- Engine braking.



Engine swaps must physically change engine mass and affect vehicle weight distribution.



The new engine must provide its own torque and RPM curves rather than just increasing a horsepower display.



D. Engine tuning components



Allow individual upgrades and tuning:



- ECU.

- Spark plugs.

- Ignition coils.

- Fuel injectors.

- Fuel pump.

- Intake manifold.

- Cold air intake.

- Throttle body.

- Exhaust manifold.

- Performance exhaust.

- Turbocharger.

- Intercooler.

- Supercharger.

- Camshaft.

- Pistons.

- Crankshaft.

- Cylinder head.



FUNCTIONAL REQUIREMENT:



Every component must influence the engine model.



Examples:



ECU:



- Fuel mapping.

- Ignition timing.

- Boost targets.

- RPM limiter.

- Throttle response.



Spark plugs:



- Ignition reliability.

- Suitable heat range.

- Misfire behaviour under inappropriate configurations.



Turbocharger:



- Boost pressure.

- Turbo lag.

- Airflow.

- Torque delivery.



Injectors:



- Maximum fuel flow.

- Fuel delivery limits.



Intercooler:



- Intake air temperature.

- Heat-related power loss.



Exhaust:



- Exhaust flow restrictions.

- Engine efficiency.



Upgraded components must work together as a system.



A powerful turbo with inadequate fuel delivery must not magically produce its advertised maximum power.



Implement compatibility checks and realistic upgrade limitations.



E. Transmission and drivetrain



Allow customization of:



- Manual transmission.

- Automatic transmission.

- Sequential transmission.

- Gear ratios.

- Final drive ratio.

- Transfer case.

- 2WD / 4WD High / 4WD Low.

- Centre differential.

- Front differential.

- Rear differential.

- Open differential.

- Limited-slip differential.

- Electronic locking differential.

- Mechanical locking differential.

- Heavy-duty driveshafts.

- Axles and CV joints.



FUNCTIONAL REQUIREMENT:



Gear ratios must affect wheel torque and vehicle speed.



Differential configurations must change how torque is distributed between wheels.



Differential locks must physically influence wheel behaviour and traction.



4WD Low must provide appropriate gear reduction and low-speed torque multiplication.



Stronger drivetrain components must increase torque capacity and resistance to mechanical failure.



F. Braking system



Allow upgrades to:



- Brake discs.

- Brake calipers.

- Brake pads.

- Brake lines.

- Master cylinder.

- ABS configuration.

- Handbrake.



Braking performance must be calculated using the installed components and vehicle mass.



G. Exterior customization



Include:



- Front and rear bumpers.

- Bull bars.

- Winches.

- Snorkels.

- Roof racks.

- Roof tents.

- Rock sliders.

- Fender flares.

- Skid plates.

- Auxiliary lights.

- LED light bars.

- Spare tyre carriers.

- Recovery equipment.

- Mud flaps.



All installed components must appear on the actual vehicle model.



Where appropriate, their mass and dimensions should affect vehicle weight and handling.



5. LIVE VEHICLE INSPECTION SYSTEM



Create a 3D vehicle inspection interface.



The player should be able to:



- Rotate the vehicle.

- Zoom in and out.

- Inspect the underside.

- Open the hood.

- Inspect engine components.

- Inspect suspension.

- Inspect wheels and drivetrain.

- Select individual components.

- Remove and install parts.



When a component is selected, show its current specifications and available replacements.



Include a before-and-after comparison.



Display:



- Current component.

- Replacement component.

- Weight difference.

- Performance difference.

- Compatibility.

- Installation cost.



Where possible, show the actual installation and removal process using 3D animations.



6. ADVANCED VEHICLE PHYSICS



Implement a proper physics-based vehicle simulation.



Use the existing physics engine if it is suitable. Otherwise, evaluate an appropriate rigid-body physics solution such as Rapier.



The vehicle physics must include:



- Four independently simulated wheels.

- Suspension compression and rebound.

- Wheel contact and raycasting.

- Weight transfer.

- Engine torque delivery.

- Transmission and gear ratios.

- Differential behaviour.

- Tyre friction.

- Rolling resistance.

- Steering geometry.

- Braking forces.

- Vehicle inertia.

- Centre of gravity.

- Wheel spin.

- Traction loss.

- Recovery from rollover.



The simulation must use a fixed physics timestep with appropriate interpolation for rendering.



Avoid unrealistic arcade handling unless the player explicitly selects an arcade driving mode.



Terrain interaction



Different terrain surfaces must have different physical properties:



- Sand.

- Mud.

- Gravel.

- Rock.

- Dirt.

- Asphalt.

- Snow, if included.



Each surface must influence traction, rolling resistance and vehicle behaviour.



For example:



- Sand should produce wheel sinkage or a convincing approximation.

- Mud should reduce traction.

- Rock should provide different grip and wheel articulation challenges.

- Gravel should allow controlled wheel slip.

- Asphalt should provide relatively predictable grip.



Implement terrain deformation or wheel sinkage where technically feasible. If full deformation is too expensive, use a performant approximation.



7. FULLY FUNCTIONAL OPEN WORLD



Preserve and expand the existing Chaco Canyon environment.



Include:



- Large explorable canyon landscapes.

- Rocky mountain trails.

- Steep inclines.

- Descents.

- Sand dunes.

- Mud trails.

- Narrow rock passages.

- Boulder fields.

- Water crossings.

- Natural obstacles.

- Off-road exploration routes.

- Hidden exploration areas.



The player must be able to drive freely without being forced through missions.



Add a dynamic environment:



- Day and night cycle.

- Weather changes.

- Dust effects.

- Vehicle mud accumulation.

- Water interaction.

- Dynamic shadows.

- Environmental lighting.



Optimize terrain rendering using level of detail, instancing, culling and streaming where appropriate.



8. DRIVING EXPERIENCE AND CAMERA SYSTEM



Include:



1. Third-person chase camera.

2. Close chase camera.

3. Cockpit camera.

4. Bonnet camera.

5. Wheel-level camera.

6. Drone camera.



Camera movement must be smooth and adjustable.



Include:



- Camera distance.

- Camera height.

- Field of view.

- Camera sensitivity.

- Look-around controls.



Cockpit view should include a functional dashboard with live vehicle data.



9. REAL-TIME VEHICLE DASHBOARD



Display:



- Speed.

- RPM.

- Current gear.

- Engine temperature.

- Oil temperature.

- Boost pressure.

- Fuel level.

- Coolant temperature.

- Horsepower.

- Torque.

- 2WD / 4WD status.

- Differential lock status.

- Suspension status.

- Tyre pressure.

- Individual wheel slip.



Dashboard values must come from actual simulation data.



When the player changes a component, the displayed values must update automatically.



10. VEHICLE DAMAGE AND MECHANICAL SYSTEMS



Implement optional realistic mechanical damage.



Include:



- Engine overheating.

- Transmission overheating.

- Tyre damage.

- Suspension damage.

- Driveshaft failure.

- Axle damage.

- Engine damage.



Damage must affect vehicle performance.



Allow players to choose between:



- Casual mode: no mechanical damage.

- Simulation mode: mechanical damage enabled.



11. CUSTOMIZATION PROFILES AND SAVING



Allow players to:



- Save multiple vehicle configurations.

- Create different builds.

- Rename builds.

- Compare configurations.

- Revert to stock components.

- Save suspension and engine tuning.

- Load previously saved configurations.



Vehicle configurations must persist after refreshing or restarting the game using an appropriate storage solution.



12. USER INTERFACE AND VISUAL DIRECTION



Use a premium off-road engineering simulator aesthetic.



Visual direction:



- Modern automotive interface.

- Dark graphite and metallic surfaces.

- Subtle orange or lime accents.

- Clear typography.

- Professional engineering-style dashboards.

- Detailed vehicle inspection screens.

- Smooth transitions and responsive controls.



Avoid overcrowded glassmorphism.



The customization workshop should feel like a professional 4x4 performance garage.



Prioritize usability on desktop and mobile where supported.



13. TECHNICAL ARCHITECTURE



Separate the game into modular systems:



- VehicleController.

- VehiclePhysics.

- WheelPhysics.

- SuspensionSystem.

- EngineSystem.

- EngineTuningSystem.

- TransmissionSystem.

- DifferentialSystem.

- TyreSystem.

- BrakeSystem.

- VehicleCustomization.

- VehicleDamage.

- TerrainPhysics.

- CameraController.

- GarageSystem.

- VehicleSaveSystem.

- HUDController.



Use a centralized vehicle configuration and component registry.



Every component should expose its physical properties and compatibility requirements.



The vehicle simulation must recalculate dependent properties whenever components are installed, removed or tuned.



Avoid hardcoded values scattered across multiple files.



Use deterministic calculations where possible and keep physics independent from visual presentation.



14. PERFORMANCE AND OPTIMIZATION



Target a stable 60 FPS on capable desktop hardware.



Prioritize:



- Efficient physics calculations.

- Level of detail.

- Texture optimization.

- Instanced objects.

- Terrain chunking.

- Frustum culling.

- Efficient collision geometry.

- Limited unnecessary real-time calculations.



Ensure that the game remains playable when multiple vehicles and complex terrain are present.



Do not sacrifice physics correctness simply to improve visual effects.



15. DEVELOPMENT RULES — EXTREMELY IMPORTANT



Do not build fake functionality.



Do not create buttons that do nothing.



Do not create upgrade cards that only modify text or statistics.



Do not create sliders that change displayed values without changing the simulation.



Do not simulate engine swaps by changing the vehicle's horsepower label.



Do not simulate suspension lifts by scaling the entire vehicle model.



Do not claim that a system is implemented unless it has actually been tested.



If a requested feature cannot be implemented properly with the current technology, explain the limitation and propose a technically valid solution.



Prioritize functional systems over visual polish.



Build and test the project incrementally.



16. REQUIRED DEVELOPMENT AND VERIFICATION PROCESS



Develop in the following order:



PHASE 1 — Existing project audit and physics architecture.



PHASE 2 — Vehicle controller and independent wheel physics.



PHASE 3 — Suspension, tyre and ride-height customization.



PHASE 4 — Engine, ECU, tuning and engine swaps.



PHASE 5 — Transmission, differential and drivetrain customization.



PHASE 6 — Garage, component installation and 3D inspection.



PHASE 7 — Open-world terrain and environmental interaction.



PHASE 8 — HUD, cameras, damage and saving.



PHASE 9 — Optimization, compatibility and comprehensive testing.



Do not attempt to build everything as one giant unverified code change.



After each phase:



1. Implement the feature.

2. Run the application.

3. Check for runtime errors.

4. Test the actual mechanics.

5. Fix broken behaviour.

6. Report completed features and outstanding limitations.



17. ACCEPTANCE TESTS



The project is not considered complete until these tests pass:



TEST 1: Suspension lift

Install a 4-inch lift kit. Verify that the chassis physically rises, suspension geometry updates and the vehicle's centre of gravity changes.



TEST 2: Tyre replacement

Replace standard tyres with larger off-road tyres. Verify that wheel dimensions, ground clearance, effective gearing and handling change.



TEST 3: Engine swap

Replace the stock engine with a higher-torque engine. Verify that engine mass, torque curve, acceleration and weight distribution change.



TEST 4: ECU tuning

Increase boost targets and modify fuel and ignition maps. Verify that engine output changes within the hardware's limits.



TEST 5: Component compatibility

Install a large turbocharger with inadequate fuel injectors. Verify that the engine cannot deliver the turbo's full potential.



TEST 6: Differential locking

Engage the differential lock. Verify that wheel-speed behaviour changes under different traction conditions.



TEST 7: Transmission

Change the final drive ratio. Verify that acceleration and maximum speed change.



TEST 8: Terrain

Drive the same vehicle across sand, mud, gravel and rock. Verify that traction and handling differ.



TEST 9: Persistence

Modify a vehicle, save the build, restart the game and verify that the exact configuration is restored.



TEST 10: Live dashboard

Verify that every displayed vehicle parameter is sourced from the actual simulation rather than manually assigned display values.



FINAL INSTRUCTION



The goal is to create a serious, highly customizable 4x4 off-road simulator where the player has engineering-level control over their vehicle.



The player should be able to build anything from a standard factory 4x4 to an extreme rock crawler or high-performance desert off-road machine.



The game must make the player feel that they are actually building, engineering, tuning and driving their own vehicle.



Functional physics, genuine component interactions, mechanical accuracy and player freedom are the highest priorities.



Start by auditing the existing project. Present the architecture and implementation plan before making major changes. Then develop phase by phase, preserving existing working functionality.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/2eb95d8e-d1f0-46e6-a11c-ab3f63c9bd9f).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
