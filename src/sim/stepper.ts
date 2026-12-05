// Fixed-timestep physics accumulator with substep cap to prevent slow-frame spirals.
export const MAX_SUBSTEPS = 4;
export const MAX_FRAME_DELTA = 0.1;

export interface StepResult {
  acc: number;
  steps: number;
  alpha: number;
  dropped: number;
}

/**
 * Advances a fixed-timestep accumulator by `delta` seconds, running at most
 * `maxSubsteps` calls to `stepFn(dt)` and discarding any excess backlog so
 * slow frames cannot trigger a death spiral. Simulation time and interpolated
 * render time remain monotonically non-decreasing.
 */
export function advanceFixedStep(
  prevAcc: number,
  delta: number,
  dt: number,
  maxSubsteps: number,
  stepFn: (stepDt: number) => void,
  result: StepResult = { acc: 0, steps: 0, alpha: 0, dropped: 0 },
): StepResult {
  const clampedDelta = delta > 0 ? Math.min(delta, MAX_FRAME_DELTA) : 0;
  let acc = Math.max(0, prevAcc) + clampedDelta;
  let steps = 0;
  const limit = Math.max(1, maxSubsteps);

  while (acc >= dt && steps < limit) {
    stepFn(dt);
    acc -= dt;
    steps++;
  }

  let dropped = 0;
  if (steps === limit && acc >= dt) {
    dropped = acc;
    acc = 0;
  }

  result.acc = acc;
  result.steps = steps;
  result.alpha = acc / dt;
  result.dropped = dropped;
  return result;
}
