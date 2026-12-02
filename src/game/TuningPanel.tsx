import { IN, tuneLimits, type Build, type VehicleSpec } from "@/sim/build";
import { setTune } from "./store";

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  disabled,
  note,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  disabled?: boolean;
  note?: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <div className={disabled ? "opacity-50" : ""}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="hud-label">{label}</span>
        <span className="hud-value text-xs text-foreground">
          {format ? format(value) : value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <input
        type="range"
        className="mt-1 h-1.5 w-full cursor-pointer accent-primary disabled:cursor-not-allowed"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {note && <div className="text-[0.68rem] text-muted-foreground">{note}</div>}
    </div>
  );
}

export function TuningPanel({ build, spec }: { build: Build; spec: VehicleSpec }) {
  const L = tuneLimits(build);
  const t = build.tune;

  return (
    <div className="space-y-5">
      {/* Suspension */}
      <section className="space-y-2.5 rounded-sm border border-border bg-card/60 p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">Suspension</h3>
          <span className="hud-value text-[0.7rem] text-muted-foreground">
            Travel {(spec.travel * 100).toFixed(0)} cm · CoG {spec.cog[1].toFixed(2)} m
          </span>
        </div>
        <Slider
          label="Suspension lift"
          value={t.lift / IN}
          min={0}
          max={L.lift ? L.lift[1] / IN : 0}
          step={0.5}
          unit='"'
          disabled={!L.lift}
          note={L.lift ? "Raises chassis mounts & CoG physically." : "Install an aftermarket suspension kit to lift."}
          onChange={(v) => setTune({ lift: v * IN })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Slider label="Front spring" value={t.springF} min={0.6} max={1.6} step={0.05} unit="×" disabled={!L.spring} onChange={(v) => setTune({ springF: v })} />
          <Slider label="Rear spring" value={t.springR} min={0.6} max={1.6} step={0.05} unit="×" disabled={!L.spring} onChange={(v) => setTune({ springR: v })} />
          <Slider label="Front comp" value={t.compF} min={0.4} max={2} step={0.05} unit="×" disabled={!L.damping} onChange={(v) => setTune({ compF: v })} />
          <Slider label="Rear comp" value={t.compR} min={0.4} max={2} step={0.05} unit="×" disabled={!L.damping} onChange={(v) => setTune({ compR: v })} />
          <Slider label="Front rebound" value={t.rebF} min={0.4} max={2} step={0.05} unit="×" disabled={!L.damping} onChange={(v) => setTune({ rebF: v })} />
          <Slider label="Rear rebound" value={t.rebR} min={0.4} max={2} step={0.05} unit="×" disabled={!L.damping} onChange={(v) => setTune({ rebR: v })} />
          <Slider label="Front preload" value={t.preloadF * 100} min={0} max={5} step={0.5} unit="cm" disabled={!L.preload} onChange={(v) => setTune({ preloadF: v / 100 })} />
          <Slider label="Rear preload" value={t.preloadR * 100} min={0} max={5} step={0.5} unit="cm" disabled={!L.preload} onChange={(v) => setTune({ preloadR: v / 100 })} />
        </div>
        {!L.damping && <div className="text-[0.68rem] text-muted-foreground">Fit Coilovers, Long-travel or Adjustable shocks to unlock damping & spring tuning.</div>}
      </section>

      {/* Tyres & Wheels */}
      <section className="space-y-2.5 rounded-sm border border-border bg-card/60 p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">Tyres & Wheels</h3>
          <span className="hud-value text-[0.7rem] text-muted-foreground">
            {(spec.wheelMass).toFixed(0)} kg/corner · track {spec.track.toFixed(2)} m
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Slider label="Tyre diameter" value={t.tyreDiameterIn} min={Math.max(26, t.rimIn + 6)} max={44} step={1} unit='"' onChange={(v) => setTune({ tyreDiameterIn: v })} />
          <Slider label="Tyre width" value={t.tyreWidthMm} min={195} max={405} step={10} unit="mm" onChange={(v) => setTune({ tyreWidthMm: v })} />
          <Slider label="Rim diameter" value={t.rimIn} min={15} max={22} step={1} unit='"' onChange={(v) => setTune({ rimIn: v })} />
          <Slider label="Rim width" value={t.rimWidthIn} min={6} max={12} step={0.5} unit='"' onChange={(v) => setTune({ rimWidthIn: v })} />
          <Slider label="Wheel offset" value={t.offsetMm} min={-60} max={50} step={5} unit="mm" note="Negative = wider stance" onChange={(v) => setTune({ offsetMm: v })} />
          <div className="flex flex-col justify-center rounded-sm border border-border bg-secondary/40 px-2 py-1">
            <span className="hud-label">Sidewall / Speedo</span>
            <span className="hud-value text-xs">
              {(spec.tyre.sidewall * 1000).toFixed(0)} mm · {((spec.stockTyreRadius / spec.tyre.radius - 1) * 100).toFixed(0)}% speedo err
            </span>
          </div>
          <Slider label="Front pressure" value={t.psiF} min={4} max={55} step={1} unit="psi" onChange={(v) => setTune({ psiF: v })} />
          <Slider label="Rear pressure" value={t.psiR} min={4} max={55} step={1} unit="psi" onChange={(v) => setTune({ psiR: v })} />
        </div>
        {spec.rub.excess > 0 && (
          <div className="rounded-sm border border-destructive/60 bg-destructive/15 px-2 py-1 text-xs text-destructive">
            Fender rubbing: steering cut to {Math.round(spec.rub.steerMul * 100)}% and travel reduced by {(spec.rub.travelLoss * 100).toFixed(1)} cm. Add lift or fender flares.
          </div>
        )}
        {!spec.tyre.beadlock && (t.psiF < 12 || t.psiR < 12) && (
          <div className="rounded-sm border border-accent/60 bg-accent/15 px-2 py-1 text-xs text-accent">
            Low pressure without beadlocks: risk of debeading on hard side loads in Simulation mode.
          </div>
        )}
      </section>

      {/* Engine & ECU */}
      <section className="space-y-2.5 rounded-sm border border-border bg-card/60 p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">Engine & ECU</h3>
          <span className="hud-value text-[0.7rem] text-muted-foreground">
            Boost cap: {spec.engine.boostTarget.toFixed(2)} bar ({spec.engine.boostLimitedBy})
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Slider
            label="Boost target"
            value={t.boost}
            min={L.boost ? L.boost[0] : 0}
            max={L.boost ? L.boost[1] : 0}
            step={0.05}
            unit="bar"
            disabled={!L.boost}
            note={L.boost ? `Hardware max ${spec.engine.forced.maxBoost.toFixed(1)} bar` : "Needs forced induction + tunable ECU"}
            onChange={(v) => setTune({ boost: v })}
          />
          <Slider
            label="Ignition timing"
            value={t.timing}
            min={L.timing ? L.timing[0] : 0}
            max={L.timing ? L.timing[1] : 0}
            step={0.5}
            unit="°"
            disabled={!L.timing}
            onChange={(v) => setTune({ timing: v })}
          />
          <Slider
            label="Fuel map"
            value={t.fuelMap}
            min={L.fuelMap ? L.fuelMap[0] : 0}
            max={L.fuelMap ? L.fuelMap[1] : 0}
            step={1}
            unit="%"
            disabled={!L.fuelMap}
            onChange={(v) => setTune({ fuelMap: v })}
          />
          <Slider
            label="Rev limiter"
            value={t.revLimit}
            min={L.revLimit ? L.revLimit[0] : spec.engine.def.redlineRpm}
            max={L.revLimit ? L.revLimit[1] : spec.engine.def.redlineRpm}
            step={100}
            unit="rpm"
            disabled={!L.revLimit}
            onChange={(v) => setTune({ revLimit: v })}
          />
        </div>
        {!L.timing && <div className="text-[0.68rem] text-muted-foreground">Install a Piggyback, Flash tune or Standalone ECU to edit engine maps.</div>}
      </section>

      {/* Drivetrain & Brakes */}
      <section className="space-y-2.5 rounded-sm border border-border bg-card/60 p-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">Drivetrain & Brakes</h3>
        <div className="grid grid-cols-2 gap-3">
          <Slider label="Final drive ratio" value={t.finalDrive} min={2.73} max={6.5} step={0.05} unit=":1" onChange={(v) => setTune({ finalDrive: v })} />
          <Slider label="Front brake bias" value={t.brakeBias * 100} min={45} max={80} step={1} unit="%" onChange={(v) => setTune({ brakeBias: v / 100 })} />
        </div>
        {L.gears ? (
          <div className="grid grid-cols-3 gap-2 pt-1">
            {spec.trans.gears.map((g, i) => (
              <Slider
                key={i}
                label={`Gear ${i + 1}`}
                value={t.gearScale[i] ?? 1}
                min={0.7}
                max={1.4}
                step={0.02}
                format={() => `${g.toFixed(2)}:1`}
                onChange={(v) => {
                  const next = [...t.gearScale];
                  next[i] = v;
                  setTune({ gearScale: next });
                }}
              />
            ))}
          </div>
        ) : (
          <div className="text-[0.68rem] text-muted-foreground">Install the Custom Adjustable Gear Set to tune individual gear ratios.</div>
        )}
      </section>
    </div>
  );
}