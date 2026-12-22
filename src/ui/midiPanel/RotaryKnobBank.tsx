import { useRef, useState } from "react";
import { handleControl } from "../../choir/controller.ts";
import { MAX_VOICE_LEVEL } from "../../choir/voiceLevels.ts";
import { useController, useLive, useMoppet, useVoiceLevels } from "../choirStores.ts";
import { KNOB_MODE_OPTIONS, MOUTH_KNOB_LABELS, SYNTH_KNOB_LABELS } from "./launchkeyData.ts";

function useKnobValue(index: number): { norm: number; label: string; color: string; assigned: boolean } {
  const knobMode = useController((s) => s.knobMode);
  const piece = useMoppet((s) => s.piece);
  const voices = useMoppet((s) => s.voices);
  const levels = useVoiceLevels((s) => s.levels);
  const mouth = useLive((s) => s.mouth);
  const selected = useMoppet((s) => s.selected);
  const activeVoice = voices[selected];
  const rawCc = useController((s) => s.knobValues[index]);

  if (knobMode === "mixer") {
    const ids = [...new Set([...(piece.stage ?? []), ...piece.tracks.map((t) => t.id)].filter((id) => id !== "band"))];
    const id = ids[index];
    const v = id ? voices.find((x) => x.id === id) : undefined;
    const norm = id ? Math.min(1, Math.max(0, (levels[id] ?? 1) / MAX_VOICE_LEVEL)) : rawCc ?? 0;
    return { norm, label: v ? v.name.slice(0, 5).toUpperCase() : `K${index + 1}`, color: v?.color ?? "#d9a453", assigned: Boolean(id) };
  }
  if (knobMode === "mouth") {
    const keys = ["jaw", "tbX", "tbY", "lipAp", "lipProt", "velum", "ttY", "labiodental"] as const;
    const k = keys[index]!;
    const v = mouth[k];
    const norm = v !== undefined ? (v + 1) / 2 : (rawCc ?? 0.5);
    return { norm: Math.min(1, Math.max(0, norm)), label: MOUTH_KNOB_LABELS[index]!, color: "#38d49c", assigned: true };
  }
  const norm = index === 0 && activeVoice ? Math.min(1, (levels[activeVoice.id] ?? 1) / MAX_VOICE_LEVEL) : (rawCc ?? 0.5);
  return { norm: Math.min(1, Math.max(0, norm)), label: SYNTH_KNOB_LABELS[index]!, color: "#f0c16e", assigned: true };
}

function RotaryKnob({ index }: { index: number }) {
  const touched = useController((s) => s.touched);
  const live = useKnobValue(index);
  const [localNorm, setLocalNorm] = useState<number | null>(null);
  const [hovered, setHovered] = useState(false);
  const dragRef = useRef<{ y: number; start: number } | null>(null);
  const norm = localNorm ?? live.norm;
  const hot = touched?.what === "knob" && touched.n === index;
  const showReadout = live.assigned && (hovered || hot || localNorm !== null);
  const angle = -135 + norm * 270;

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { y: e.clientY, start: norm };
  };
  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    const next = Math.min(1, Math.max(0, dragRef.current.start + (dragRef.current.y - e.clientY) / 90));
    setLocalNorm(next);
    handleControl({ kind: "cc", channel: 0, number: 21 + index, value: Math.round(next * 127) });
  };
  const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragRef.current = null;
    setLocalNorm(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <div className={`flex flex-col items-center gap-0.5 ${live.assigned ? "" : "opacity-35"}`}>
      <button
        type="button"
        data-testid={`launchkey-knob-${index}`}
        aria-label={`Knob ${index + 1} ${live.label} (CC ${21 + index})`}
        title={`CC ${21 + index} · ${live.label} (${Math.round(norm * 100)}%) — drag up/down`}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`group relative flex size-9 items-center justify-center rounded-full cursor-ns-resize select-none ${live.assigned ? "" : "border border-dashed border-[#5c4934]"}`}
      >
        <svg viewBox="0 0 40 40" className="size-9 overflow-visible">
          <circle cx="20" cy="20" r="16" fill="none" stroke="#2c241c" strokeWidth="3" strokeDasharray="75 30" transform="rotate(135 20 20)" strokeLinecap="round" />
          {live.assigned && (
            <circle cx="20" cy="20" r="16" fill="none" stroke={hot ? "#38d49c" : live.color} strokeWidth={hot ? "3.2" : "2.6"}
              strokeDasharray={`${(norm * 75).toFixed(1)} 110`} transform="rotate(135 20 20)" strokeLinecap="round" />
          )}
          <g transform={`rotate(${angle.toFixed(1)} 20 20)`}>
            <circle cx="20" cy="20" r="11.5" fill="#241d16" stroke={hot ? "#f0c16e" : "#564532"} strokeWidth="1.2" />
            <line x1="20" y1="20" x2="20" y2="10.5" stroke="#f4ecdd" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        </svg>
      </button>
      <span className={`max-w-[42px] truncate font-mono text-[10px] font-semibold leading-none tabular-nums ${showReadout ? "text-[#f0c16e]" : hot ? "text-[#6be5b8]" : "text-[var(--desk-ink-faint)]"}`}>
        {showReadout ? `${Math.round(norm * 100)}%` : live.label}
      </span>
    </div>
  );
}

export function RotaryKnobBank() {
  const knobMode = useController((s) => s.knobMode);
  const setKnobMode = useController((s) => s.setKnobMode);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#d9a453]">
          Knobs · CC 21–28
        </span>
        <div className="inline-flex rounded-md border border-[#362c22] bg-[#0e0b08] p-0.5">
          {KNOB_MODE_OPTIONS.map((k) => (
            <button key={k.id} type="button" aria-pressed={knobMode === k.id} onClick={() => setKnobMode(k.id)}
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition cursor-pointer ${knobMode === k.id ? "bg-[#2a2219] text-[#f0c16e]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-8 gap-0.5 xl:gap-1">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <RotaryKnob key={i} index={i} />)}
      </div>
    </div>
  );
}
