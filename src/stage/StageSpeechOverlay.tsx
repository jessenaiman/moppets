import type { CSSProperties } from "react";
import type { PlacedStageBalloon } from "./stageBubbleCanvas.ts";

interface StageSpeechOverlayProps {
  readonly balloons: readonly PlacedStageBalloon[];
  readonly beat: number;
}

/**
 * Live HTML `.speech-balloon` overlay projected over the Three.js stage canvas.
 * Reuses the standard cream cardstock balloon styling defined in `src/main.css`.
 */
export function StageSpeechOverlay({ balloons, beat }: StageSpeechOverlayProps) {
  if (!balloons.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="stage-speech-overlay">
      {balloons.map((b) => {
        const style: CSSProperties & { "--tail": string } = {
          transform: `translate3d(${Math.round(b.leftPx)}px, ${Math.round(b.topPx)}px, 0)`,
          maxWidth: `${Math.round(Math.max(160, b.widthPx + 36))}px`,
          "--tail": `${Math.round(b.tailOffsetPx)}px`,
        };
        return (
          <div key={b.key} className="speech-balloon" style={style}>
            <div className="speech-body" data-tail={b.tailSide}>
              <div className="speech-name">
                {b.speakerColors.map((col, i) => (
                  <i key={`${b.key}-dot-${i}`} style={{ backgroundColor: col }} />
                ))}
                <span>{b.speakerLabel}</span>
              </div>
              <div>
                {b.words.map((w, i) => {
                  const speaking = beat >= w.startBeat - 0.05 && beat <= w.endBeat + 0.06;
                  return (
                    <span key={`${b.key}-w-${i}`} className={speaking ? "speaking" : undefined}>
                      {w.text}
                      {i < b.words.length - 1 ? "\u00a0" : ""}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
