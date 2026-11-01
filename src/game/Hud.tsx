import { VEHICLES, type Build, type Range } from "@/sim/registry";
import { SURFACES, type SurfaceId } from "@/sim/terrain";

export interface HudData {
  speedKmh: number;
  rpm: number;
  gear: number;
  range: Range;
  frontLock: boolean;
  rearLock: boolean;
  engineTorque: number;
  redline: number;
  cgHeight: number;
  wheels: { slip: number; comp: number; contact: boolean; surface: SurfaceId; load: number }[];
}

const LIFTS = [0, 2, 4, 6];

export function Hud({ data, cam, build, setBuild }: { data: HudData | null; cam: string; build: Build; setBuild: (b: Build) => void }) {
  const v = VEHICLES.find((x) => x.id === build.vehicleId)!;
  return (
    <>
      <div className="hud-panel absolute left-4 top-4 w-72 p-4">
        <div className="hud-label">Chaco Canyon · Garage</div>
        <select
          className="mt-2 w-full rounded-sm border border-border bg-secondary px-2 py-1 text-lg font-semibold text-foreground"
          value={build.vehicleId}
          onChange={(e) => setBuild({ ...build, vehicleId: e.target.value })}
        >
          {VEHICLES.map((x) => <option key={x.id} value={x.id}>{x.name} — {x.category}</option>)}
        </select>
        <div className="mt-2 hud-value text-xs text-muted-foreground">
          {v.engine.name} · {v.mass} kg · WB {v.wheelbase} m · {(v.tyreRadius * 2 / 0.0254).toFixed(0)}" tyres
        </div>
        <div className="hud-label mt-3">Suspension lift</div>
        <div className="mt-1 flex gap-1">
          {LIFTS.map((inch) => (
            <button key={inch} className="hud-chip flex-1" data-on={Math.round(build.lift / 0.0254) === inch}
              onClick={() => setBuild({ ...build, lift: inch * 0.0254 })}>{inch}"</button>
          ))}
        </div>
        <div className="mt-3 hud-value text-[0.7rem] leading-5 text-muted-foreground">
          W/S throttle·brake/reverse · A/D steer · Space handbrake<br />
          1/2/3 2H·4H·4L · F/L front/rear locker · C camera ({cam}) · R recover
        </div>
      </div>

      {data && (
        <div className="hud-panel absolute bottom-4 right-4 w-[22rem] p-4">
          <div className="flex items-end justify-between">
            <div>
              <div className="hud-label">Speed</div>
              <div className="hud-value text-5xl font-semibold text-foreground">{Math.abs(data.speedKmh).toFixed(0)}<span className="ml-1 text-sm text-muted-foreground">km/h</span></div>
            </div>
            <div className="text-right">
              <div className="hud-label">Gear</div>
              <div className="hud-value text-4xl text-primary">{data.gear === -1 ? "R" : data.gear}</div>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex justify-between"><span className="hud-label">RPM</span><span className="hud-value text-sm">{data.rpm.toFixed(0)}</span></div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-muted">
              <div className="h-full bg-primary" style={{ width: `${Math.min(100, (data.rpm / data.redline) * 100)}%` }} />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1">
            {(["2H", "4H", "4L"] as Range[]).map((r) => <span key={r} className="hud-chip" data-on={data.range === r}>{r}</span>)}
            <span className="hud-chip" data-on={data.frontLock}>F-LOCK</span>
            <span className="hud-chip" data-on={data.rearLock}>R-LOCK</span>
            <span className="hud-chip">{data.engineTorque.toFixed(0)} Nm</span>
            <span className="hud-chip">CoG {data.cgHeight.toFixed(2)} m</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {data.wheels.map((w, i) => (
              <div key={i} className="rounded-sm border border-border p-2">
                <div className="flex justify-between"><span className="hud-label">{["FL", "FR", "RL", "RR"][i]}</span><span className="hud-value text-[0.65rem] text-muted-foreground">{SURFACES[w.surface].name}</span></div>
                <div className="hud-value text-xs">slip {w.contact ? (w.slip * 100).toFixed(0) + "%" : "air"}</div>
                <div className="mt-1 h-1.5 w-full rounded-sm bg-muted"><div className="h-full rounded-sm bg-accent" style={{ width: `${Math.min(100, w.comp * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
