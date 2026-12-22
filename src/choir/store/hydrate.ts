import { noteName } from "../music.ts";
import { SKITS } from "../skits.ts";
import { buildSong, SONGBOOK } from "../songbook.ts";
import { hydrateDraftSheets } from "../songs.ts";
import { CAST as defaults, type MoppetVoice } from "../voices.ts";
import { applyTempo, filterSavedEdits, parseSavedVoices, resolveValidLesson, scoreFor, selectLeadIndex } from "./helpers.ts";
import { ports, ROUND_BPM, SCHOOL_BPM } from "./types.ts";

export function hydrateMoppetStore(requestedLesson?: string | null): void {
  if (ports.storage) {
    for (const f of hydrateDraftSheets(ports.storage.loadDrafts())) {
      if (f.kind === "song" && !SONGBOOK.some((s) => s.id === f.id)) {
        SONGBOOK.push({ id: f.id, tab: f.song.title, song: f.song, make: () => buildSong(f.song) });
      } else if (f.kind === "skit" && !SKITS.some((s) => s.id === f.id)) {
        SKITS.push(f.skit);
      }
    }
  }
  const voices = ports.storage ? parseSavedVoices(ports.storage.loadVoices()) : (structuredClone(defaults) as MoppetVoice[]);
  const songEdits = ports.storage ? filterSavedEdits(ports.storage.loadEdits()) : {};
  const lesson = resolveValidLesson(requestedLesson);
  const cur = ports.getState();
  const bpm = lesson === "round" ? ROUND_BPM : SCHOOL_BPM;
  const { piece, baseBpm } = applyTempo(
    scoreFor({ ...cur, lesson, bpm, mode: lesson === "round" ? "major" : cur.mode }, { edits: songEdits, voices }),
    cur.tempoScale,
  );
  ports.setState({ voices, songEdits, lesson, bpm, baseBpm, piece, selected: selectLeadIndex(piece, voices) });
}

export function handleMelodyStepEdit(midi: number, index: number): { nextIndex: number; label: string } | null {
  const s = ports.getState();
  const id = s.voices[s.selected]?.id;
  const track = s.piece.tracks.find((t) => t.id === id) ?? s.piece.tracks[0];
  if (!track || !track.events.length) return null;
  const idx = Math.max(0, Math.min(track.events.length - 1, index));
  s.editNotePitch(track.id, idx, midi);
  const nextIndex = (idx + 1) % track.events.length;
  return { nextIndex, label: `${track.id} note ${idx + 1}/${track.events.length} → ${noteName(midi, s.piece.key, s.piece.mode)}` };
}
