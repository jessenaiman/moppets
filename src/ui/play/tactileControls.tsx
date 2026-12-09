/**
 * Studio 404 1979 Hardware Tactile Controls (`moppet-choir-6rf`):
 * Embossed Dymo room plate, dual-bar LED VU meter, 4-stop rotary lens turret,
 * 5-stop tungsten dimmer swatches, and brass flip toggle.
 */
import { useEffect, useState } from "react";
import { audio } from "../../audio/audio.ts";
import type { CinemaLightingPresetId, PlayerRigMode } from "../../play/playStudioTypes.ts";
import { playStudioController } from "../../play/playStudioController.ts";
import { useEnsemble } from "../choirStores.ts";
import { triggerSakugaSwitchTicks } from "../sakuga/sakugaCore.ts";
import { CINEMA_PRESET_OPTIONS } from "../studio/StudioLearningDrawer.tsx";
import { LENS_TURRET_STOPS, TIER_STOPS, type LensTurretStopId } from "./lensTurretStops.ts";

export function DymoRoomPlate({ code, label }: { readonly code: string; readonly label: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded border border-[#5B4D38]/70 bg-[#1B1712] px-2 py-1 shadow-inner" title={label}>
      <span className="size-1.5 shrink-0 rounded-full bg-[#6BFF9C] shadow-[0_0_6px_#6BFF9C]" />
      <span data-testid="active-space-badge" className="font-mono text-[11px] font-extrabold tracking-widest text-[#F6D38E] uppercase">
        {code}
      </span>
      <span className="hidden max-w-[8.5rem] truncate text-[11px] font-medium text-[#D8CFC2] lg:inline">{label}</span>
    </div>
  );
}

const VU_SEGMENTS = [0.15, 0.35, 0.55, 0.72, 0.86, 0.96] as const;

export function DualBarVuMeter({ rehearsing }: { readonly rehearsing: boolean }) {
  const status = useEnsemble((s) => s.status);
  const mixerPeak = useEnsemble((s) => s.peak);
  const [livePeak, setLivePeak] = useState(0);
  const active = rehearsing || status === "playing";

  useEffect(() => {
    if (!active) {
      setLivePeak(0);
      return;
    }
    let id = 0;
    const sample = () => {
      setLivePeak(audio.readLiveLevel());
      id = requestAnimationFrame(sample);
    };
    id = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(id);
  }, [active]);

  // Reflect ONLY genuine WebAudio / mixer amplitude (zero synthetic Math.sin fallback).
  const realLevel = active ? Math.min(1, Math.max(livePeak * 1.35, mixerPeak * 0.9)) : 0;
  const levelL = realLevel;
  const levelR = realLevel;

  return (
    <div
      title="Audio Level VU Meter"
      className="hidden flex-col justify-center gap-0.5 rounded border border-[#352F26] bg-[#0E0C0A] px-1.5 py-1 sm:flex"
    >
      {[{ ch: "L", lvl: levelL }, { ch: "R", lvl: levelR }].map(({ ch, lvl }) => (
        <div key={ch} className="flex items-center gap-0.5">
          {VU_SEGMENTS.map((thresh, idx) => {
            const lit = lvl >= thresh;
            const color = idx >= 5 ? "#FF5A52" : idx >= 4 ? "#FFB35C" : "#6BFF9C";
            return (
              <span
                key={thresh}
                className="h-1.5 w-1.5 rounded-[1px] transition-opacity duration-75"
                style={{ backgroundColor: lit ? color : "#2A251E", opacity: lit ? 1 : 0.55 }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function KnurledLensTurret({
  activeStop, onSelect,
}: {
  readonly activeStop: LensTurretStopId; readonly onSelect: (id: LensTurretStopId) => void;
}) {
  const activeSpec = LENS_TURRET_STOPS.find((s) => s.id === activeStop) ?? LENS_TURRET_STOPS[0];
  return (
    <fieldset
      data-testid="camera-rig-bar" aria-label="Rotary Lens Turret"
      className="m-0 flex items-center gap-1 rounded-lg border border-[#473E32] bg-[#161310] px-1.5 py-1"
    >
      <div
        className="relative hidden size-6 shrink-0 items-center justify-center rounded-full border border-[#8D734B] bg-[#241E16] shadow-inner sm:flex"
        title={`${activeSpec?.label ?? ""} (C)`}
      >
        <div
          className="h-2.5 w-0.5 origin-bottom rounded-full bg-[#62F7FF] transition-transform duration-150"
          style={{ transform: `translateY(-2px) rotate(${activeSpec?.angleDeg ?? -54}deg)` }}
        />
      </div>
      {LENS_TURRET_STOPS.map((stop) => {
        const active = stop.id === activeStop;
        return (
          <button
            key={stop.id}
            type="button"
            data-testid={`lens-stop-${stop.id}`}
            aria-pressed={active}
            title={`${stop.label} (C)`}
            onClick={(e) => {
              triggerSakugaSwitchTicks(e.currentTarget, "#62F7FF");
              onSelect(stop.id);
            }}
            className={`cursor-pointer rounded px-1.5 py-1 font-mono text-[10px] font-bold transition-colors ${
              active
                ? "border border-[#62F7FF]/80 bg-[#102833] text-[#62F7FF]"
                : "border border-transparent bg-[#1F1B17] text-[#B8AFA0] hover:text-[#F4EFE6]"
            }`}
          >
            {stop.shortLabel}
          </button>
        );
      })}
    </fieldset>
  );
}

export function TungstenDimmerStrip({
  preset, onSelect,
}: {
  readonly preset: CinemaLightingPresetId; readonly onSelect: (preset: CinemaLightingPresetId) => void;
}) {
  return (
    <fieldset
      data-testid="cinema-lighting-preset-bar" aria-label="Stage Light Dimmer"
      className="m-0 hidden items-center gap-1 rounded-lg border border-[#473E32] bg-[#161310] px-1.5 py-1 md:flex"
    >
      {CINEMA_PRESET_OPTIONS.map((opt, idx) => {
        const active = opt.id === preset;
        return (
          <button
            key={opt.id}
            type="button"
            data-testid={`cinema-preset-${opt.id}`}
            aria-label={opt.label}
            aria-pressed={active}
            title={`${opt.label} (${idx + 1})`}
            onClick={() => onSelect(opt.id)}
            className={`flex size-6 cursor-pointer items-center justify-center rounded border transition-transform ${
              active ? "scale-105 border-[#FFE099] bg-[#2C2418]" : "border-[#352F26] bg-[#1C1814] opacity-75 hover:opacity-100"
            }`}
          >
            <span className="size-2.5 rounded-full" style={{ backgroundColor: opt.dotColor }} />
          </button>
        );
      })}
    </fieldset>
  );
}

export function BrassFlipToggle({
  solo,
  onToggle,
}: {
  readonly solo: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-testid="toggle-solo-subject"
      aria-pressed={solo}
      title="Flip Solo Hero vs Cast Ensemble"
      onClick={(e) => {
        triggerSakugaSwitchTicks(e.currentTarget, "#FFB35C");
        onToggle();
      }}
      className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
        solo
          ? "border-[#D9A75C] bg-[#2B2216] text-[#FFE099]"
          : "border-[#3B362E] bg-[#1A1713] text-[#C8BFB2] hover:border-[#D9A75C]/70"
      }`}
    >
      <span className={`inline-block h-2.5 w-1.5 rounded-sm ${solo ? "bg-[#FFB35C]" : "bg-[#62F7FF]"}`} />
      <span>{solo ? "Solo" : "Cast"}</span>
    </button>
  );
}

export function TierSwitchBar({ mode, prefix = "tier" }: { readonly mode: PlayerRigMode; readonly prefix?: string }) {
  return (
    <fieldset data-testid={`${prefix}-switch-bar`} aria-label="Render Tier Switch [T]" className="m-0 flex items-center gap-0.5 rounded-lg border border-[#473E32] bg-[#161310] p-0.5">
      {TIER_STOPS.map((stop) => {
        const active = stop.id === mode;
        return (
          <button key={stop.id} type="button" data-testid={`${prefix}-stop-${stop.id}`} aria-pressed={active} title={stop.label}
            onClick={(e) => { triggerSakugaSwitchTicks(e.currentTarget, "#FFE099"); playStudioController.dispatch({ type: "setRigMode", mode: stop.id }); }}
            className={`cursor-pointer rounded px-1.5 py-1 font-mono text-[10px] font-bold transition-colors ${active ? "bg-[#2C2418] text-[#FFE099]" : "text-[#9E9587] hover:text-[#F4EFE6]"}`}>
            {stop.shortLabel}
          </button>
        );
      })}
    </fieldset>
  );
}
