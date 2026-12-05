// Lightweight in-game performance overlay reading from a shared mutable telemetry buffer.
// Updates its UI at 4 Hz so displaying metrics never triggers per-frame React re-renders.
import { useEffect, useState } from "react";
import type { GraphicsPreset } from "@/sim/save";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export interface PerfMetrics {
  fps: number;
  frameAvgMs: number;
  frameP95Ms: number;
  physicsMs: number;
  substeps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  heapMb: number | null;
  preset: GraphicsPreset;
  dpr: number;
  terrainChunksReady: number;
  terrainChunksTotal: number;
  bakedTiles: number;
}

const RING_SIZE = 120;

export interface PerfTracker {
  frameTimes: Float32Array;
  sortedScratch: Float32Array;
  idx: number;
  count: number;
  lastFrameTs: number;
  metrics: PerfMetrics;
}

export function createPerfTracker(preset: GraphicsPreset, dpr: number): PerfTracker {
  return {
    frameTimes: new Float32Array(RING_SIZE),
    sortedScratch: new Float32Array(RING_SIZE),
    idx: 0,
    count: 0,
    lastFrameTs: 0,
    metrics: {
      fps: 0,
      frameAvgMs: 0,
      frameP95Ms: 0,
      physicsMs: 0,
      substeps: 0,
      drawCalls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      heapMb: null,
      preset,
      dpr,
      terrainChunksReady: 0,
      terrainChunksTotal: 36,
      bakedTiles: 0,
    },
  };
}

/** Zero-allocation per-frame metrics update called from the main R3F stepper. */
export function recordPerfSample(
  tracker: PerfTracker,
  nowMs: number,
  physicsMs: number,
  substeps: number,
  drawCalls: number,
  triangles: number,
  geometries: number,
  textures: number,
  preset: GraphicsPreset,
  dpr: number,
  bakedTiles: number,
) {
  if (!document.hidden && tracker.lastFrameTs > 0) {
    const dtMs = nowMs - tracker.lastFrameTs;
    if (dtMs > 0 && dtMs < 1000) {
      tracker.frameTimes[tracker.idx] = dtMs;
      tracker.idx = (tracker.idx + 1) % RING_SIZE;
      if (tracker.count < RING_SIZE) tracker.count++;
    }
  }
  tracker.lastFrameTs = nowMs;

  const m = tracker.metrics;
  m.physicsMs = physicsMs;
  m.substeps = substeps;
  m.drawCalls = drawCalls;
  m.triangles = triangles;
  m.geometries = geometries;
  m.textures = textures;
  m.preset = preset;
  m.dpr = dpr;
  m.bakedTiles = bakedTiles;
}

function computeSummary(tracker: PerfTracker): PerfMetrics {
  const n = tracker.count;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = tracker.frameTimes[i] ?? 0;
    tracker.sortedScratch[i] = v;
    sum += v;
  }
  let avg = 0;
  let p95 = 0;
  if (n > 0) {
    avg = sum / n;
    const slice = tracker.sortedScratch.subarray(0, n);
    slice.sort();
    p95 = slice[Math.min(n - 1, Math.floor(n * 0.95))] ?? avg;
  }
  const perfWithMem = performance as Performance & { memory?: { usedJSHeapSize: number } };
  const heapMb = perfWithMem.memory ? perfWithMem.memory.usedJSHeapSize / (1024 * 1024) : null;
  const m = tracker.metrics;
  m.frameAvgMs = avg;
  m.frameP95Ms = p95;
  m.fps = avg > 0 ? 1000 / avg : 0;
  m.heapMb = heapMb;
  return { ...m };
}

export function PerfOverlay({
  trackerRef,
  visible,
  onClose,
}: {
  trackerRef: React.MutableRefObject<PerfTracker>;
  visible: boolean;
  onClose: () => void;
}) {
  const [snap, setSnap] = useState<PerfMetrics>(() => ({ ...trackerRef.current.metrics }));

  useEffect(() => {
    const update = () => {
      const summary = computeSummary(trackerRef.current);
      (window as Window & { __perf?: PerfMetrics }).__perf = summary;
      if (visible) setSnap(summary);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [trackerRef, visible]);

  if (!visible) return null;

  return (
    <div className="hud-panel pointer-events-auto absolute left-2 top-16 z-20 w-60 p-2.5 hud-value text-[0.68rem] leading-4 text-foreground max-sm:top-auto max-sm:bottom-2">
      <div className="mb-1 flex items-center justify-between border-b border-border pb-1">
        <span className="hud-label text-primary">PERF MONITOR (P)</span>
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5"
          aria-label="Close performance monitor"
          title="Close performance monitor"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
        <span className="text-muted-foreground">FPS</span>
        <span className="text-right font-semibold text-primary">{snap.fps.toFixed(1)}</span>
        <span className="text-muted-foreground">Frame avg / p95</span>
        <span className="text-right">
          {snap.frameAvgMs.toFixed(1)} / {snap.frameP95Ms.toFixed(1)} ms
        </span>
        <span className="text-muted-foreground">Physics / steps</span>
        <span className="text-right">
          {snap.physicsMs.toFixed(2)} ms · {snap.substeps}×
        </span>
        <span className="text-muted-foreground">Draw calls</span>
        <span className="text-right">{snap.drawCalls}</span>
        <span className="text-muted-foreground">Triangles</span>
        <span className="text-right">{snap.triangles.toLocaleString()}</span>
        <span className="text-muted-foreground">Geo / Textures</span>
        <span className="text-right">
          {snap.geometries} / {snap.textures}
        </span>
        <span className="text-muted-foreground">Preset · DPR</span>
        <span className="text-right uppercase">
          {snap.preset} · {snap.dpr.toFixed(2)}
        </span>
        <span className="text-muted-foreground">Chunks · Tiles</span>
        <span className="text-right">
          {snap.terrainChunksReady}/{snap.terrainChunksTotal} · {snap.bakedTiles}
        </span>
        {snap.heapMb !== null && (
          <>
            <span className="text-muted-foreground">JS Heap</span>
            <span className="text-right">{snap.heapMb.toFixed(1)} MB</span>
          </>
        )}
      </div>
    </div>
  );
}
