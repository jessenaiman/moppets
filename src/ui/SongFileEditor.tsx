/**
 * Direct `.song` lead-sheet editor (CHIMERA's `WordsEditor` + VexFlow phrase staff):
 * edits `songs/<id>.song` lyrics, melisma holds (`_`), note splits, and scale-degree pitches,
 * checking syllable alignment through CMUdict and saving straight to `songs/<id>.song` + `.mid`.
 */
import { Fragment, useEffect, useState } from "react";
import { g2p } from "../audio/g2p.ts";
import { auditionNote } from "../choir/live.ts";
import { checkSung, holdAt, holdFix, lineStarts, splitFix, splitNote, unholdAt } from "../choir/songCheck.ts";
import type { Line, Section, Sung } from "../choir/songbook.ts";
import { sheetWords, type SongFile } from "../choir/songFile.ts";
import { currentFile, useMoppet } from "../choir/store.ts";
import { studio404Name } from "../choir/studio404.ts";
import { beatSeconds } from "../choir/timeline.ts";
import type { ScoreInkTheme } from "./ChoirScore.tsx";
import { VexStaffLine, type StaffNoteItem } from "./StaffEditor.tsx";

function NoteStrip({
  s,
  syllables,
  diff,
  onHold,
  onUnhold,
  onSplit,
}: {
  s: Sung;
  syllables: string[];
  diff: number;
  onHold: (k: number) => void;
  onUnhold: (k: number) => void;
  onSplit: (i: number) => void;
}) {
  const total = Math.max(1, s.rhythm.reduce((a, b) => a + b, 0));
  const lo = Math.min(...s.degrees);
  const hi = Math.max(...s.degrees);
  const span = Math.max(1, hi - lo);
  let at = 0;
  return (
    <div className="note-strip" aria-label="The line's notes and the syllable each sings">
      <div className="note-scroll">
        <div className="note-row" style={{ minWidth: `${total * 64}px` }}>
          {s.degrees.map((d, i) => {
            const left = (at / total) * 100;
            const width = (s.rhythm[i] / total) * 100;
            at += s.rhythm[i];
            const syl = syllables[i];
            const empty = syl === undefined;
            const hold = syl === "~";
            const act =
              empty && i > 0
                ? () => onHold(i - 1)
                : hold
                  ? () => onUnhold(i)
                  : diff > 0 && s.rhythm[i] >= 0.5
                    ? () => onSplit(i)
                    : undefined;
            const title = empty
              ? i > 0
                ? `No syllable: click to hold "${syllables[i - 1] ?? ""}" over this note`
                : "No syllable"
              : hold
                ? "Held from the syllable before: click to let go"
                : act
                  ? "Click to split this note in two (for a syllable with no note)"
                  : `${syl}, ${s.rhythm[i]} beat${s.rhythm[i] === 1 ? "" : "s"}`;
            return (
              <button
                key={i}
                type="button"
                className={`note${empty ? " empty" : ""}${hold ? " hold" : ""}${act ? " act" : ""}`}
                style={{ left: `${left}%`, width: `${width}%`, bottom: `${((d - lo) / span) * 60}%` }}
                onClick={act}
                disabled={!act}
                title={title}
              >
                {empty ? "" : hold ? "–" : syl}
              </button>
            );
          })}
        </div>
      </div>
      {diff > 0 && (
        <span className="extra" title="Syllables with no note: shorten the words, or click a note to split it">
          + {syllables.slice(s.degrees.length).join(" ")}
        </span>
      )}
    </div>
  );
}

export function SongFileEditor({ inkTheme = "paper", zoom = 100 }: { inkTheme?: ScoreInkTheme; zoom?: number }) {
  const lesson = useMoppet((s) => s.lesson);
  const piece = useMoppet((s) => s.piece);
  const studio404 = useMoppet((s) => s.studio404);
  const shiftTrackNote = useMoppet((s) => s.shiftTrackNote);
  const songEdits = useMoppet((s) => s.songEdits);
  const editSongFile = useMoppet((s) => s.editSongFile);
  const voices = useMoppet((s) => s.voices);
  const status = useMoppet((s) => s.status);

  const [dictionary, setDictionary] = useState(g2p.loaded);
  const [selNote, setSelNote] = useState<{ key: string; idx: number } | null>(null);

  useEffect(() => {
    if (!dictionary) void g2p.load().then(() => setDictionary(true), () => setDictionary(true));
  }, [dictionary]);

  // Re-evaluate whenever lesson or songEdits changes
  void songEdits;
  const cur = currentFile(lesson);
  if (!cur) {
    return (
      <div className="p-4 text-xs text-[#B7AEA0]">
        This performance is procedurally generated (no <code>songs/*.song</code> file to edit).
      </div>
    );
  }

  const name = (id: string | undefined, fallback: string) => {
    const target = id ?? fallback;
    const v = voices.find((x) => x.id === target);
    return v ? (studio404 ? studio404Name(v.id, v.name) : v.name) : target;
  };

  const f = cur.parsed;
  const isPaper = inkTheme === "paper";
  const wrapClass = `min-h-0 flex-1 overflow-y-auto p-3.5 space-y-4 ${
    isPaper ? "bg-[#FAF5E8] text-[#1E1914]" : "bg-[#141311] text-[#F4EFE6]"
  }`;
  const inputClass = `w-full rounded-md border px-2.5 py-1.5 text-sm font-medium ${
    isPaper
      ? "border-[#CBBFA8] bg-white text-[#1E1914] focus:border-[#D99B38]"
      : "border-[#3B362E] bg-[#1D1B18] text-[#F4EFE6] focus:border-[#D9A75C]"
  }`;

  if (f.kind === "skit") {
    return (
      <div className={wrapClass} data-testid="song-file-editor">
        <p className="text-xs opacity-75">
          Editing <code>songs/{cur.file}</code> — changes play live on stage.
        </p>
        {f.skit.scenes.map((scene, si) => (
          <section key={si} className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#D99B38]">Scene {si + 1}</h3>
            {scene.map((l, li) => (
              <label key={li} className="flex items-center gap-2 text-xs">
                <b className="w-24 shrink-0">{name(l.who, l.who)}</b>
                <input
                  className={inputClass}
                  value={l.say}
                  onChange={(e) =>
                    editSongFile((x) => void (x.kind === "skit" && (x.skit.scenes[si]![li]!.say = sheetWords(e.target.value))))
                  }
                />
              </label>
            ))}
          </section>
        ))}
      </div>
    );
  }

  if (f.kind === "round") {
    return (
      <div className={wrapClass} data-testid="song-file-editor">
        <p className="text-xs opacity-75">
          Editing <code>songs/{cur.file}</code> — four lines of eight syllables plus one final word.
        </p>
        {f.sets.map((set, si) => (
          <section key={set.id} className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#D99B38]">{set.title}</h3>
            {[...set.lines, set.last].map((words, li) => (
              <label key={li} className="flex items-center gap-2 text-xs">
                <b className="w-24 shrink-0">{li === set.lines.length ? "Last word" : `Line ${li + 1}`}</b>
                <input
                  className={inputClass}
                  value={words}
                  onChange={(event) =>
                    editSongFile((file) => {
                      if (file.kind !== "round") return;
                      const target = file.sets[si]!;
                      const next = sheetWords(event.target.value);
                      if (li === target.lines.length) target.last = next;
                      else target.lines = target.lines.map((line, index) => (index === li ? next : line));
                    })
                  }
                />
              </label>
            ))}
          </section>
        ))}
      </div>
    );
  }

  const song = f.song;
  const starts = lineStarts(song);
  const sections = [...new Set(song.sections)];
  const repeats = (sec: Section) => song.sections.filter((x) => x === sec).length;
  const at = (x: SongFile, si: number, li: number, ai: number | null): Sung => {
    const l = [...new Set((x as Extract<SongFile, { kind: "song" }>).song.sections)][si]!.lines[li] as Line;
    return ai === null ? l : l.with![ai]!;
  };
  const change = (si: number, li: number, ai: number | null, apply: (s: Sung) => void) =>
    editSongFile((x) => void (x.kind === "song" && apply(at(x, si, li, ai))));

  const renderLine = (s: Sung, start: number | undefined, si: number, li: number, ai: number | null) => {
    const check = dictionary ? checkSung(s, start) : null;
    const diff = check ? check.syllables.length - check.notes : 0;
    const split = check && check.syllables.length && diff > 0 ? splitFix(s, diff) : null;
    const whoId = s.who ?? song.lead;
    const lineVoice = voices.find((v) => v.id === whoId) ?? voices[0]!;
    const lineTrack = piece.tracks.find((t) => t.id === whoId);
    const targetAi = ai ?? -1;
    const seenNi = new Set<number>();
    const staffItems: StaffNoteItem[] = [];
    if (lineTrack) {
      lineTrack.events.forEach((ev, evIdx) => {
        if (!ev.src || ev.src[0] !== si || ev.src[1] !== li || ev.src[2] !== targetAi) return;
        const ni = ev.src[3];
        if (seenNi.has(ni)) return;
        seenNi.add(ni);
        const syl = check?.syllables[ni];
        staffItems.push({
          beat: ev.beat,
          beats: ev.beats,
          midi: ev.midi,
          syllable: syl === "~" ? "–" : (syl ?? ""),
          index: evIdx,
          canEdit: true,
        });
      });
    }
    const lineKey = `${si}-${li}-${targetAi}`;
    return (
      <div
        key={`${li}-${ai}`}
        className={`rounded-lg border p-2.5 space-y-2 ${ai !== null ? "ml-4" : ""} ${
          isPaper ? "border-[#DFD4BF] bg-white/80" : "border-[#2E2B26] bg-[#1A1815]"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-xs font-bold text-[#D99B38]">
            {ai !== null ? "+ " : ""}
            {name(s.who, song.lead)}
          </b>
          <input
            aria-label={`Lyrics for ${name(s.who, song.lead)}`}
            className={`flex-1 min-w-[200px] ${inputClass}`}
            value={s.words}
            aria-invalid={check ? !check.ok : undefined}
            onChange={(e) => change(si, li, ai, (x) => void (x.words = sheetWords(e.target.value)))}
          />
          {check && (
            <small className={`text-xs font-semibold ${check.ok ? "text-[#059669]" : "text-[#DC2626]"}`}>
              {check.ok ? `${check.notes} notes ✓` : check.problem}
            </small>
          )}
          {check && check.syllables.length > 0 && diff < 0 && (
            <button
              type="button"
              className="rounded border border-[#D9A75C] px-2 py-0.5 text-xs font-semibold cursor-pointer"
              onClick={() => change(si, li, ai, (x) => void (x.words = holdFix(x.words, -diff)))}
            >
              Hold last word ({-diff + 1} notes)
            </button>
          )}
          {split && (
            <button
              type="button"
              className="rounded border border-[#D9A75C] px-2 py-0.5 text-xs font-semibold cursor-pointer"
              onClick={() => change(si, li, ai, (x) => void Object.assign(x, splitFix(x, diff)))}
            >
              Split {diff > 1 ? `${diff} notes` : "note"}
            </button>
          )}
        </div>
        {staffItems.length > 0 && (
          <VexStaffLine
            compact
            inkTheme={inkTheme}
            zoom={zoom}
            events={staffItems}
            piece={piece}
            voice={lineVoice}
            selectedIndex={selNote?.key === lineKey ? selNote.idx : null}
            onSelect={(idx) => {
              setSelNote({ key: lineKey, idx });
              const item = staffItems.find((n) => n.index === idx);
              if (item) void auditionNote(lineVoice, item.midi, item.syllable, item.beats * beatSeconds(piece) * 1000);
            }}
            onShift={(idx, steps) => {
              setSelNote({ key: lineKey, idx });
              const item = staffItems.find((n) => n.index === idx);
              const nextMidi = shiftTrackNote(whoId, idx, steps);
              if (item && nextMidi !== null) void auditionNote(lineVoice, nextMidi, item.syllable, item.beats * beatSeconds(piece) * 1000);
            }}
          />
        )}
        {check && (
          <NoteStrip
            s={s}
            syllables={check.syllables}
            diff={diff}
            onHold={(k) => change(si, li, ai, (x) => void (x.words = holdAt(x.words, k) ?? x.words))}
            onUnhold={(k) => change(si, li, ai, (x) => void (x.words = unholdAt(x.words, k) ?? x.words))}
            onSplit={(i) => change(si, li, ai, (x) => void Object.assign(x, splitNote(x, i) ?? {}))}
          />
        )}
      </div>
    );
  };

  return (
    <div className={`words-editor ${wrapClass}`} data-testid="song-file-editor">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs opacity-80">
        <span>
          <code>songs/{cur.file}</code> — click or drag notes on the staff (or ↑/↓) to shift pitch; edit words or click syllable blocks to hold (<code>_</code>) or split notes.
        </span>
        {status && <span className="font-semibold text-[#D99B38]">{status}</span>}
      </div>
      {!dictionary && <p className="text-xs">Loading pronouncing dictionary…</p>}
      {sections.map((sec, si) => (
        <section key={si} className="space-y-2">
          <h3 className="border-b border-current/15 pb-1 text-xs font-bold uppercase tracking-wider text-[#D99B38]">
            {sec.name ?? `Section ${si + 1}`}
            {sec.choir ? " · choir" : ""}
            {repeats(sec) > 1 ? ` · sung ${repeats(sec)}×` : ""}
          </h3>
          {sec.lines.map((l, li) =>
            "rest" in l ? (
              <p key={li} className="text-xs italic opacity-70">
                rest {l.rest} beats
              </p>
            ) : (
              <Fragment key={li}>
                {renderLine(l, starts.get(l), si, li, null)}
                {(l.with ?? []).map((a, ai) => renderLine(a, undefined, si, li, ai))}
              </Fragment>
            ),
          )}
        </section>
      ))}
    </div>
  );
}
