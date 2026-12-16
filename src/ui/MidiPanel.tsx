/**
 * Web MIDI Keyboard, Launchkey Mini MK3, Live Singing/Editing & Standard `.mid` Panel (`moppet-choir-e9b.49`).
 * Keeps all MIDI I/O authentic: live CHIMERA vocal-tract singing/puppeteering, real Web MIDI Output routing
 * to hardware/virtual synths/DAWs, and Format-1 `.mid` file export/import.
 */
import { useRef } from "react";
import { Download, Keyboard, Radio, Upload, X } from "lucide-react";
import { useAudio } from "../audio/audio.ts";
import type { LaunchkeyKnobMode, LaunchkeyPadMode, MidiOutputRoute } from "../choir/controller.ts";
import { liveNoteOff, liveNoteOn, offerStaffMidi, PAD_VOWELS, padVowel, type LiveMode } from "../choir/live.ts";
import { noteName } from "../choir/music.ts";
import { useController, useLive, useMoppet } from "./choirStores.ts";
import { downloadPieceMidi, importMidiFromFile } from "./midiOut.ts";

const TEST_KEYS = [
  { midi: 60, label: "C4", black: false },
  { midi: 61, label: "C#", black: true },
  { midi: 62, label: "D4", black: false },
  { midi: 63, label: "D#", black: true },
  { midi: 64, label: "E4", black: false },
  { midi: 65, label: "F4", black: false },
  { midi: 66, label: "F#", black: true },
  { midi: 67, label: "G4", black: false },
  { midi: 68, label: "G#", black: true },
  { midi: 69, label: "A4", black: false },
  { midi: 70, label: "A#", black: true },
  { midi: 71, label: "B4", black: false },
  { midi: 72, label: "C5", black: false },
] as const;

const LIVE_MODES: readonly { id: LiveMode; label: string; hint: string }[] = [
  { id: "words", label: "Sing", hint: "Each MIDI key sings the next syllable" },
  { id: "puppet", label: "Perform", hint: "Hold a key & shape mouth posture live" },
  { id: "edit", label: "Step-Edit", hint: "Press MIDI keys to write melody pitches" },
  { id: "off", label: "Audition", hint: "Simple single-note voice audition" },
];

const KNOB_MODES: readonly { id: LaunchkeyKnobMode; label: string }[] = [
  { id: "mixer", label: "Mixer" },
  { id: "synth", label: "Voice" },
  { id: "mouth", label: "Mouth" },
];

const PAD_MODES: readonly { id: LaunchkeyPadMode; label: string }[] = [
  { id: "stage", label: "Stage" },
  { id: "beatbox", label: "Beatbox" },
];

const OUTPUT_ROUTES: readonly { id: MidiOutputRoute; label: string }[] = [
  { id: "all", label: "All Tracks" },
  { id: "vocals", label: "Vocals" },
  { id: "band", label: "Band Only" },
];

export function MidiPanel({ onClose }: { onClose: () => void }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const midi = useController((s) => s.midi);
  const setMidi = useController((s) => s.setMidi);
  const setMidiOutput = useController((s) => s.setMidiOutput);
  const setMidiOutputRoute = useController((s) => s.setMidiOutputRoute);
  const knobMode = useController((s) => s.knobMode);
  const setKnobMode = useController((s) => s.setKnobMode);
  const padMode = useController((s) => s.padMode);
  const setPadMode = useController((s) => s.setPadMode);
  const heldMidiKeys = useController((s) => s.heldMidiKeys);
  const controllerLast = useController((s) => s.last);

  const liveMode = useLive((s) => s.mode);
  const setLiveMode = useLive((s) => s.setMode);
  const mpe = useLive((s) => s.mpe);
  const setMpe = useLive((s) => s.setMpe);
  const heldLiveNotes = useLive((s) => s.heldNotes);
  const liveLast = useLive((s) => s.last);

  const voices = useMoppet((s) => s.voices);
  const selected = useMoppet((s) => s.selected);
  const selectVoice = useMoppet((s) => s.select);
  const piece = useMoppet((s) => s.piece);
  const statusText = useMoppet((s) => s.status);

  const activeNotes = new Set([...heldMidiKeys, ...heldLiveNotes]);
  const isConnected = midi.status === "on";
  const isConnecting = midi.status === "connecting";

  const triggerVirtualKey = (midiNote: number, down: boolean) => {
    if (down) {
      void useAudio.getState().start();
      if (offerStaffMidi(midiNote, 100)) return;
      liveNoteOn(midiNote, 100, 0);
    } else {
      liveNoteOff(midiNote);
    }
  };

  return (
    <aside
      data-testid="midi-controller-panel"
      style={{ bottom: "var(--dock-offset, 68px)" }}
      className="absolute right-3 z-30 flex max-h-[min(70vh,calc(100%-var(--dock-offset,68px)-56px))] w-[356px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-lg border border-amber-300/30 bg-[#171310]/96 shadow-2xl backdrop-blur-md"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-stone-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <Keyboard className="h-4 w-4 text-amber-300" />
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-100">
            MIDI Keyboard & I/O
          </span>
          <span
            data-testid="midi-status-pill"
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
              isConnected
                ? "bg-emerald-500/20 text-emerald-300"
                : midi.status === "denied" || midi.status === "unsupported"
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-stone-800 text-stone-400"
            }`}
          >
            {midi.status}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          aria-label="Close MIDI panel"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
        {/* Web MIDI Connect + Inputs */}
        <div className="space-y-2 rounded border border-stone-800 bg-[#110f0d] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-amber-100">Web MIDI Hardware</div>
              <div className="text-[11px] text-stone-400">
                {isConnected
                  ? midi.inputs.length > 0
                    ? `${midi.inputs.length} input${midi.inputs.length === 1 ? "" : "s"} active`
                    : "Connected (plug in USB MIDI keyboard)"
                  : "Connect keyboard, Launchkey, or synth"}
              </div>
            </div>
            <button
              type="button"
              data-testid="midi-connect-btn"
              onClick={() => setMidi(!isConnected && !isConnecting)}
              className={`shrink-0 rounded px-2.5 py-1 text-xs font-bold transition ${
                isConnected
                  ? "border border-rose-400/50 bg-rose-950/50 text-rose-200 hover:bg-rose-900/60"
                  : "bg-emerald-500 text-[#0c1a14] hover:bg-emerald-400"
              }`}
            >
              {isConnected ? "Disconnect" : isConnecting ? "Connecting…" : "Connect MIDI"}
            </button>
          </div>

          {midi.inputs.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {midi.inputs.map((name) => (
                <span
                  key={name}
                  className="rounded border border-emerald-500/30 bg-emerald-950/40 px-1.5 py-0.5 text-[10px] text-emerald-200"
                >
                  IN · {name}
                </span>
              ))}
            </div>
          )}

          {/* Real Standard MIDI Output Port Selector */}
          <div className="border-t border-stone-800/80 pt-2">
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="midi-output-select" className="flex items-center gap-1 text-[11px] font-semibold text-stone-300">
                <Radio className="h-3 w-3 text-amber-300" />
                <span>Real MIDI Out (Synth / DAW)</span>
              </label>
              {midi.selectedOutputId && (
                <span className="text-[10px] font-semibold text-emerald-300">Live Stream</span>
              )}
            </div>
            <select
              id="midi-output-select"
              data-testid="midi-output-select"
              disabled={!isConnected}
              value={midi.selectedOutputId ?? ""}
              onChange={(e) => setMidiOutput(e.target.value || null)}
              className="w-full rounded border border-stone-700 bg-[#1e1a16] px-2 py-1 text-xs text-amber-100 disabled:opacity-50"
            >
              <option value="">Off (CHIMERA vocals only)</option>
              {midi.outputs.map((out) => (
                <option key={out.id} value={out.id}>
                  OUT · {out.name}
                </option>
              ))}
            </select>
            {midi.selectedOutputId && (
              <div className="mt-1.5 flex items-center gap-1">
                {OUTPUT_ROUTES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setMidiOutputRoute(r.id)}
                    className={`flex-1 rounded border py-0.5 text-[10px] font-semibold ${
                      midi.outputRoute === r.id
                        ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
                        : "border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live Keyboard Mode & Singing Voice */}
        <div className="space-y-2 rounded border border-stone-800 bg-[#110f0d] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-100">Keyboard Play Mode</span>
            <label className="flex items-center gap-1.5 text-[11px] text-stone-300">
              <input
                type="checkbox"
                checked={mpe}
                onChange={(e) => setMpe(e.target.checked)}
                className="accent-amber-400"
              />
              <span>MPE</span>
            </label>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {LIVE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.hint}
                onClick={() => void setLiveMode(m.id)}
                className={`rounded border py-1 text-[11px] font-semibold transition ${
                  liveMode === m.id
                    ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200"
                    : "border-stone-800 bg-stone-900 text-stone-300 hover:border-stone-600"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <label htmlFor="midi-voice-select" className="shrink-0 text-[11px] text-stone-400">
              Active Voice
            </label>
            <select
              id="midi-voice-select"
              value={selected}
              onChange={(e) => selectVoice(Number(e.target.value))}
              className="min-w-0 flex-1 rounded border border-stone-700 bg-[#1e1a16] px-2 py-1 text-xs text-amber-100"
            >
              {voices.map((v, idx) => (
                <option key={v.id} value={idx}>
                  {v.name} ({v.id})
                </option>
              ))}
            </select>
          </div>

          {/* Clickable 1-Octave Clavinet/Synth Live Keybed (white ivory base + high-contrast ebony sharps) */}
          <div className="pt-1">
            <div className="mb-1 flex items-center justify-between text-[10px] text-stone-400">
              <span>Live Keys (C4–C5 · click or play hardware MIDI)</span>
              <span className="font-mono text-amber-300">
                {activeNotes.size > 0
                  ? [...activeNotes].map((n) => noteName(n, piece.key, piece.mode)).join(" ")
                  : "—"}
              </span>
            </div>
            <div className="rounded border border-amber-300/25 bg-[#0a0807] p-1 select-none">
              <div className="relative">
                {/* Natural White Keys */}
                <div className="flex gap-0.5">
                  {TEST_KEYS.filter((k) => !k.black).map((k) => {
                    const active = activeNotes.has(k.midi);
                    return (
                      <button
                        key={k.midi}
                        type="button"
                        data-testid={`midi-key-${k.midi}`}
                        aria-label={k.label}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          triggerVirtualKey(k.midi, true);
                        }}
                        onPointerUp={() => triggerVirtualKey(k.midi, false)}
                        onPointerCancel={() => triggerVirtualKey(k.midi, false)}
                        onLostPointerCapture={() => triggerVirtualKey(k.midi, false)}
                        className={`flex h-14 flex-1 items-end justify-center rounded-b border pb-1 font-mono text-[9px] font-bold transition ${
                          active
                            ? "border-emerald-300 bg-emerald-400 text-[#091811] shadow-[inset_0_-2px_0_#059669]"
                            : "border-stone-500 border-b-[3px] border-b-[#b8ab92] bg-[#f4ecdc] text-[#1c1712] hover:bg-amber-50"
                        }`}
                      >
                        {k.label.replace(/\d/, "")}
                      </button>
                    );
                  })}
                </div>

                {/* Overlapping High-Contrast Black Sharp Keys (C#, D#, F#, G#, A#) */}
                {(
                  [
                    { midi: 61, label: "C#", leftPct: 7.4 },
                    { midi: 63, label: "D#", leftPct: 19.9 },
                    { midi: 66, label: "F#", leftPct: 44.9 },
                    { midi: 68, label: "G#", leftPct: 57.4 },
                    { midi: 70, label: "A#", leftPct: 69.9 },
                  ] as const
                ).map((k) => {
                  const active = activeNotes.has(k.midi);
                  return (
                    <button
                      key={k.midi}
                      type="button"
                      data-testid={`midi-key-${k.midi}`}
                      aria-label={k.label}
                      style={{ left: `${k.leftPct}%`, width: "10.2%" }}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        triggerVirtualKey(k.midi, true);
                      }}
                      onPointerUp={() => triggerVirtualKey(k.midi, false)}
                      onPointerCancel={() => triggerVirtualKey(k.midi, false)}
                      onLostPointerCapture={() => triggerVirtualKey(k.midi, false)}
                      className={`absolute top-0 z-10 flex h-8 items-end justify-center rounded-b border pb-1 font-mono text-[8px] font-bold transition ${
                        active
                          ? "border-emerald-200 bg-emerald-400 text-[#07150f] shadow-md"
                          : "border-amber-200/60 bg-[#2d2722] text-amber-100 shadow-[0_3px_5px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.28)] hover:border-amber-300 hover:bg-[#3f3730]"
                      }`}
                    >
                      {k.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {liveMode === "puppet" && (
            <div className="flex flex-wrap gap-1 pt-1">
              {PAD_VOWELS.map(([ipa, label], idx) => (
                <button
                  key={ipa}
                  type="button"
                  onClick={() => padVowel(idx)}
                  className="rounded border border-stone-700 bg-stone-900 px-2 py-0.5 text-[11px] text-amber-100 hover:border-amber-400"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Launchkey Mini MK3 Modes */}
        <div className="grid grid-cols-2 gap-2 rounded border border-stone-800 bg-[#110f0d] p-2.5">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              Knobs (CC 21–28)
            </div>
            <div className="flex gap-1">
              {KNOB_MODES.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setKnobMode(k.id)}
                  className={`flex-1 rounded border py-0.5 text-[10px] font-semibold ${
                    knobMode === k.id
                      ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
                      : "border-stone-800 bg-stone-900 text-stone-400"
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              Launchkey Pads
            </div>
            <div className="flex gap-1">
              {PAD_MODES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPadMode(p.id)}
                  className={`flex-1 rounded border py-0.5 text-[10px] font-semibold ${
                    padMode === p.id
                      ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
                      : "border-stone-800 bg-stone-900 text-stone-400"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Standard .mid File Export & Load */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="midi-export-btn"
            onClick={() => downloadPieceMidi(piece)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded border border-amber-400/40 bg-amber-950/35 px-2.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-900/45"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .mid</span>
          </button>
          <button
            type="button"
            data-testid="midi-import-btn"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:border-amber-400/50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Load .mid</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mid,.midi,audio/midi"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importMidiFromFile(file);
              e.target.value = "";
            }}
          />
        </div>

        {(controllerLast || liveLast || statusText) && (
          <div className="rounded border border-stone-800/80 bg-[#0d0b09] px-2.5 py-1.5 text-[11px] text-amber-200/90">
            {controllerLast || liveLast || statusText}
          </div>
        )}
      </div>
    </aside>
  );
}
