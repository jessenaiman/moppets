import { useState } from "react";
import { useAudio } from "../../audio/audio.ts";
import { GM_INSTRUMENT_PRESETS, gmLiveNoteOff, gmLiveNoteOn } from "../../audio/gmSynth.ts";
import { auditionNote, liveNoteOff, liveNoteOn, offerStaffMidi, PAD_VOWELS, padVowel } from "../../choir/live.ts";
import { noteName } from "../../choir/music.ts";
import { useController, useLive, useMoppet } from "../choirStores.ts";
import { BLACK_KEY_OFFSETS, WHITE_KEY_OFFSETS } from "./launchkeyData.ts";

function useKeyAction(setHeldVirtual: React.Dispatch<React.SetStateAction<number[]>>) {
  const playTarget = useController((s) => s.playTarget);
  const gmPresetId = useController((s) => s.gmPresetId);
  const liveMode = useLive((s) => s.mode);
  const voices = useMoppet((s) => s.voices);
  const selected = useMoppet((s) => s.selected);
  const gm = GM_INSTRUMENT_PRESETS.find((p) => p.id === gmPresetId) ?? GM_INSTRUMENT_PRESETS[0]!;

  return (midiNote: number, down: boolean) => {
    if (!down) {
      setHeldVirtual((p) => p.filter((k) => k !== midiNote));
      if (playTarget === "gm") gmLiveNoteOff(gm.isDrums ? 9 : gm.channel, midiNote); else liveNoteOff(midiNote);
      return;
    }
    setHeldVirtual((p) => (p.includes(midiNote) ? p : [...p, midiNote]));
    void useAudio.getState().start();
    if (offerStaffMidi(midiNote, 100)) return;
    if (playTarget === "gm") { gmLiveNoteOn(gm.channel, gm.program, Boolean(gm.isDrums), midiNote, 102); return; }
    if (liveMode === "off" && voices[selected]) void auditionNote(voices[selected], midiNote, "la", 320);
    else liveNoteOn(midiNote, 100, 0);
  };
}

function KeybedKeys({ baseMidi, activeNotes, onKey }: { baseMidi: number; activeNotes: Set<number>; onKey: (midi: number, down: boolean) => void }) {
  return (
    <div className="overflow-hidden rounded-lg border border-[#4a3c2d] bg-[#090806] p-1 shadow-[inset_0_3px_8px_rgba(0,0,0,0.85)] select-none">
      <div className="desk-keybed-felt rounded-t-sm" aria-hidden="true" />
      <div className="relative">
        <div className="flex gap-[2px]">
          {WHITE_KEY_OFFSETS.map((k) => {
            const midi = baseMidi + k.offset;
            const octave = Math.floor(midi / 12) - 1;
            const on = activeNotes.has(midi);
            return (
              <button key={midi} type="button" data-testid={`midi-key-${midi}`} aria-label={`${k.name}${octave}`}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onKey(midi, true); }}
                onPointerUp={() => onKey(midi, false)} onPointerCancel={() => onKey(midi, false)} onLostPointerCapture={() => onKey(midi, false)}
                className={`flex h-[106px] flex-1 items-end justify-center rounded-b-[4px] border pb-1 font-mono text-[10px] font-bold transition cursor-pointer ${
                  on ? "border-[#38d49c] bg-[#38d49c] text-[#061811]" : "border-[#998c77] border-b-[3px] border-b-[#a8987e] bg-gradient-to-b from-[#ede1ca] to-[#f8f0df] text-[#282017] hover:from-[#fff6e5]"
                }`}>
                {k.isC ? `C${octave}` : ""}
              </button>
            );
          })}
        </div>
        {BLACK_KEY_OFFSETS.map((k) => {
          const midi = baseMidi + k.offset;
          const on = activeNotes.has(midi);
          return (
            <button key={midi} type="button" data-testid={`midi-key-${midi}`} aria-label={`${k.name}${Math.floor(midi / 12) - 1}`}
              style={{ left: `${k.leftPct}%`, width: "4.6%" }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onKey(midi, true); }}
              onPointerUp={() => onKey(midi, false)} onPointerCancel={() => onKey(midi, false)} onLostPointerCapture={() => onKey(midi, false)}
              className={`absolute top-0 z-10 flex h-[62px] items-end justify-center rounded-b-[3px] border pb-1 font-mono text-[7px] font-bold shadow-[0_3px_5px_rgba(0,0,0,0.75)] transition cursor-pointer ${
                on ? "border-[#6be5b8] bg-[#38d49c] text-[#061811]" : "border-[#5e4b34] bg-gradient-to-b from-[#342a21] to-[#17120e] text-[#f0c16e] hover:from-[#44372b]"
              }`} />
          );
        })}
      </div>
    </div>
  );
}

export function PlayableKeybed25({ octaveOffset, recordArmed }: { octaveOffset: number; recordArmed: boolean }) {
  const [heldVirtual, setHeldVirtual] = useState<number[]>([]);
  const heldMidiKeys = useController((s) => s.heldMidiKeys);
  const controllerLast = useController((s) => s.last);
  const liveLast = useLive((s) => s.last);
  const liveMode = useLive((s) => s.mode);
  const playTarget = useController((s) => s.playTarget);
  const heldLiveNotes = useLive((s) => s.heldNotes);
  const piece = useMoppet((s) => s.piece);
  const baseMidi = Math.max(24, Math.min(72, 48 + octaveOffset * 12));
  const topOct = Math.floor((baseMidi + 24) / 12) - 1;
  const botOct = Math.floor(baseMidi / 12) - 1;
  const activeNotes = new Set([...heldMidiKeys, ...heldLiveNotes, ...heldVirtual]);
  const onKey = useKeyAction(setHeldVirtual);
  const statusLine = activeNotes.size > 0
    ? [...activeNotes].map((n) => noteName(n, piece.key, piece.mode)).join(" ")
    : controllerLast || liveLast || (recordArmed ? "Rec armed — press keys to write notes" : "25-key bed ready");

  return (
    <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#d9a453]">
          Keys · C{botOct}–C{topOct}{recordArmed ? " · REC" : ""}
        </span>
        <span className={`truncate font-mono text-[10px] ${activeNotes.size > 0 ? "text-[#6be5b8]" : recordArmed ? "text-[#ffb4a3]" : "text-[var(--desk-ink-faint)]"}`}>
          {statusLine}
        </span>
      </div>
      <KeybedKeys baseMidi={baseMidi} activeNotes={activeNotes} onKey={onKey} />
      {playTarget === "voice" && liveMode === "puppet" && (
        <div className="flex flex-wrap gap-1">
          {PAD_VOWELS.map(([ipa, label], idx) => (
            <button key={ipa} type="button" onClick={() => padVowel(idx)} className="rounded border border-[#413529] bg-[#120f0c] px-1.5 py-0.5 font-mono text-[10px] text-[#f0c16e] hover:border-[#d9a453] cursor-pointer">{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
