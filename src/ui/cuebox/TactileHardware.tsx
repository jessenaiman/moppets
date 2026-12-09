/**
 * Studio 404 1979 Hardware Tactile Controls:
 * Embossed Dymo room plate, honest dual-bar LED VU meter (`audio.readLiveLevel()`),
 * rotary lens turret, 5-stop tungsten dimmer swatches, and brass flip toggle.
 */
import { useEffect, useState } from "react";
import { audio } from "../../audio/audio.ts";
import type { CameraPreset, LightingPreset } from "../../core/stageState.ts";
import { useEnsemble } from "../choirStores.ts";

export function DymoRoomPlate({
  code,
  label,
  onClick,
}: {
  readonly code: string;
  readonly label: string;
  readonly onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${code} · ${label} [M]`}
      className="flex items-center gap-1.5 rounded border border-[#5B4D38]/75 bg-[#1B1712] px-2 py-1 shadow-inner transition hover:border-[#D9A75C]/70"
    >
      <span className="size-1.5 shrink-0 rounded-full bg-[#6BFF9C] shadow-[0_0_6px_#6BFF9C]" />
      <span className="font-mono text-[11px] font-extrabold tracking-widest text-[#F6D38E] uppercase">
        {code}
      </span>
      <span className="hidden max-w-[6.5rem] truncate text-[11px] font-medium text-[#D8CFC2] xl:inline">
        {label}
      </span>
    </button>
  );
}

const VU_SEGMENTS = [0.15, 0.35, 0.55, 0.72, 0.86, 0.96] as const;

export function DualBarVuMeter({ active }: { readonly active: boolean }) {
  const mixerPeak = useEnsemble((s) => s.peak);
  const [livePeak, setLivePeak] = useState(0);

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

  const realLevel = active ? Math.min(1, Math.max(livePeak * 1.35, mixerPeak * 0.9)) : 0;

  return (
    <div
      title="Audio Level VU Meter"
      className="hidden flex-col justify-center gap-0.5 rounded border border-[#352F26] bg-[#0E0C0A] px-1.5 py-1 sm:flex"
    >
      {["L", "R"].map((ch) => (
        <div key={ch} className="flex items-center gap-0.5">
          {VU_SEGMENTS.map((thresh, idx) => {
            const lit = realLevel >= thresh;
            const color = idx >= 5 ? "#FF5A52" : idx >= 4 ? "#FFB35C" : "#6BFF9C";
            return (
              <span
                key={thresh}
                className="h-1.5 w-1.5 rounded-[1px] transition-opacity duration-75"
                style={{ backgroundColor: lit ? color : "#2A251E", opacity: lit ? 1 : 0.5 }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export const TURRET_STOPS: readonly {
  id: CameraPreset;
  label: string;
  angleDeg: number;
}[] = [
  { id: "director", label: "Dir", angleDeg: -54 },
  { id: "walk", label: "Walk", angleDeg: -26 },
  { id: "free", label: "Free", angleDeg: 0 },
  { id: "top", label: "Top", angleDeg: 26 },
  { id: "catwalk", label: "Cat", angleDeg: 54 },
];

export function KnurledLensTurret({
  activeStop,
  onSelect,
}: {
  readonly activeStop: CameraPreset;
  readonly onSelect: (id: CameraPreset) => void;
}) {
  const activeSpec = TURRET_STOPS.find((s) => s.id === activeStop) ?? TURRET_STOPS[0]!;
  return (
    <fieldset
      aria-label="Rotary Lens Turret"
      className="m-0 flex items-center gap-0.5 rounded-lg border border-[#473E32] bg-[#161310] px-1.5 py-0.5"
    >
      <div
        className="relative mr-0.5 hidden size-5 shrink-0 items-center justify-center rounded-full border border-[#8D734B] bg-[#241E16] shadow-inner sm:flex"
        title={`Lens: ${activeSpec.label} [C]`}
      >
        <div
          className="h-2 w-0.5 origin-bottom rounded-full bg-[#62F7FF] transition-transform duration-150"
          style={{ transform: `translateY(-2px) rotate(${activeSpec.angleDeg}deg)` }}
        />
      </div>
      {TURRET_STOPS.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onSelect(s.id)}
          className={`rounded px-1.5 py-1 text-[11px] font-medium whitespace-nowrap transition ${
            activeStop === s.id
              ? "bg-[#D9A75C] font-bold text-[#14100C]"
              : "text-[#C8BFA8] hover:text-white"
          }`}
        >
          {s.label}
        </button>
      ))}
    </fieldset>
  );
}

const DIMMER_STOPS: readonly { id: LightingPreset; label: string; color: string; keyHint: string }[] = [
  { id: "arena-lit", label: "Arena Lit", color: "#F6D38E", keyHint: "1" },
  { id: "golden-hour", label: "Golden Hour", color: "#F59E0B", keyHint: "2" },
  { id: "blue-hour", label: "Blue Hour", color: "#60A5FA", keyHint: "3" },
  { id: "dark-standby", label: "Dark Standby", color: "#A78BFA", keyHint: "4" },
  { id: "blackout", label: "Blackout Hold", color: "#34D399", keyHint: "5" },
];

export function TungstenDimmerStrip({
  activePreset,
  onSelect,
}: {
  readonly activePreset: LightingPreset;
  readonly onSelect: (id: LightingPreset) => void;
}) {
  return (
    <div
      aria-label="Tungsten Stage Dimmer"
      className="flex items-center gap-1 rounded-lg border border-[#473E32] bg-[#161310] px-1.5 py-1"
    >
      {DIMMER_STOPS.map((d) => {
        const active = activePreset === d.id;
        return (
          <button
            key={d.id}
            type="button"
            title={`${d.label} [${d.keyHint}]`}
            onClick={() => onSelect(d.id)}
            className={`flex size-4 items-center justify-center rounded-full border transition ${
              active ? "scale-110 border-white shadow-[0_0_8px_rgba(255,255,255,0.45)]" : "border-white/25 opacity-70 hover:opacity-100"
            }`}
          >
            <span className="size-2.5 rounded-full" style={{ backgroundColor: d.color }} />
          </button>
        );
      })}
    </div>
  );
}

export function BrassFlipToggle({
  labelOn,
  labelOff,
  isOn,
  onToggle,
  title,
}: {
  readonly labelOn: string;
  readonly labelOff: string;
  readonly isOn: boolean;
  readonly onToggle: () => void;
  readonly title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={title}
      className="flex items-center gap-1 rounded border border-[#7A6340] bg-[#211B14] px-2 py-1 text-[11px] font-semibold text-[#F6D38E] transition hover:border-[#D9A75C]"
    >
      <span
        className={`size-1.5 rounded-full ${isOn ? "bg-[#F5B851]" : "bg-[#62F7FF]"}`}
      />
      <span>{isOn ? labelOn : labelOff}</span>
    </button>
  );
}
