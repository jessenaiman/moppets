import { useMemo } from "react";
import { seek } from "../../choir/ensemble.ts";
import type { Piece } from "../../choir/music.ts";
import { resolvePerformerIdentity } from "../../choir/performer.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import { resolveVoiceColorPair } from "../../choir/voiceColors.ts";
import { useEnsemble, useMoppet } from "../choirStores.ts";
import { CastAvatarTile } from "../trackDesk/CastAvatarTile.tsx";
import { formatTimecode } from "../trackDesk/castMedia.ts";

interface ScriptLine {
  key: string;
  speakerId: string;
  speaker: string;
  color: string;
  beat: number;
  startSec: number;
  endSec: number;
  text: string;
  sceneIdx: number;
}

function buildScriptLines(piece: Piece, voices: ReturnType<typeof useMoppet.getState>["voices"], studio404: boolean, isPaper: boolean): ScriptLine[] {
  const bs = beatSeconds(piece);
  const sorted = piece.tracks
    .flatMap((t, idx) => {
      const v = voices.find((x) => x.id === t.id);
      const ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : { artKey: t.id, name: t.id, color: "#D9A453" };
      const pair = resolveVoiceColorPair(ident.artKey, idx, ident.color);
      return t.events.filter((ev) => ev.text.trim()).map((ev, i) => ({
        key: `${t.id}-${i}`, speakerId: t.id, speaker: ident.name, color: isPaper ? pair.paper : pair.stage,
        beat: ev.beat, startSec: LEAD_IN + ev.beat * bs, endSec: LEAD_IN + (ev.beat + Math.max(0.8, ev.beats)) * bs,
        text: ev.text.trim(), sceneIdx: 0,
      }));
    })
    .sort((a, b) => a.startSec - b.startSec);
  const sceneBeats = (piece.scenes?.length ? piece.scenes : piece.sections ?? []).map((s) => s.beat);
  let scene = 0;
  return sorted.map((line, i) => {
    if (sceneBeats.length > 1) {
      let idx = 0;
      for (let s = 0; s < sceneBeats.length; s++) if (sceneBeats[s]! <= line.beat + 0.01) idx = s;
      scene = idx;
    } else if (i > 0 && line.beat - sorted[i - 1]!.beat >= 4) {
      scene += 1;
    }
    return { ...line, sceneIdx: scene };
  });
}

function ScriptHeader({ title, sceneCount, lineCount, isPaper }: { title: string; sceneCount: number; lineCount: number; isPaper: boolean }) {
  return (
    <header className={`mb-5 border-b pb-3 ${isPaper ? "border-[#d8cbb4]" : "border-[#3a3026]"}`}>
      <div className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${isPaper ? "text-[#7a6448]" : "text-[#d9a453]"}`}>
        Studio 404 · Radio Broadcast Script
      </div>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={`font-display text-2xl font-semibold tracking-[-0.02em] ${isPaper ? "text-[#221c16]" : "text-[#f4ecdd]"}`}>{title}</h3>
        <span className={`font-mono text-[11px] tabular-nums ${isPaper ? "text-[#6b5d4a]" : "text-[var(--desk-ink-faint)]"}`}>
          {sceneCount} scene{sceneCount === 1 ? "" : "s"} · {lineCount} cue{lineCount === 1 ? "" : "s"}
        </span>
      </div>
    </header>
  );
}

function ScriptCueRow({ line, active, isPaper }: { line: ScriptLine; active: boolean; isPaper: boolean }) {
  const cls = active
    ? isPaper ? "border-[#2A6F5B] bg-[#E8F4EF] shadow-sm" : "border-[#38d49c] bg-[#12261e]"
    : isPaper
      ? "border-[#dfd4bf] bg-[#fffdf7] hover:border-[#b59f7d] hover:bg-[#f6eedc]"
      : "border-[#322920] bg-[#191511] hover:border-[#5c4934] hover:bg-[#221c16]";
  return (
    <button type="button" onClick={() => seek(line.startSec)} className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${cls}`}>
      <CastAvatarTile id={line.speakerId} name={line.speaker} color={line.color} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: line.color }}>{line.speaker}</span>
          <span className={`shrink-0 font-mono text-[10px] tabular-nums ${isPaper ? "text-[#7a6b57]" : "text-[var(--desk-ink-faint)]"}`}>{formatTimecode(line.startSec, true)}</span>
        </div>
        <p className={`mt-0.5 text-[15px] leading-relaxed ${isPaper ? "text-[#221c16]" : "text-[#f4ecdd]"}`}>{line.text}</p>
      </div>
    </button>
  );
}

export function SpokenSkitReader({ piece, isPaper }: { piece: Piece; isPaper: boolean }) {
  const voices = useMoppet((s) => s.voices);
  const studio404 = useMoppet((s) => s.studio404);
  const time = useEnsemble((s) => s.time);
  const lines = useMemo(() => buildScriptLines(piece, voices, studio404, isPaper), [piece, voices, studio404, isPaper]);
  const sceneCount = lines.length ? new Set(lines.map((l) => l.sceneIdx)).size : 0;

  return (
    <div className={`flex-1 overflow-y-auto px-5 py-6 font-serif ${isPaper ? "bg-[#FAF5E8] text-[#221C16]" : "bg-[#120F0C] text-[#F4ECDD]"}`}>
      <div className="mx-auto max-w-3xl">
        <ScriptHeader title={piece.title} sceneCount={sceneCount} lineCount={lines.length} isPaper={isPaper} />
        {lines.length === 0 ? (
          <div className={`rounded-xl border border-dashed px-6 py-10 text-center text-sm ${isPaper ? "border-[#cfc0a6] text-[#6b5d4a]" : "border-[#3a3026] text-[var(--desk-ink-faint)]"}`}>
            No spoken cues in this script yet. Choose another skit from the song picker above.
          </div>
        ) : (
          <div className="space-y-2.5">
            {lines.map((l, i) => {
              const showDivider = sceneCount > 1 && (i === 0 || l.sceneIdx !== lines[i - 1]!.sceneIdx);
              const label = piece.sections?.[l.sceneIdx]?.name ?? `Scene ${l.sceneIdx + 1}`;
              return (
                <div key={l.key} className="space-y-2.5">
                  {showDivider && (
                    <div className={`flex items-center gap-3 pt-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${isPaper ? "text-[#806b4f]" : "text-[#d9a453]"}`}>
                      <span className={`h-px flex-1 ${isPaper ? "bg-[#dfd4bf]" : "bg-[#342b22]"}`} />
                      <span>{label}</span>
                      <span className={`h-px flex-1 ${isPaper ? "bg-[#dfd4bf]" : "bg-[#342b22]"}`} />
                    </div>
                  )}
                  <ScriptCueRow line={l} active={time >= l.startSec - 0.05 && time < l.endSec} isPaper={isPaper} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
