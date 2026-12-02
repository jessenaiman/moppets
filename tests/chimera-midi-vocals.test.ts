import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { beforeAll, describe, expect, mock, test } from "bun:test";
import type { Piece } from "../src/choir/music";
import { CueCore, type EngineExports } from "../src/choir/singerCore";
import { initEngine } from "./harness";

mock.module("../src/worklet/mixer.ts?worker&url", () => ({ default: "mixer.js" }));
mock.module("../src/worklet/live.ts?worker&url", () => ({ default: "live.js" }));

await initEngine();

const { BEAT_GM, beatAccent, drumNotesFromMidi, drumPad } = await import("../src/choir/band");
const { midiBytes, openMidiPiece, parseMidi, scoreFromMidi } = await import("../src/choir/midi");
const { CAST } = await import("../src/choir/voices");

beforeAll(async () => {
  const { g2p } = await import("../src/audio/g2p");
  const cmuGz = fs.readFileSync(path.resolve(import.meta.dir, "../node_modules/chimera-voice/public/data/cmudict.txt.gz"));
  g2p.setDictionaryText(zlib.gunzipSync(cmuGz).toString("utf8"));
  const zhGz = fs.readFileSync(path.resolve(import.meta.dir, "../node_modules/chimera-voice/public/data/mandarin.txt.gz"));
  const { call } = await import("@chimera/wasm/chimera");
  call("zhLoad", { text: zlib.gunzipSync(zhGz).toString("utf8") });
});

describe("S-2..S-4 Official CHIMERA Rust/WASM MIDI & Vocal contract", () => {
  test("S-2: Rust CloseMic via moppet.wasm (zero TS closeMic.ts) & canonical 10-sound drum_pad + -24st hum round-trip", async () => {
    expect(fs.existsSync(path.resolve(import.meta.dir, "../src/choir/closeMic.ts"))).toBe(false);

    expect(drumPad(36)).toBe("B");
    expect(drumPad(37)).toBe("K");
    expect(drumPad(38)).toBe("Pf");
    expect(drumPad(39)).toBe("!");
    expect(drumPad(40)).toBe("^K");
    expect(drumPad(42)).toBe("t");
    expect(drumPad(45)).toBe("P!");
    expect(drumPad(46)).toBe("tss");
    expect(drumPad(49)).toBe("kch");
    expect(drumPad(34)).toBeNull();
    expect(drumPad(75)).toBeNull();
    expect([41, 43, 45, 47, 48, 50].every((m) => drumPad(m) === "P!")).toBe(true);

    // Unmapped <60 ignored; >=60 maps to hum "m"
    expect(drumNotesFromMidi([{ beat: 0, beats: 0.25, midi: 34, vel: 100 }])).toEqual([]);
    const humNotes = drumNotesFromMidi([{ beat: 0, beats: 1, midi: 64, vel: 100 }]);
    expect(humNotes[0]?.id).toBe("m");
    expect(humNotes[0]?.midi).toBe(64);
    expect(beatAccent(10)).toBe(0.4);
    expect(beatAccent(100)).toBe(1.0);
    expect(beatAccent(127)).toBe(1.25);

    // Round-trip all 10 beatbox sounds + -24st hum via performanceMidi -> parseMidi -> scoreFromMidi
    const beatPiece: Piece = {
      kind: "motesong",
      title: "Beat Roundtrip",
      description: "",
      key: "C",
      mode: "major",
      bpm: 120,
      beats: 4,
      chords: [],
      tracks: [],
      beat: { text: "B K Pf ! ^K t P! tss kch m:43 m", swing: 0 },
    };
    const smf = parseMidi(midiBytes(beatPiece));
    const reimported = scoreFromMidi(beatPiece, smf).piece;
    const byId = new Map(reimported.beat?.notes?.map((n) => [n.id, n.midi]));
    const humMidis = reimported.beat?.notes?.filter((n) => n.id === "m").map((n) => n.midi);
    expect(byId.get("B")).toBe(36);
    expect(byId.get("K")).toBe(37);
    expect(byId.get("Pf")).toBe(38);
    expect(byId.get("!")).toBe(39);
    expect(byId.get("^K")).toBe(40);
    expect(byId.get("t")).toBe(42);
    expect(byId.get("P!")).toBe(45);
    expect(byId.get("tss")).toBe(46);
    expect(byId.get("kch")).toBe(49);
    expect(humMidis).toEqual([67, 64]); // m:43 -> 67 (43 + 24), bare m -> 64 (BASS_NOTE 40 + 24)

    // Deterministic bit-identical Rust CloseMic on CueCore in moppet.wasm
    const { beatReady } = await import("@chimera/wasm/engine");
    const moppetBytes = fs.readFileSync(path.resolve(import.meta.dir, "../src/audio/moppet.wasm"));
    const mod = await WebAssembly.compile(moppetBytes);
    const renderCue = async (mic: boolean) => {
      const inst = (await WebAssembly.instantiate(mod, {})).exports as unknown as EngineExports;
      const cue = new CueCore(inst, {
        sampleRate: 48000,
        frames: 24000,
        hop: 800,
        beat: {
          steps: [],
          notes: [{ id: "B", beat: 0, beats: 0.25, midi: 36, vel: 100 }],
          bpm: 120,
          swing: 0,
          startSeconds: 0.2,
          ready: { ...beatReady({ female: 0, child: 0 }) } as Record<string, number>,
          mic,
        },
      });
      while (cue.rendered < 24000) cue.step();
      const pcm = cue.stem.slice();
      cue.dispose();
      return pcm;
    };
    const dry = await renderCue(false);
    const mic1 = await renderCue(true);
    const mic2 = await renderCue(true);
    // Bit-identical across runs
    expect(Buffer.from(mic1.buffer).equals(Buffer.from(mic2.buffer))).toBe(true);
    let dryPeak = 0,
      micPeak = 0;
    for (let i = 0; i < dry.length; i++) {
      dryPeak = Math.max(dryPeak, Math.abs(dry[i]!));
      micPeak = Math.max(micPeak, Math.abs(mic1[i]!));
    }
    expect(micPeak).toBeGreaterThan(dryPeak * 1.5);
    expect(micPeak).toBeLessThanOrEqual(0.8911);

    // Verify upstream PR #195 ("star ~, how" holds before punctuation)
    const { sungSyllables } = await import("../src/choir/plan");
    expect(sungSyllables("star ~, how").map((s) => s.text)).toEqual(["star", "~", "how"]);
  });

  test("S-3: Scored .mid expression (vel, 0xe0 bend, 0xd0/0xa0 pressure, CC 74) & live MPE slide / CC 1 parity", async () => {
    const { planTrack, LEAD_IN } = await import("../src/choir/plan");
    const { handleControl, useController } = await import("../src/choir/controller");
    const { useLive } = await import("../src/choir/live");

    const piece: Piece = {
      kind: "motesong",
      title: "Expr Test",
      description: "",
      key: "C",
      mode: "major",
      bpm: 120,
      beats: 4,
      chords: [],
      tracks: [
        {
          id: "tabby",
          channel: 2,
          phrases: ["Sing loud"],
          midiExpression: {
            bends: [{ beat: 0.5, value: 0.5 }],
            pressures: [
              { beat: 1.0, note: 60, value: 1.0 },
              { beat: 2.2, value: 0.8 },
              { beat: 3.0, note: 62, value: 1.0 },
            ],
            slides: [
              { beat: 0, value: 0.4 },
              { beat: 0.5, value: 0.8 },
            ],
          },
          events: [
            { beat: 0, beats: 2, midi: 60, vel: 40, line: 0, text: "" },
            { beat: 2, beats: 2, midi: 64, vel: 120, line: 0, text: "" },
          ],
        },
      ],
    };

    const parsed = parseMidi(midiBytes(piece));
    const tabbyMidi = parsed.tracks.find((t) => t.name.trim() === "tabby");
    expect(tabbyMidi?.expression?.pressures?.some((p) => p.note === 60)).toBe(true);
    const { piece: reloaded } = openMidiPiece(piece, parsed, CAST);
    const tabby = CAST.find((c) => c.id === "tabby")!;
    const plan = planTrack(reloaded.tracks[0]!, reloaded, tabby);
    const breaths = plan.gestures.filter((g) => g.label === "breath");
    // Note 1 onset (vel 40, t < LEAD_IN + 0.5) < 0.9, then 0xa0 poly pressure on matching note 60 at beat 1.0 (t = LEAD_IN + 0.5) boosts by +75%
    const beforePoly = breaths.find((g) => g.t0 >= LEAD_IN - 1e-3 && g.t1 <= LEAD_IN + 0.51)!;
    const afterMatchingPoly = breaths.find((g) => g.t0 >= LEAD_IN + 0.49 && g.t1 <= LEAD_IN + 1.01)!;
    expect(beforePoly.targets.breath!).toBeLessThan(0.9);
    expect(afterMatchingPoly.targets.breath!).toBeGreaterThan(beforePoly.targets.breath! * 1.5);
    // Note 2 (midi 64, vel 120) gets 0xd0 channel pressure (+60%), while 0xa0 on non-sounding note 62 at beat 3.0 is ignored
    const afterChPress = breaths.find((g) => g.t0 >= LEAD_IN + 1.09 && g.t1 <= LEAD_IN + 1.51)!;
    const afterOtherPoly = breaths.find((g) => g.t0 >= LEAD_IN + 1.49)!;
    expect(afterChPress.targets.breath!).toBeGreaterThan(1.4);
    expect(afterOtherPoly.targets.breath!).toBeCloseTo(afterChPress.targets.breath!, 3);

    expect(plan.gestures.some((g) => g.label === "bend" && g.strength === 30)).toBe(true);
    expect(plan.brightnessEvents!.some((ev) => ev.time > LEAD_IN + 0.06 && ev.value > (tabby.source.brightness ?? 0.25) + 0.2)).toBe(true);

    // Live MPE parity: CC 74 ignored when MPE is off, active when MPE is on; CC 1 never slides brightness
    useController.setState({ slide: 0.5, learning: null, map: {} });
    useLive.setState({ mpe: false });
    expect(handleControl({ kind: "cc", channel: 1, number: 74, value: 127 })).toBe(false);
    expect(useController.getState().slide).toBe(0.5);
    expect(handleControl({ kind: "cc", channel: 1, number: 1, value: 127 })).toBe(false);
    expect(useController.getState().slide).toBe(0.5);

    useLive.setState({ mpe: true });
    expect(handleControl({ kind: "cc", channel: 1, number: 74, value: 127 })).toBe(true);
    expect(useController.getState().slide).toBe(1);
    expect(handleControl({ kind: "cc", channel: 1, number: 1, value: 0 })).toBe(false);
    expect(useController.getState().slide).toBe(1);
    useLive.setState({ mpe: false });
  });

  test("S-4: scoreFromMidi fitLine, Unicode FF 05 + melisma, songCheck Unicode/lang, MandarinLexicon & Ch 10 Beatbox toggle", async () => {
    const { planTrack, sungSyllables } = await import("../src/choir/plan");
    const { checkSung, holdAt, holdFix, unholdAt } = await import("../src/choir/songCheck");
    const { handleControl, useController } = await import("../src/choir/controller");
    const { setLiveWords, useLive } = await import("../src/choir/live");

    // 1. scoreFromMidi fits mismatched note counts (fewer notes splits longest; extra notes hold '~')
    const base: Piece = {
      kind: "motesong",
      title: "Fit Test",
      description: "",
      key: "C",
      mode: "major",
      bpm: 120,
      beats: 4,
      chords: [],
      tracks: [
        {
          id: "tabby",
          phrases: ["One two"],
          events: [
            { beat: 0, beats: 2, midi: 60, line: 0, text: "" },
            { beat: 2, beats: 2, midi: 62, line: 0, text: "" },
          ],
        },
      ],
    };
    const fewerSmf = parseMidi(midiBytes(base));
    fewerSmf.tracks.find((t) => t.name.trim() === "tabby")!.notes = [{ beat: 0, beats: 2, midi: 60, vel: 90 }];
    const splitFitted = scoreFromMidi(base, fewerSmf).piece;
    expect(splitFitted.tracks[0]!.events.map((e) => [e.beat, e.beats, e.text])).toEqual([
      [0, 1, "One"],
      [1, 1, "two"],
    ]);
    // Ensure planTrack plans the fitted track cleanly
    const tabby = CAST.find((c) => c.id === "tabby")!;
    expect(planTrack(splitFitted.tracks[0]!, splitFitted, tabby).gestures.length).toBeGreaterThan(0);

    // 2. Unicode FF 05 + '-'/'~' melismas round-trip via midiBytes -> parseMidi -> openMidiPiece
    const jpMidiPiece: Piece = {
      ...base,
      tracks: [
        {
          id: "neon",
          events: [
            { beat: 0, beats: 1, midi: 64, text: "さ" },
            { beat: 1, beats: 1, midi: 64, text: "-" },
            { beat: 2, beats: 1, midi: 66, text: "く" },
            { beat: 3, beats: 1, midi: 66, text: "~" },
          ],
        },
      ],
    };
    const { piece: jpLoaded } = openMidiPiece(base, parseMidi(midiBytes(jpMidiPiece)), CAST);
    const neonTrack = jpLoaded.tracks.find((t) => t.id === "neon")!;
    expect(neonTrack.events.map((e) => e.text)).toEqual(["さ", "~", "く", "~"]);

    // 3. Multilingual syllables & Unicode/melisma songCheck
    expect(sungSyllables("さくら").map((s) => s.text)).toEqual(["さ", "く", "ら"]);
    expect(sungSyllables("아리랑").map((s) => s.text)).toEqual(["아", "리", "랑"]);
    expect(sungSyllables("güneş", "tr").map((s) => s.text)).toEqual(["gü", "neş"]);
    expect(checkSung({ words: "güneş", rhythm: [1, 1] }, 0, "tr").ok).toBe(true);
    expect(holdFix("güneş!", 1)).toBe("güneş_!");
    const heldTr = holdAt("güneş", 0, "tr");
    expect(heldTr).toBe("gü_neş");
    expect(unholdAt(heldTr!, 1, "tr")).toBe("güneş");
    expect(checkSung({ words: "star ~, how", rhythm: [1, 1, 1] }, 0).ok).toBe(true);

    // 4. Mandarin Han lyrics in setLiveWords + planTrack (MandarinLexicon loaded in beforeAll)
    const zhPiece: Piece = {
      ...base,
      tracks: [
        {
          id: "tabby",
          phrases: ["你好"],
          events: [
            { beat: 0, beats: 1, midi: 60, line: 0, text: "" },
            { beat: 1, beats: 1, midi: 62, line: 0, text: "" },
          ],
        },
      ],
    };
    setLiveWords(zhPiece, "tabby");
    expect(useLive.getState().syllables.map((s) => s.text)).toEqual(["你", "好"]);
    expect(planTrack(zhPiece.tracks[0]!, zhPiece, tabby).gestures.length).toBeGreaterThan(0);

    // 5. Channel 10 (channel === 9) Beatbox pad mode toggle in controller.ts
    useController.setState({ padMode: "beatbox", last: "" });
    expect(handleControl({ kind: "note", channel: 9, number: 36, value: 100 })).toBe(true);
    expect(useController.getState().last).toContain("Beatbox [B]");
    expect(handleControl({ kind: "note", channel: 9, number: 49, value: 110 })).toBe(true);
    expect(useController.getState().last).toContain("Beatbox [kch]");
    expect(handleControl({ kind: "note", channel: 9, number: 64, value: 96 })).toBe(true);
    expect(useController.getState().last).toContain("Beatbox Hum (40)");
    expect(handleControl({ kind: "note", channel: 9, number: 34, value: 100 })).toBe(true);
    // Unmapped <60 (34) leaves `last` unchanged at Hum (40)
    expect(useController.getState().last).toContain("Beatbox Hum (40)");
    useController.setState({ padMode: "stage" });
  });

  test("Launchkey Mini MK3 DAW port detection, Novation 128-color padSwatch, CC 1 Mod strip, and Mouth/Stage routing", async () => {
    const { isLaunchkeyDaw, padSwatch } = await import("../src/ui/midi.ts");
    const { DEFAULT_MAP, handleControl, useController } = await import("../src/choir/controller.ts");

    expect(isLaunchkeyDaw("Launchkey Mini MK3 DAW Port")).toBe(true);
    expect(isLaunchkeyDaw("Launchkey Mini MK3 MIDI Port")).toBe(false);

    const neonSwatch = padSwatch("#38BDF8");
    expect(neonSwatch.index).toBeGreaterThan(0);
    expect(neonSwatch.index).toBeLessThan(128);
    expect(neonSwatch.color).toMatch(/^#[0-9a-f]{6}$/);

    // Launchkey Mod capacitive strip (CC 1) updates `mod` and drives DEFAULT_MAP[1] without touching MPE `slide`
    useController.setState({ map: { ...DEFAULT_MAP }, mod: 0, slide: 0.5, learning: null, knobMode: "mixer", padMode: "stage" });
    expect(handleControl({ kind: "cc", channel: 0, number: 1, value: 100 })).toBe(true);
    expect(useController.getState().mod).toBeCloseTo(100 / 127, 3);
    expect(useController.getState().slide).toBe(0.5);

    // Mouth knob bank routes CC 21..28 directly to CHIMERA articulators
    useController.setState({ knobMode: "mouth" });
    expect(handleControl({ kind: "cc", channel: 0, number: 21, value: 96 })).toBe(true);
    expect(useController.getState().last).toContain("Jaw open");

    // DAW-port Session pad 0 and Scene button 104
    useController.setState({ knobMode: "mixer" });
    expect(handleControl({ kind: "note", channel: 0, number: 96, value: 127, dawPad: 0 })).toBe(true);
    expect(useController.getState().last).toContain("Pad 1 →");
    expect(handleControl({ kind: "note", channel: 0, number: 104, value: 127, dawPad: 104 })).toBe(true);
    expect(useController.getState().last).toContain("Selected ");
  });
});
