/**
 * Novation Launchkey Mini MK3 1:1 Hardware Mirror + CHIMERA Vocal Synth Surface:
 *  - Powered 100% by `@chimera/ui/midi.ts` + `@chimera/wasm/engine.ts` (`BEAT_SOUNDS`, `ARTIC_SPECS`)
 *  - Syncs physical Launchkey Mini MK3 DAW-mode RGB pad LEDs (`setPadLights` / `padSwatch`)
 *  - Mirrors physical MK3 layout: Left Pitch & Mod (CC 1) capacitive touch strips + Octave/Track/Transport,
 *    Top-Right 1×8 Rotary Pots (CC 21–28), Middle-Right 2×8 Backlit RGB Pads + ▶ Scene / Stop·Solo·Mute,
 *    and Bottom 25-Key Mini Manual (`C3–C5`) lighting up live across all CHIMERA modes.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BEAT_SOUNDS } from "@chimera/wasm/engine.ts";
import { X } from "lucide-react";
import { useAudio } from "../audio/audio.ts";
import {
  applyControl,
  BOTTOM_PAD_LABELS,
  CONTROLS,
  getOnstagePadSlots,
  handleControl,
  stepOnstageSinger,
  touchControl,
  triggerPad,
  useController,
  type ControlKey,
  type LaunchkeyKnobMode,
  type LaunchkeyPadMode,
} from "../choir/controller.ts";
import { play, useEnsemble } from "../choir/ensemble.ts";
import {
  auditionNote,
  liveBeatboxKey,
  liveNoteOff,
  liveNoteOn,
  MOUTH,
  moveMouth,
  setLivePitchBend,
  useLive,
  type LiveMode,
} from "../choir/live.ts";
import { noteName } from "../choir/music.ts";
import { useMoppet } from "../choir/store.ts";
import { studio404Name } from "../choir/studio404.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { MAX_VOICE_LEVEL, saveVoiceMix, setVoiceLevel, useVoiceLevels } from "../choir/voiceLevels.ts";
import type { MoppetVoice } from "../choir/voices.ts";
import { midiSupported, padSwatch, setPadLights } from "./midi.ts";

const KEYMAP: Record<string, number> = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ";": 16 };
const SEMIS_TO_KEY: Readonly<Record<number, string>> = { 0: "A", 1: "W", 2: "S", 3: "E", 4: "D", 5: "F", 6: "T", 7: "G", 8: "Y", 9: "H", 10: "U", 11: "J", 12: "K", 13: "O", 14: "L", 15: "P", 16: ";" };
const KEY_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const DRUM_PAD_NOTES = [40, 41, 42, 43, 48, 49, 50, 51, 36, 37, 38, 39, 44, 45, 46, 47] as const;
const BEAT_NOTE_MAP: Readonly<Record<number, string>> = { 36: "B", 37: "K", 38: "Pf", 39: "!", 40: "^K", 41: "P!", 42: "t", 44: "t", 45: "P!", 46: "tss", 48: "m", 49: "kch", 50: "m", 51: "k" };
const BOTTOM_STAGE_COLORS = ["#34D399", "#57D3E8", "#F87171", "#D9A75C", "#F472B6", "#FBBF24", "#60A5FA", "#A78BFA"] as const;
const BEAT_COLORS = ["#F97316", "#38BDF8", "#34D399", "#FACC15", "#FB7185", "#A78BFA", "#2DD4BF", "#F59E0B"] as const;

const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const noteLabel = (m: number) => `${KEY_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const shortLabel = (s: string) => s.split(/[:(]/)[0]!.trim();

function isTypingTarget(el: EventTarget | null): boolean {
  const h = (el as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
  return Boolean(h && (h.tagName === "INPUT" || h.tagName === "TEXTAREA" || h.tagName === "SELECT" || h.isContentEditable));
}

function synthControlSpec(v: MoppetVoice, key: ControlKey) {
  const spec = CONTROLS.find((c) => c[0] === key);
  if (!spec) return { label: key, norm: 0.5, text: "—", setNorm: (_u: number) => {} };
  const [, label, min, max, step, unit, group] = spec;
  const raw =
    group === "size" ? (v.size ?? 1)
    : group === "body" ? v.body[key as keyof MoppetVoice["body"]]
    : group === "artic" ? v.artic[key as keyof MoppetVoice["artic"]]
    : ((v.source as unknown as Record<string, number>)[key] ?? min);
  return {
    label: shortLabel(label),
    norm: clamp((raw - min) / Math.max(1e-6, max - min), 0, 1),
    text: `${raw.toFixed(step >= 0.05 ? 1 : 2)}${unit}`,
    setNorm: (u: number) => {
      const snapped = Math.round((min + clamp(u, 0, 1) * (max - min)) / step) * step;
      applyControl(key, +snapped.toFixed(4));
    },
  };
}

export function MidiConnectButton({ onConnect }: { onConnect?: () => void } = {}) {
  const { midi, setMidi } = useController();
  if (!midiSupported()) return null;
  const on = midi.status === "on";
  const primary = midi.inputs.find((n) => /launchkey/i.test(n)) ?? midi.inputs[0] ?? "";
  const cleanName = primary.replace(/\s+(MIDI|DAW).*$/i, "").trim();
  const status = midi.status === "connecting" ? "Connecting…" : midi.status === "denied" ? "Blocked" : on ? (cleanName || "Connected") : "MIDI";
  return (
    <button
      type="button"
      data-testid="midi-connect-button"
      aria-pressed={on}
      onClick={() => {
        const next = !on;
        setMidi(next);
        if (next) onConnect?.();
      }}
      title={on && midi.inputs.length ? `Connected: ${midi.inputs.join(", ")}` : "Connect Novation Launchkey Mini MK3 / Web MIDI"}
      className={`inline-flex h-9 max-w-[195px] items-center gap-1.5 truncate rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
        on ? "border-[#34D399]/70 bg-[#182922] text-[#F4EFE6]" : "border-[#3B362E] bg-[#121110] text-[#B7AEA0] hover:border-[#D9A75C] hover:text-[#F4EFE6]"
      }`}
    >
      <span className={`size-2 shrink-0 rounded-full ${on ? "bg-[#34D399] shadow-[0_0_6px_#34D399]" : "bg-[#6A6359]"}`} />
      <span className="truncate">{on ? status : "MIDI"}</span>
    </button>
  );
}

function TouchStrip({ label, value, bipolar, accent, onChange, onRelease }: { label: string; value: number; bipolar?: boolean; accent: string; onChange: (v: number) => void; onRelease?: () => void }) {
  const ref = useRef<HTMLDivElement>(null), drag = useRef(false);
  const pct = clamp(bipolar ? (value + 1) / 2 : value, 0, 1) * 100;
  const move = (clientY: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const u = clamp(1 - (clientY - r.top) / Math.max(1, r.height), 0, 1);
    onChange(bipolar ? u * 2 - 1 : u);
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={`${label} touch strip`}
        aria-valuemin={bipolar ? -100 : 0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); move(e.clientY); }}
        onPointerMove={(e) => { if (drag.current) move(e.clientY); }}
        onPointerUp={() => { drag.current = false; onRelease?.(); }}
        onPointerCancel={() => { drag.current = false; onRelease?.(); }}
        className="relative h-28 w-7 cursor-ns-resize touch-none select-none overflow-hidden rounded border border-[#3E3932] bg-[#090807] shadow-inner"
      >
        <div className="pointer-events-none absolute inset-x-1.5 inset-y-2 flex flex-col justify-between opacity-25">
          {Array.from({ length: 9 }, (_, i) => <span key={i} className="h-px w-full bg-[#D6CEC0]" />)}
        </div>
        {bipolar && <span className="pointer-events-none absolute inset-x-1 top-1/2 h-px bg-[#D9A75C]/60" />}
        <span className="pointer-events-none absolute inset-x-0.5 bottom-0 opacity-25" style={{ height: `${pct}%`, backgroundColor: accent }} />
        <span className="pointer-events-none absolute inset-x-0.5 h-2 -translate-y-1/2 rounded-xs shadow" style={{ bottom: `calc(${pct}% - 4px)`, backgroundColor: accent }} />
      </div>
      <span className="font-mono text-[10px] font-bold tracking-wider uppercase text-[#B7AEA0]">{label}</span>
    </div>
  );
}

function LaunchkeyPot({ index, cc, label, valueText, norm, color, lit, learning, onLearn, onChange }: { index: number; cc: number; label: string; valueText: string; norm: number; color: string; lit: boolean; learning?: boolean; onLearn?: () => void; onChange: (u: number) => void }) {
  const drag = useRef<{ y: number; x: number; start: number } | null>(null);
  const angle = -135 + clamp(norm, 0, 1) * 270;
  return (
    <div data-testid={`lk-knob-${index + 1}`} className="flex min-w-0 flex-col items-center gap-0.5 rounded-lg border border-[#2C2924] bg-[#121110] px-1.5 py-1.5">
      <div className="flex w-full items-center justify-between text-[9px] font-mono text-[#8E8577]">
        <span>CC{cc}</span>
        {onLearn ? (
          <button type="button" onClick={onLearn} className={`rounded px-1 cursor-pointer ${learning ? "bg-[#F97316] text-white font-bold" : "hover:text-[#F4EFE6]"}`}>
            {learning ? "Turn…" : "Learn"}
          </button>
        ) : (
          <span>K{index + 1}</span>
        )}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Knob ${index + 1}: ${label}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(norm * 100)}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, x: e.clientX, start: norm }; touchControl("knob", index); }}
        onPointerMove={(e) => { if (!drag.current) return; onChange(clamp(drag.current.start + (drag.current.x - e.clientX === 0 ? 0 : (e.clientX - drag.current.x) / 150) + (drag.current.y - e.clientY) / 120, 0, 1)); }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        style={{ boxShadow: lit ? `0 0 0 2px ${color}, 0 0 12px ${color}66` : "inset 0 2px 4px rgba(0,0,0,0.8)" }}
        className="relative my-0.5 size-9 cursor-ns-resize touch-none rounded-full border-2 border-[#4A443B] bg-gradient-to-b from-[#35312B] to-[#171512]"
      >
        <span
          className="pointer-events-none absolute left-1/2 top-1 h-3 w-0.5 -ml-px rounded-full"
          style={{ backgroundColor: color, transformOrigin: "50% 13px", transform: `rotate(${angle}deg)` }}
        />
      </div>
      <span className="w-full truncate text-center text-[10px] font-semibold text-[#EFE8DA]" title={label}>{label}</span>
      <span className="font-mono text-[9.5px] tabular-nums" style={{ color }}>{valueText}</span>
    </div>
  );
}

export function ChimeraMidiKeys({ onClose }: { onClose?: () => void } = {}) {
  const { piece, voices, selected, studio404 } = useMoppet();
  const curVoice = voices[selected]!;
  const singerName = studio404 ? studio404Name(curVoice.id, curVoice.name) : curVoice.name;

  const { mode, setMode, syllables, next, heldNotes, mouth } = useLive();
  const { bend, mod, knobMode, setKnobMode, padMode, setPadMode, map, learning, learn, last: midiLast, midi: midiState, touched, heldMidiKeys } = useController();
  const voiceLevelsMap = useVoiceLevels((s) => s.levels);
  const stageTime = useEnsemble((s) => s.time);

  const [nowTick, setNowTick] = useState(0);
  useEffect(() => {
    if (!touched) return;
    setNowTick(performance.now());
    const id = setTimeout(() => setNowTick(performance.now()), 560);
    return () => clearTimeout(id);
  }, [touched]);
  const isLit = (what: "knob" | "pad" | "key", n: number) => Boolean(touched && touched.what === what && touched.n === n && nowTick - touched.at < 550);

  const padSlots = useMemo(() => getOnstagePadSlots(), [piece, voices, studio404]);
  const octaveRef = useRef(0);
  const [octave, setOctave] = useState(0);
  const byPointer = useRef(new Map<number, number>());
  const baseMidi = 48 + octave * 12;

  // Build 1×8 Launchkey Mini MK3 Rotary Knobs (CC 21–28)
  const knobs = useMemo(() => {
    return Array.from({ length: 8 }, (_, i) => {
      const cc = 21 + i;
      if (knobMode === "mouth" || mode === "puppet") {
        const [mKey, lo, hi, mLabel] = MOUTH[i]!;
        const val = mouth[mKey] ?? lo;
        const norm = clamp((val - lo) / Math.max(1e-6, hi - lo), 0, 1);
        return { cc, label: shortLabel(mLabel), valueText: `${Math.round(norm * 100)}%`, norm, color: "#38BDF8", onChange: (u: number) => { moveMouth(mKey, clamp(u, 0, 1)); touchControl("knob", i); } };
      }
      if (knobMode === "mixer") {
        const slot = padSlots[i];
        if (!slot) return { cc, label: `Slot ${i + 1}`, valueText: "—", norm: 0, color: "#57524A", onChange: () => {} };
        const lvl = voiceLevelsMap[slot.id] ?? 1;
        return {
          cc, label: slot.name, valueText: `${Math.round(lvl * 100)}%`, norm: clamp(lvl / MAX_VOICE_LEVEL, 0, 1), color: slot.color,
          onChange: (u: number) => { setVoiceLevel(slot.id, clamp(u, 0, 1) * MAX_VOICE_LEVEL); touchControl("knob", i); },
        };
      }
      if (i === 0) {
        const lvl = voiceLevelsMap[curVoice.id] ?? 1;
        return {
          cc, label: `${singerName} Vol`, valueText: `${Math.round(lvl * 100)}%`, norm: clamp(lvl / MAX_VOICE_LEVEL, 0, 1), color: "#34D399",
          onChange: (u: number) => { setVoiceLevel(curVoice.id, clamp(u, 0, 1) * MAX_VOICE_LEVEL); touchControl("knob", 0); },
        };
      }
      const key = map[cc] ?? ("brightness" as ControlKey);
      const ctrl = synthControlSpec(curVoice, key);
      return {
        cc, label: ctrl.label, valueText: ctrl.text, norm: ctrl.norm, color: "#D9A75C",
        learning: learning === key, onLearn: () => learn(key),
        onChange: (u: number) => { ctrl.setNorm(u); touchControl("knob", i); },
      };
    });
  }, [knobMode, mode, mouth, padSlots, voiceLevelsMap, curVoice, singerName, map, learning, learn]);

  // Build 2×8 Launchkey Mini MK3 Backlit RGB Pads (0..7 Top Row, 8..15 Bottom Row) + Sync Physical LEDs!
  const pads = useMemo(() => {
    return Array.from({ length: 16 }, (_, i) => {
      if (padMode === "beatbox") {
        const gmNote = DRUM_PAD_NOTES[i]!;
        const sym = BEAT_NOTE_MAP[gmNote] ?? "B";
        const spec = BEAT_SOUNDS.find((b) => b.id === sym);
        const sw = padSwatch(BEAT_COLORS[i % BEAT_COLORS.length]!);
        return {
          i, title: sym, sub: sym === "m" ? `Hum ${gmNote}` : (spec?.name ?? "Drum"),
          swatchIdx: sw.index, color: sw.color, selected: false,
          fire: () => { void useAudio.getState().start(); liveBeatboxKey(gmNote, 110, true); touchControl("pad", i); },
        };
      }
      if (i < 8) {
        const slot = padSlots[i];
        if (!slot) return { i, title: `Pad ${i + 1}`, sub: "Empty", swatchIdx: 1, color: "#4A443B", selected: false, fire: () => triggerPad(i) };
        const sw = padSwatch(slot.color);
        const pct = Math.round((voiceLevelsMap[slot.id] ?? 1) * 100);
        return { i, title: slot.name, sub: `${pct}%`, swatchIdx: sw.index, color: sw.color, selected: slot.voiceIndex === selected, fire: () => triggerPad(i) };
      }
      const label = BOTTOM_PAD_LABELS[i - 8]!;
      const sw = padSwatch(BOTTOM_STAGE_COLORS[i - 8]!);
      return { i, title: label, sub: i < 12 ? "Transport" : "Action", swatchIdx: sw.index, color: sw.color, selected: false, fire: () => triggerPad(i) };
    });
  }, [padMode, padSlots, voiceLevelsMap, selected]);

  const padSignature = pads.map((p) => p.swatchIdx).join(",");
  useEffect(() => {
    setPadLights(padSignature.split(",").map(Number));
  }, [padSignature, midiState.status]);

  const startKey = (midi: number, velocity = 96) => {
    void useAudio.getState().start();
    touchControl("key", midi);
    if (useLive.getState().mode === "off") void auditionNote(curVoice, midi, "la", 320);
    else liveNoteOn(midi, velocity, useLive.getState().mpe ? 1 : 0);
  };

  useEffect(() => {
    const down = new Map<string, number>();
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "z" || k === "x") { octaveRef.current = clamp(octaveRef.current + (k === "z" ? -1 : 1), -2, 2); setOctave(octaveRef.current); return; }
      if (!(k in KEYMAP) || down.has(k)) return;
      const m = 48 + octaveRef.current * 12 + KEYMAP[k]!;
      down.set(k, m);
      startKey(m, 96);
      e.preventDefault();
    };
    const onUp = (e: KeyboardEvent) => { const m = down.get(e.key.toLowerCase()); if (m !== undefined) { down.delete(e.key.toLowerCase()); liveNoteOff(m); } };
    const clearAll = () => { for (const m of down.values()) liveNoteOff(m); down.clear(); };
    const onPtrUp = (e: PointerEvent) => { const m = byPointer.current.get(e.pointerId); if (m !== undefined) { byPointer.current.delete(e.pointerId); liveNoteOff(m); } };
    window.addEventListener("keydown", onDown); window.addEventListener("keyup", onUp); window.addEventListener("blur", clearAll); window.addEventListener("pointerup", onPtrUp); window.addEventListener("pointercancel", onPtrUp);
    return () => { window.removeEventListener("keydown", onDown); window.removeEventListener("keyup", onUp); window.removeEventListener("blur", clearAll); window.removeEventListener("pointerup", onPtrUp); window.removeEventListener("pointercancel", onPtrUp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curVoice]);

  const notes = Array.from({ length: 25 }, (_, i) => baseMidi + i);
  const whites = notes.filter((m) => !isBlack(m));
  const teleprompter = useMemo(() => {
    const tr = piece.tracks.find((t) => t.id === curVoice.id) ?? piece.tracks[0];
    const beat = Math.max(0, (stageTime - LEAD_IN) / beatSeconds(piece));
    const nextEv = tr?.events.find((ev) => ev.beat + ev.beats > beat) ?? tr?.events[0];
    const nextSyl = syllables[next];
    if (mode === "words" && nextSyl) return `Next: ${nextEv ? `${noteName(nextEv.midi, piece.key, piece.mode)} · ` : ""}${nextSyl.melisma ? "– (hold)" : `"${nextSyl.text}"`}`;
    if (mode === "puppet") return `${singerName} · Mouth articulators on Knobs 1–8`;
    return nextEv && piece.kind !== "skit" ? `${singerName} · Next ${noteName(nextEv.midi, piece.key, piece.mode)}${nextEv.text ? ` "${nextEv.text}"` : ""}` : `${singerName} · ${noteLabel(baseMidi)}–${noteLabel(baseMidi + 24)}`;
  }, [piece, curVoice.id, stageTime, syllables, next, mode, singerName, baseMidi]);

  const uiMode = mode === "edit" ? "words" : mode;
  const segBtn = (on: boolean) => `h-6 rounded px-2 text-[11px] font-semibold cursor-pointer ${on ? "bg-[#D9A75C] text-[#14100B]" : "text-[#B7AEA0] hover:text-[#F4EFE6]"}`;

  return (
    <section data-testid="launchkey-mini-surface" aria-label="Novation Launchkey Mini MK3 controller" className="flex flex-col gap-2.5 rounded-2xl border-2 border-[#36322C] bg-gradient-to-b from-[#1E1D1B] to-[#131210] p-3.5 text-[#F4EFE6] shadow-2xl">
      {/* Top Bezel: Novation Launchkey Mini [MK3] Crest + CHIMERA Mode Switches */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2D2A25] pb-2">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="rounded border border-[#4A4338] bg-[#0E0D0C] px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-[#F4EFE6]">
            LAUNCHKEY MINI <span className="text-[#D9A75C]">MK3</span>
          </span>
          <span data-testid="midi-teleprompter" className="truncate text-xs font-semibold text-[#EFE8DA]">{teleprompter}</span>
          {(midiLast || midiState.status === "on") && (
            <span className="rounded bg-[#12231D] px-2 py-0.5 font-mono text-[11px] text-[#34D399]">
              {midiLast || `Ready · ${midiState.inputs.join(" + ")}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-md border border-[#322E28] bg-[#0D0C0A] p-0.5" role="group" aria-label="MIDI key mode">
            {([["words", "Sing Lyrics"], ["puppet", "Mouth"], ["off", "La"]] as const).map(([id, lbl]) => (
              <button key={id} type="button" onClick={() => void setMode(id as LiveMode)} className={segBtn(uiMode === id)}>{lbl}</button>
            ))}
          </div>
          <div className="inline-flex rounded-md border border-[#322E28] bg-[#0D0C0A] p-0.5" role="group" aria-label="Pad mode">
            {([["stage", "Pads: Stage"], ["beatbox", "Pads: Beatbox"]] as const).map(([id, lbl]) => (
              <button key={id} type="button" onClick={() => setPadMode(id as LaunchkeyPadMode)} className={segBtn(padMode === id)}>{lbl}</button>
            ))}
          </div>
          <div className="inline-flex rounded-md border border-[#322E28] bg-[#0D0C0A] p-0.5" role="group" aria-label="Knob mode">
            {([["mixer", "Knobs: Mixer"], ["synth", "Synth"], ["mouth", "Mouth"]] as const).map(([id, lbl]) => (
              <button key={id} type="button" onClick={() => setKnobMode(id as LaunchkeyKnobMode)} className={segBtn(knobMode === id)}>{lbl}</button>
            ))}
          </div>
          {onClose && (
            <button type="button" aria-label="Hide MIDI keyboard dock" onClick={onClose} className="inline-flex size-7 items-center justify-center rounded-md border border-[#3B362E] bg-[#121110] text-[#B7AEA0] hover:text-white cursor-pointer">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Physical MK3 Control Surface: Left Strips/Buttons + Center 1×8 Pots & 2×8 RGB Pads + Right Scene/Transport */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[136px_minmax(0,1fr)] items-stretch">
        {/* Left Touch Strips + Octave / Track Buttons */}
        <div className="flex flex-col justify-between gap-2 rounded-xl border border-[#2D2A25] bg-[#141311] p-2.5">
          <div className="flex items-center justify-around gap-2">
            <TouchStrip label="Pitch" value={bend} bipolar accent="#D9A75C" onChange={(v) => { setLivePitchBend(v, 0); useController.setState({ bend: v }); }} onRelease={() => { setLivePitchBend(0, 0); useController.setState({ bend: 0 }); }} />
            <TouchStrip label="Mod" value={mod} accent="#34D399" onChange={(u) => { useController.setState({ mod: u }); handleControl({ kind: "cc", channel: 0, number: 1, value: Math.round(u * 127) }); }} />
          </div>
          <div className="grid grid-cols-2 gap-1 text-[10px] font-bold">
            <button type="button" aria-label="Octave down" onClick={() => { octaveRef.current = clamp(octave - 1, -2, 2); setOctave(octaveRef.current); }} className="rounded border border-[#3B362E] bg-[#1D1B18] py-1 hover:border-[#D9A75C] cursor-pointer">Oct −</button>
            <button type="button" aria-label="Octave up" onClick={() => { octaveRef.current = clamp(octave + 1, -2, 2); setOctave(octaveRef.current); }} className="rounded border border-[#3B362E] bg-[#1D1B18] py-1 hover:border-[#D9A75C] cursor-pointer">Oct +</button>
            <button type="button" onClick={() => stepOnstageSinger(-1)} title="Track ◄ (CC 103)" className="rounded border border-[#3B362E] bg-[#1D1B18] py-1 text-[#B7AEA0] hover:text-white cursor-pointer">◄ Track</button>
            <button type="button" onClick={() => stepOnstageSinger(1)} title="Track ► (CC 102)" className="rounded border border-[#3B362E] bg-[#1D1B18] py-1 text-[#B7AEA0] hover:text-white cursor-pointer">Track ►</button>
          </div>
        </div>

        {/* Right Bay: 1×8 Rotary Pots + 2×8 RGB Pads + Scene / Stop·Solo·Mute / Play·Rec */}
        <div className="flex min-w-0 flex-col gap-2.5">
          {/* 1×8 Rotary Knobs (CC 21–28) */}
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8" role="group" aria-label="Launchkey 8 rotary knobs">
            {knobs.map((k, i) => (
              <LaunchkeyPot key={k.cc} index={i} cc={k.cc} label={k.label} valueText={k.valueText} norm={k.norm} color={k.color} lit={isLit("knob", i)} learning={k.learning} onLearn={k.onLearn} onChange={k.onChange} />
            ))}
          </div>

          {/* 2×8 RGB Velocity Pads + Right-Side Round Buttons (▶ Scene, Stop/Solo/Mute, ▶ Play, ● Rec) */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_96px]">
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8" role="group" aria-label="Launchkey 16 RGB pads">
              {pads.map((p) => {
                const lit = isLit("pad", p.i) || p.selected;
                return (
                  <button
                    key={p.i}
                    type="button"
                    data-testid={`lk-pad-${p.i + 1}`}
                    onClick={p.fire}
                    style={{
                      borderColor: lit ? "#FFF" : p.color,
                      backgroundColor: lit ? `${p.color}55` : `${p.color}22`,
                      boxShadow: lit ? `0 0 14px ${p.color}99, inset 0 0 10px ${p.color}66` : `inset 0 0 8px ${p.color}33`,
                    }}
                    className="flex min-h-[48px] min-w-0 flex-col items-start justify-between rounded-lg border-2 px-2 py-1 text-left transition-all cursor-pointer hover:brightness-125"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="font-mono text-[9px] text-[#D6CEC0]/80">{p.i + 1}</span>
                      <span className="size-2 rounded-full" style={{ backgroundColor: p.color, boxShadow: `0 0 6px ${p.color}` }} />
                    </div>
                    <span className="w-full truncate text-[11px] font-bold leading-tight text-white">{p.title}</span>
                    <span className="w-full truncate font-mono text-[9.5px] leading-none text-[#EFE8DA]/80">{p.sub}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-1">
              <button type="button" onClick={() => stepOnstageSinger(1)} title="Scene ▶ button (Note/CC 104): Next onstage singer" className="rounded-full border border-[#4A4338] bg-[#1C1A17] px-2 py-1 text-[10px] font-bold text-[#F4EFE6] hover:border-[#34D399] cursor-pointer">▶ Scene</button>
              <button type="button" onClick={() => triggerPad(9)} title="Stop / Solo / Mute button (Note/CC 105)" className="rounded-full border border-[#4A4338] bg-[#1C1A17] px-2 py-1 text-[10px] font-bold text-[#57D3E8] hover:border-[#57D3E8] cursor-pointer">Solo/Mute</button>
              <button type="button" onClick={() => void play(useAudio.getState().start)} title="Launchkey ▶ Play button (CC 115)" className="rounded-md border border-[#34D399]/70 bg-[#152821] px-2 py-1 text-[10px] font-bold text-[#34D399] cursor-pointer">▶ Play</button>
              <button type="button" onClick={() => void saveVoiceMix(padSlots.map((s) => s.id))} title="Launchkey ● Record button (CC 117): Save Mix" className="rounded-md border border-[#F87171]/70 bg-[#2A1616] px-2 py-1 text-[10px] font-bold text-[#FCA5A5] cursor-pointer">● Save Mix</button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 25-Key Mini Manual (C3–C5) with Crimson Felt Strip */}
      <div className="overflow-hidden rounded-xl border-2 border-[#38332C] bg-[#0B0A09]">
        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-[#7F1D1D] bg-gradient-to-r from-[#5C1414] via-[#7F1D1D] to-[#5C1414] px-3 py-0.5 font-mono text-[10px] text-[#FDE8E8]">
          <span>25 MINI-KEYS · {noteLabel(baseMidi)}–{noteLabel(baseMidi + 24)}</span>
          <span className="hidden sm:inline">COMPUTER KEYS A–; · Z/X OCTAVE</span>
        </div>
        <div className="paper-light-ui overflow-x-auto no-scrollbar" style={{ colorScheme: "light" }}>
        <div className="relative h-24 min-w-[460px] w-full select-none touch-none" role="group" aria-label="25-key MIDI manual">
          <div className="flex h-full w-full">
            {whites.map((m) => {
              const semi = m - baseMidi, cap = SEMIS_TO_KEY[semi];
              const active = heldNotes.includes(m) || heldMidiKeys.includes(m) || isLit("key", m);
              return (
                <button
                  key={m}
                  type="button"
                  aria-label={`Key ${noteLabel(m)}`}
                  style={{ color: active ? "#1A140B" : "#1C1814" }}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); byPointer.current.set(e.pointerId, m); startKey(m, 96); }}
                  className={`relative flex flex-1 flex-col items-center justify-end border-r border-[#C9BEA8] pb-1.5 text-xs font-bold cursor-pointer ${
                    active ? "bg-[#D9A75C] text-[#1A140B]" : "bg-[#FAF5E8] text-[#1C1814] hover:bg-white"
                  }`}
                >
                  {cap && <span className="pointer-events-none text-[11px] font-bold">{cap}</span>}
                  {m % 12 === 0 && <span className="pointer-events-none text-[10px] font-semibold text-[#6A5A46]">{noteLabel(m)}</span>}
                </button>
              );
            })}
          </div>
          {whites.map((m, i) => {
            const b = m + 1;
            if (!isBlack(b) || i >= whites.length - 1) return null;
            const cap = SEMIS_TO_KEY[b - baseMidi];
            const active = heldNotes.includes(b) || heldMidiKeys.includes(b) || isLit("key", b);
            return (
              <button
                key={b}
                type="button"
                aria-label={`Key ${noteLabel(b)}`}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); byPointer.current.set(e.pointerId, b); startKey(b, 96); }}
                style={{ left: `calc(${((i + 1) / whites.length) * 100}% - 1.55%)`, width: "3.1%" }}
                className={`absolute top-0 flex h-[60%] items-end justify-center rounded-b-md border border-[#0B0A09] pb-1 text-[11px] font-bold cursor-pointer ${
                  active ? "bg-[#34D399] text-[#051A12]" : "bg-[#211E1A] text-[#E6DDD0] hover:bg-[#322E28]"
                }`}
              >
                {cap && <span className="pointer-events-none leading-none">{cap}</span>}
              </button>
            );
          })}
        </div>
        </div>
      </div>
    </section>
  );
}
