/**
 * Compact Stage Blocking Marks Toolbar (`[B]`) — zero dead `?editor` buttons.
 */
import type { FormationKind } from "../../systems/formationPlanner.ts";

export function BlockingBar({
  open,
  onClose,
  formation,
  radius,
  onSelectFormation,
  onRotate,
  onRadiusDelta,
  onApplySongCast,
  onResetMarks,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly formation: FormationKind;
  readonly radius: number;
  readonly onSelectFormation: (f: FormationKind) => void;
  readonly onRotate: (deltaRad: number) => void;
  readonly onRadiusDelta: (delta: number) => void;
  readonly onApplySongCast: () => void;
  readonly onResetMarks: () => void;
}) {
  if (!open) return null;

  return (
    <div
      data-testid="stage-blocking-bar"
      className="pointer-events-auto fixed bottom-14 left-3 z-25 flex items-center gap-1.5 rounded-lg border border-[#5B4D38]/85 bg-[#17130F]/95 px-2.5 py-1 text-[11px] text-[#F4EFE6] shadow-xl backdrop-blur-md"
    >
      <span className="font-mono text-[10px] font-bold tracking-wider text-[#F6D38E] uppercase">
        Marks [B]
      </span>
      <div className="flex items-center gap-0.5 rounded bg-black/40 p-0.5">
        {(["band", "chorus", "quartet", "solo"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => onSelectFormation(f)}
            className={`rounded px-1.5 py-0.5 capitalize transition ${
              formation === f ? "bg-[#D9A75C] font-semibold text-[#14100C]" : "text-white/75 hover:text-white"
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onRotate(-0.25)}
        title="Rotate Formation Left"
        className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 hover:bg-white/15"
      >
        ⟲
      </button>
      <button
        type="button"
        onClick={() => onRotate(0.25)}
        title="Rotate Formation Right"
        className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 hover:bg-white/15"
      >
        ⟳
      </button>
      <button
        type="button"
        onClick={() => onRadiusDelta(-0.25)}
        className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 hover:bg-white/15"
      >
        R−
      </button>
      <span className="font-mono text-[10px] text-white/65 tabular-nums">{radius.toFixed(1)}m</span>
      <button
        type="button"
        onClick={() => onRadiusDelta(0.25)}
        className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 hover:bg-white/15"
      >
        R+
      </button>
      <button
        type="button"
        onClick={onApplySongCast}
        className="rounded border border-[#62F7FF]/40 bg-[#62F7FF]/15 px-2 py-0.5 text-[#62F7FF] hover:bg-[#62F7FF]/25"
      >
        Song Cast
      </button>
      <button
        type="button"
        onClick={onResetMarks}
        className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-white/75 hover:text-white"
      >
        Reset
      </button>
      <button
        type="button"
        onClick={onClose}
        className="rounded px-1 text-white/55 hover:text-white"
      >
        ✕
      </button>
    </div>
  );
}
