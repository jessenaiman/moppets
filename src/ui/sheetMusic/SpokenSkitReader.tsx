import { useMemo } from "react";
import { seek } from "../../choir/ensemble.ts";
import type { Piece } from "../../choir/music.ts";
import { resolvePerformerIdentity } from "../../choir/performer.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import { resolveVoiceColorPair } from "../../choir/voiceColors.ts";
import { useEnsemble, useMoppet } from "../choirStores.ts";

export function SpokenSkitReader({ piece, isPaper }: { piece: Piece; isPaper: boolean }) {
  const voices = useMoppet((s) => s.voices);
  const studio404 = useMoppet((s) => s.studio404);
  const time = useEnsemble((s) => s.time);
  const bs = beatSeconds(piece);

  const lines = useMemo(
    () =>
      piece.tracks
        .flatMap((t, idx) => {
          const v = voices.find((x) => x.id === t.id);
          const ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : { artKey: t.id, name: t.id, color: "#D9A75C" };
          const pair = resolveVoiceColorPair(ident.artKey, idx, ident.color);
          return t.events
            .filter((ev) => ev.text.trim())
            .map((ev, i) => ({
              key: `${t.id}-${i}`,
              speaker: ident.name,
              color: isPaper ? pair.paper : pair.stage,
              startSec: LEAD_IN + ev.beat * bs,
              endSec: LEAD_IN + (ev.beat + Math.max(0.8, ev.beats)) * bs,
              text: ev.text.trim(),
            }));
        })
        .sort((a, b) => a.startSec - b.startSec),
    [piece, voices, studio404, bs, isPaper],
  );

  return (
    <div className={`flex-1 overflow-y-auto p-5 font-serif ${isPaper ? "bg-[#FAF5E8] text-[#221C16]" : "bg-[#120F0C] text-[#F4ECDD]"}`}>
      <div className="mx-auto max-w-2xl space-y-2">
        {lines.map((l) => {
          const active = time >= l.startSec - 0.05 && time < l.endSec;
          const cls = active
            ? isPaper ? "border-[#2A6F5B] bg-[#E8F4EF]" : "border-[#38d49c] bg-[#12261e]"
            : isPaper ? "border-[#DFD4BF] bg-white/80" : "border-[#322920] bg-[#191511] hover:border-[#564532]";
          return (
            <button key={l.key} type="button" onClick={() => seek(l.startSec)} className={`block w-full rounded-lg border px-3.5 py-2 text-left cursor-pointer ${cls}`}>
              <span className="mr-2 text-xs font-bold uppercase tracking-wider" style={{ color: l.color }}>
                {l.speaker}:
              </span>
              <span className="text-sm">{l.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
