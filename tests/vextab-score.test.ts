import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, test } from "bun:test";
import { initEngine } from "./harness.ts";

await initEngine();

const moppetWasmModule = new WebAssembly.Module(
  readFileSync(new URL("../src/audio/moppet.wasm", import.meta.url)),
);

const { EnglishG2P } = await import("@chimera/wasm/engine.ts");
new EnglishG2P().setDictionaryText(
  gunzipSync(
    readFileSync(
      new URL("../node_modules/chimera-voice/public/data/cmudict.txt.gz", import.meta.url),
    ),
  ).toString(),
);

const { SONGBOOK } = await import("../src/choir/songbook.ts");
const { CAST } = await import("../src/choir/voices.ts");
const { CAST_MANIFEST, canonicalCastId } = await import("../src/choir/castManifest.ts");
const { BIBLE_SOLO_ORDER } = await import("../src/choir/bibleSolos.ts");
const {
  applyVexTabToPiece,
  compilePieceToVexTab,
  listVexTabParts,
  midiToVexPitch,
  parseScore,
  pieceToVexTab,
  vexKeySignature,
} = await import("../src/choir/vextabScore.ts");
const { resolveTabbyFacialState } = await import("../src/stage/visemeMapper.ts");
const { hopFor, midiToHz, SingerCore, TELE } = await import("../src/choir/singerCore.ts");
const { pieceSeconds, planTrack } = await import("../src/choir/plan.ts");
const { h: resolvePart } = (await import(
  // @ts-expect-error internal headless VexTab 7 semantic resolver module
  "../node_modules/vextab/dist/runtime/shared/J2THHOG5.mjs"
)) as { h: (doc: unknown, sel: { partIndex: number }) => { measures: unknown[] } };

describe("VexTab 7 color-coded score compiler & semantic engraving verification", () => {
  test("compiles and semantically resolves all 60 SONGBOOK songs in Paper & Dark with per-singer ink colors", () => {
    expect(SONGBOOK.length).toBeGreaterThanOrEqual(55);
    let resolvedParts = 0;

    for (const entry of SONGBOOK) {
      const piece = entry.make();
      expect(piece.midiNotice).toBeUndefined();

      for (const mode of ["conductor", "parts"] as const) {
        const src = pieceToVexTab(piece, {
          voices: CAST,
          studio404: true,
          includeBand: true,
          surface: "paper",
          mode,
        });
        expect(src).toContain("ink #");
        const doc = parseScore(src);
        expect(doc.layout?.spacing).toBe("optical");
        expect(doc.layout?.heading?.align).toBe("center");
        expect(doc.parts.length).toBeGreaterThan(0);

        for (let i = 0; i < doc.parts.length; i++) {
          const resolved = resolvePart(doc, { partIndex: i });
          expect(resolved.measures.length).toBe(doc.measureCount);
          resolvedParts++;
        }
      }
    }

    expect(resolvedParts).toBeGreaterThan(400);
  });

  test("Found Things omits silent opening Drums staff in Conductor view while exposing Drums in parts", () => {
    const found = SONGBOOK.find((s) => s.id === "found")!.make();
    const conductorDoc = parseScore(
      pieceToVexTab(found, { voices: CAST, studio404: true, includeBand: true, mode: "conductor" }),
    );
    expect(conductorDoc.parts.some((p) => p.id === "drums")).toBe(false);

    const viewParts = listVexTabParts(found, CAST, true);
    expect(viewParts.some((p) => p.id === "drums")).toBe(true);
    const partsDoc = parseScore(
      pieceToVexTab(found, { voices: CAST, studio404: true, includeBand: true, mode: "parts" }),
    );
    expect(partsDoc.parts.some((p) => p.id === "drums")).toBe(true);
  });

  test("applyVexTabToPiece round-trips live VexTab source edits back into Piece", () => {
    const base = SONGBOOK.find((s) => s.id === "bible-tabby")!.make();
    const src = pieceToVexTab(base, {
      voices: CAST,
      studio404: true,
      includeBand: false,
      mode: "parts",
    }).replace("tempo 112", "tempo 126");

    const { piece: updated } = applyVexTabToPiece(src, base);
    expect(updated.bpm).toBe(126);
    expect(updated.tracks[0]!.events.length).toBeGreaterThanOrEqual(base.tracks[0]!.events.length);
  });
});

describe("Canonical 19-character Studio 404 cast, song consolidation & CHIMERA G2P visemes", () => {
  test("removes non-canon leadsinger and routes rock-royalty-404 lead to neon", () => {
    expect(CAST.length).toBe(19);
    expect(CAST.some((v) => v.id === "leadsinger")).toBe(false);
    expect("leadsinger" in CAST_MANIFEST.characters).toBe(false);
    expect(canonicalCastId("leadsinger")).toBe("neon");
    expect(BIBLE_SOLO_ORDER.length).toBe(19);

    const rock = SONGBOOK.find((s) => s.id === "rock-royalty-404")!.make();
    expect(rock.lead).toBe("neon");
    expect(rock.tracks.some((t) => t.id === "leadsinger")).toBe(false);
    expect(rock.tracks.some((t) => t.id === "neon")).toBe(true);
  });

  test("store persists voice state under bumped moppet-voices-v4 key", () => {
    const storeSrc = readFileSync(new URL("../src/choir/store.ts", import.meta.url), "utf8");
    expect(storeSrc).toContain('"moppet-voices-v4"');
  });

  test("visemeMapper resolves phoneme shapes via CHIMERA G2P without song-specific lexicon hacks", () => {
    const mapperSrc = readFileSync(new URL("../src/stage/visemeMapper.ts", import.meta.url), "utf8");
    expect(mapperSrc).not.toContain("Ribbon and Felt");
    const state = resolveTabbyFacialState(
      1.15,
      "tabby",
      [
        {
          id: "b1",
          speakerId: "tabby",
          speakerIds: ["tabby"],
          speaker: "Tabby",
          speakerNames: ["Tabby"],
          speakerColors: ["#34D399"],
          isGroup: false,
          text: "found warm floor",
          startSec: 1.0,
          durationSec: 1.2,
          x: 0.5,
          y: 0.5,
          bg: "#000",
          fg: "#fff",
          color: "#34D399",
          tail: "down",
          words: [
            { text: "found", startSec: 1.0, endSec: 1.4 },
            { text: "warm", startSec: 1.4, endSec: 1.8 },
            { text: "floor", startSec: 1.8, endSec: 2.2 },
          ],
        },
      ],
      undefined,
      true,
    );
    expect(state.viseme).toBeGreaterThanOrEqual(0);
    expect(state.viseme).toBeLessThanOrEqual(7);
  });

  test("Fuzz and Clank synthesize clean, finite, voiced waveforms in CHIMERA WASM", () => {
    const FS = 48000;
    for (const id of ["fuzz", "clank"] as const) {
      const piece = SONGBOOK.find((s) => s.id === `bible-${id}`)!.make();
      const maxFrames = Math.min(FS * 6, Math.ceil(pieceSeconds(piece) * FS));
      const voice = CAST.find((v) => v.id === id)!;
      const track = piece.tracks.find((t) => t.id === id)!;
      const plan = planTrack(track, piece, voice);
      const exportsObj = new WebAssembly.Instance(moppetWasmModule, {}).exports as never;
      const core = new SingerCore(exportsObj, {
        sampleRate: FS,
        frames: maxFrames,
        hop: hopFor(FS),
        voice,
        speech: false,
        gestures: plan.gestures,
        nasal: plan.nasal,
        firstF0: midiToHz(plan.firstMidi),
      });
      while (core.rendered < maxFrames) core.step();

      let nonFinite = 0;
      let peak = 0;
      let sumSq = 0;
      for (let i = 0; i < core.stem.length; i++) {
        const s = core.stem[i]!;
        if (!Number.isFinite(s)) nonFinite++;
        else {
          peak = Math.max(peak, Math.abs(s));
          sumSq += s * s;
        }
      }
      const rms = Math.sqrt(sumSq / core.stem.length);
      expect(nonFinite).toBe(0);
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThan(2.5);
      expect(rms).toBeGreaterThan(0.005);

      const recCount = Math.floor(core.tele!.length / core.recordSize);
      let maxVoicing = 0;
      let maxF0 = 0;
      for (let r = 0; r < recCount; r++) {
        const off = r * core.recordSize;
        maxVoicing = Math.max(maxVoicing, core.tele![off + TELE.voicing]!);
        maxF0 = Math.max(maxF0, core.tele![off + TELE.f0]!);
      }
      expect(maxVoicing).toBeGreaterThan(0.45);
      expect(maxF0).toBeGreaterThan(55);
    }
  });

  test("uses VexTab 7 alias style inheritance, deduplicates Rock Royalty 404 marks, and maps exact UTF-16 note spans", () => {
    const rock = SONGBOOK.find((s) => s.id === "rock-royalty-404")!.make();
    const { source, notes } = compilePieceToVexTab(rock, { voices: CAST, studio404: true, mode: "conductor" });

    expect(source).toContain('alias v_click = "ink #');
    expect(source).not.toContain('mark "intro"');
    expect(source).toContain('name "Low Voc." shortName "L.V."');
    expect(notes.length).toBeGreaterThan(20);

    const { useFlats } = vexKeySignature(rock.key, rock.mode);
    for (const ref of notes.slice(0, 12)) {
      const token = source.slice(ref.start, ref.end);
      expect(token).toContain(midiToVexPitch(ref.midi, useFlats));
    }
  });

  test("MoppetCharacter extends CHIMERA body/source objects and timeToScoreLocation tracks Rock Royalty 404 at 00:53", async () => {
    const { MoppetCharacter, BASE_MOPPET_SOURCE } = await import("../src/choir/cast/moppet.ts");
    const { scoreMeasures, timeToScoreLocation } = await import("../src/choir/vextabPlayback.ts");

    const neon = new MoppetCharacter({ id: "neon", name: "Neon", role: "Lead", color: "#38BDF8", body: { female: 0.7, child: 0.2 } });
    expect(neon.bodyPreset).toBe("female");
    expect(neon.defaultF0).toBeGreaterThan(180);
    expect(neon.voice.source.pressure).toBe(BASE_MOPPET_SOURCE.pressure);
    expect(neon.createExpression()).toBeDefined();

    const rock = SONGBOOK.find((s) => s.id === "rock-royalty-404")!.make();
    const loc53 = timeToScoreLocation(rock, 53, 0);
    expect(loc53).not.toBeNull();
    // At 00:53 (118 BPM, 4/4 + 0.55s LEAD_IN), playback is in Chorus 1 (~bar 26), NOT overscrolled to bar 42!
    expect(loc53!.measure).toBeGreaterThanOrEqual(25);
    expect(loc53!.measure).toBeLessThanOrEqual(28);
    expect(scoreMeasures(rock).length).toBeGreaterThan(45);
  });
});
