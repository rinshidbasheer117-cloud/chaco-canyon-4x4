<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture
- Simulation lives in `src/sim/` as plain TypeScript (three's math classes allowed, no React/rendering) so physics is unit-testable; `src/game/` only draws sim state.
- Vehicles (`src/sim/vehicles.ts`), engines (`src/sim/engine.ts`) and components (`src/sim/parts.ts`) are data-only registries; `deriveSpec(build)` in `src/sim/build.ts` is the single place that turns a build into physical values — never hardcode vehicle numbers elsewhere.
- Physics steps at fixed `PHYS_DT` (120 Hz) with render interpolation; differential locks are wheel-speed constraints, open diffs split torque equally.
- Every new mechanic gets a test in `src/sim/*.test.ts` asserting a physical outcome.
- Runtime height queries use lazy-baked tiles with exact fallback on curved cells; rendering reuses warm tiles without baking cold ones, and surface IDs remain analytic to avoid friction changes at narrow boundaries.
- Fixed-step physics uses `advanceFixedStep` (`src/sim/stepper.ts`) capped at `MAX_SUBSTEPS = 4` per frame to prevent slow-frame spirals; `src/game/quality.ts` is the single source of truth for graphics presets and adaptive DPR.
- Rendering-only surface textures, grass, clouds and birds live in `src/game/WorldDetail.tsx`; they must not affect terrain collision heights or friction.
- Trial grants use a persisted save marker and a pure grant function so reloads preserve spending and never duplicate the bonus.
- Hull impacts expose a decaying speed signal to rendering; cosmetic impact particles must never apply forces.
