/**
 * Live 3D-Projected Speech Bubbles & Karaoke Chin Lyrics Bar.
 * Anchored cleanly above the 1979 Cue-Box bar (`bottom-20` open, `bottom-4` collapsed).
 */
import type { CaptionDisplayMode } from "../../core/stageState.ts";
import type { CaptionFrameState } from "../../systems/captionProjector.ts";

export function StageCaptions({
  mode,
  state,
  hudHidden,
}: {
  readonly mode: CaptionDisplayMode;
  readonly state: CaptionFrameState;
  readonly hudHidden: boolean;
}) {
  if (mode === "off") return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-15 overflow-hidden">
      {mode === "bubbles" &&
        state.bubbles.map((b) => (
          <div
            key={b.castId}
            style={{ left: `${b.leftPct}%`, top: `${b.topPct}%` }}
            className="absolute -translate-x-1/2 -translate-y-full"
          >
            <div className="max-w-[240px] rounded-xl border border-white/15 bg-[#15120F]/92 px-3 py-1.5 text-center text-xs text-[#F4EFE6] shadow-xl backdrop-blur-sm">
              <div className="mb-0.5 flex items-center justify-center gap-1.5 text-[10px] font-bold tracking-wider uppercase">
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: b.accent }}
                />
                <span style={{ color: b.accent }}>{b.displayName}</span>
              </div>
              <div className="leading-snug">{b.text}</div>
            </div>
          </div>
        ))}

      {state.chinText && (
        <div
          className={`absolute right-4 left-4 flex justify-center transition-all ${
            hudHidden ? "bottom-4" : "bottom-16"
          }`}
        >
          <div className="max-w-xl rounded-lg border border-white/10 bg-[#12100D]/88 px-3.5 py-1.5 text-center text-xs text-[#F4EFE6] shadow-lg backdrop-blur-sm">
            {state.chinSpeaker && (
              <span
                className="mr-2 font-mono text-[10px] font-bold uppercase"
                style={{ color: state.chinAccent }}
              >
                {state.chinSpeaker}:
              </span>
            )}
            <span>{state.chinText}</span>
          </div>
        </div>
      )}
    </div>
  );
}
