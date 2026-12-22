import { useRef } from "react";
import { handleControl } from "../../choir/controller.ts";
import { useController } from "../choirStores.ts";

function TouchStrip(p: {
  label: string; ariaLabel: string; min: number; max: number; value: number;
  onChange: (norm: number) => void; onRelease?: () => void; onReset?: () => void;
  fill: React.ReactNode;
}) {
  const dragging = useRef(false);
  const readNorm = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / Math.max(1, r.height)));
  };
  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    p.onRelease?.();
  };
  return (
    <div className="flex flex-1 flex-col items-center gap-1">
      <div
        role="slider" aria-label={p.ariaLabel} aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={p.value} tabIndex={0}
        onDoubleClick={p.onReset}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); p.onChange(readNorm(e)); }}
        onPointerMove={(e) => { if (dragging.current) p.onChange(readNorm(e)); }}
        onPointerUp={end} onPointerCancel={end}
        className="relative w-3.5 flex-1 cursor-ns-resize overflow-hidden rounded-full border border-[#3e3226] bg-[#0b0907] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]"
      >
        {p.fill}
      </div>
      <span className="font-mono text-[8px] font-semibold tracking-wider text-[#8f806c]">{p.label}</span>
    </div>
  );
}

export function PitchModStrips() {
  const bend = useController((s) => s.bend);
  const mod = useController((s) => s.mod);
  const pitchPct = Math.min(96, Math.max(4, (0.5 + bend * 0.5) * 100));
  const modPct = Math.min(100, Math.max(0, mod * 100));
  const sendBend = (value: number) => handleControl({ kind: "bend", channel: 0, number: 0, value });

  return (
    <div className="flex h-full w-[48px] shrink-0 items-stretch justify-between gap-1.5 border-r border-[#342b22] pr-2 select-none">
      <TouchStrip
        label="PCH" ariaLabel="Pitch bend" min={-1} max={1} value={Number(bend.toFixed(2))}
        onChange={(n) => sendBend((n - 0.5) * 2)} onRelease={() => sendBend(0)} onReset={() => sendBend(0)}
        fill={<><span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#564532]" /><span className="pointer-events-none absolute inset-x-[2px] h-2 -translate-y-1/2 rounded-full bg-[#38d49c] shadow-[0_0_8px_rgba(56,212,156,0.75)]" style={{ bottom: `${pitchPct}%` }} /></>}
      />
      <TouchStrip
        label="MOD" ariaLabel="Modulation wheel" min={0} max={127} value={Math.round(mod * 127)}
        onChange={(n) => handleControl({ kind: "cc", channel: 0, number: 1, value: Math.round(n * 127) })}
        fill={<span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#c28b3b] to-[#f0c16e] shadow-[0_0_8px_rgba(240,193,110,0.5)]" style={{ height: `${modPct}%` }} />}
      />
    </div>
  );
}
