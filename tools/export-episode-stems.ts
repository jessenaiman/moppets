/**
 * Headless CLI exporter for Stage 1 audio stems (`48,000 Hz` PCM WAV) and `24.0 FPS` cue sheet:
 *   bun run export:episode -- --song songs/riff-clank-fuzz.song --episode riff-clank-fuzz [--out <dir>]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { call, initChimera } from "@chimera/wasm/chimera.ts";
import { withSongMidi } from "../src/choir/midi.ts";
import { wavBytes } from "../src/choir/mix.ts";
import type { Piece } from "../src/choir/music.ts";
import { beatSeconds, LEAD_IN, planTrack } from "../src/choir/plan.ts";
import { poseFromRecord } from "../src/choir/pose.ts";
import { hopFor, midiToHz, SingerCore, TELE, type EngineExports } from "../src/choir/singerCore.ts";
import { buildSong } from "../src/choir/songbook.ts";
import { parseSongFile } from "../src/choir/songFile.ts";
import { CAST } from "../src/choir/voices.ts";
import { evaluateDeterministicStageBlocking } from "../src/stage/stageCueCurves.ts";
import { renderBandWav } from "./export-band-wav.ts";

import { resolveEpisodeDir } from "./song-route-handlers.ts";

const SAMPLE_RATE = 48_000;
const FPS = 24;
const SAMPLES_PER_FRAME = SAMPLE_RATE / FPS;

interface CliArgs {
  songPath: string;
  episode: string;
  outDir: string;
}

function parseArgs(argv: string[]): CliArgs {
  const getFlag = (name: string) => {
    const idx = argv.indexOf(name);
    return idx >= 0 ? argv[idx + 1] : undefined;
  };
  const songPath = getFlag("--song");
  if (!songPath) throw new Error("Usage: bun run export:episode -- --song <songs/slug.song> [--episode <slug>] [--out <dir>]");
  const slug = basename(songPath, ".song");
  const episode = (getFlag("--episode") ?? slug).trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(episode)) throw new Error(`Invalid episode slug: ${episode}`);
  const epDir = resolveEpisodeDir(episode);
  if (!epDir) throw new Error(`Invalid episode slug: ${episode}`);
  const outDir = resolve(getFlag("--out") ?? `${epDir}/audio`);
  return { songPath: resolve(songPath), episode, outDir };
}

async function initHeadlessChimera(): Promise<EngineExports> {
  const wasmBytes = readFileSync(resolve("src/audio/moppet.wasm"));
  await initChimera(wasmBytes);
  const mod = await WebAssembly.compile(wasmBytes);
  const inst = await WebAssembly.instantiate(mod, {});
  const cmuPath = resolve("node_modules/chimera-voice/public/data/cmudict.txt.gz");
  if (existsSync(cmuPath)) {
    const dict = gunzipSync(readFileSync(cmuPath)).toString("utf8");
    call("g2pLoad", { text: dict });
  }
  return inst.exports as unknown as EngineExports;
}

function sampleTrackCurves24Fps(tele: Float32Array | null, recordSize: number, hop: number, totalFrames: number) {
  const count = Math.ceil(totalFrames / SAMPLES_PER_FRAME);
  const curves: { f: number; rms: number; viseme: number; open: number; jaw: number; round: number; voicing: number; f0: number }[] = [];
  const hops = tele && recordSize ? Math.floor(tele.length / recordSize) : 0;
  for (let f = 0; f < count; f++) {
    const sampleIdx = f * SAMPLES_PER_FRAME;
    const h = Math.min(Math.max(0, hops - 1), Math.floor(sampleIdx / hop));
    if (!tele || !hops) {
      curves.push({ f, rms: 0, viseme: 0, open: 0, jaw: 0, round: 0, voicing: 0, f0: 0 });
      continue;
    }
    const off = h * recordSize;
    const p = poseFromRecord(tele, off);
    const round3 = (v: number) => Math.round(v * 1000) / 1000;
    curves.push({
      f,
      rms: round3(tele[off + TELE.outRms] ?? 0),
      viseme: p.viseme,
      open: round3(p.open),
      jaw: round3(p.jaw),
      round: round3(p.round),
      voicing: round3(p.voicing),
      f0: Math.round(p.f0 * 10) / 10,
    });
  }
  return curves;
}

function renderVocalStem(exports: EngineExports, piece: Piece, trackIdx: number, totalFrames: number, hop: number) {
  const track = piece.tracks[trackIdx]!;
  const voice = CAST.find((v) => v.id === track.id) ?? CAST[0]!;
  const plan = track.events.length ? planTrack(track, piece, voice) : null;
  if (!plan) {
    return { id: track.id, wav: wavBytes(new Float32Array(totalFrames), SAMPLE_RATE), curves: sampleTrackCurves24Fps(null, 0, hop, totalFrames) };
  }
  const singer = new SingerCore(exports, {
    sampleRate: SAMPLE_RATE,
    frames: totalFrames,
    hop,
    voice,
    gestures: plan.gestures,
    nasal: plan.nasal,
    speech: piece.kind === "skit",
    firstF0: midiToHz(plan.firstMidi),
    brightnessEvents: plan.brightnessEvents,
    actingEvents: plan.actingEvents,
    recordTelemetry: true,
    compactRests: false,
  });
  while (singer.rendered < totalFrames) singer.step();
  const curves = sampleTrackCurves24Fps(singer.tele, singer.recordSize, hop, totalFrames);
  const wav = wavBytes(singer.stem, SAMPLE_RATE);
  singer.dispose();
  return { id: track.id, wav, curves };
}

function buildCueSheet(
  id: string,
  piece: Piece,
  totalFrames: number,
  vocalStems: Record<string, string>,
  tracks: Record<string, ReturnType<typeof sampleTrackCurves24Fps>>,
  hasBandAudio: boolean,
) {
  const bs = beatSeconds(piece);
  const toSec = (beat: number) => Math.round((LEAD_IN + beat * bs) * 1000) / 1000;
  const toFrame = (beat: number) => Math.round((LEAD_IN + beat * bs) * FPS);
  const phrases = piece.tracks.flatMap((t) => {
    if (!t.phrases?.length) return [];
    return t.phrases.map((text, idx) => {
      const evs = t.events.filter((e) => e.line === idx);
      const startBeat = evs[0]?.beat ?? 0;
      const last = evs[evs.length - 1];
      const endBeat = last ? last.beat + last.beats : startBeat;
      return { who: t.id, text, startSec: toSec(startBeat), endSec: toSec(endBeat), startFrame: toFrame(startBeat), endFrame: toFrame(endBeat) };
    });
  });
  return {
    fps: FPS,
    sampleRate: SAMPLE_RATE,
    samplesPerFrame: SAMPLES_PER_FRAME,
    totalSamples: totalFrames,
    totalFrames: Math.ceil(totalFrames / SAMPLES_PER_FRAME),
    durationSec: Math.round((totalFrames / SAMPLE_RATE) * 1000) / 1000,
    leadInSec: LEAD_IN,
    song: { id, title: piece.title, bpm: piece.bpm, meter: piece.meter ?? "4/4", beats: piece.beats, lead: piece.lead, stage: piece.stage ?? piece.tracks.map((t) => t.id) },
    sections: (piece.sections ?? []).map((s) => ({ name: s.name, beat: s.beat, startSec: toSec(s.beat), startFrame: toFrame(s.beat) })),
    phrases,
    cameraCues: (piece.cameraCues ?? []).map((c) => ({ ...c, startFrame: toFrame(c.beat), endFrame: toFrame(c.beat + c.beats) })),
    stems: { band: hasBandAudio ? "stem_band.wav" : null, vocals: vocalStems },
    stageBlocking: evaluateDeterministicStageBlocking(piece, totalFrames / SAMPLE_RATE, FPS),
    tracks,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const raw = readFileSync(args.songPath, "utf8");
  const parsed = parseSongFile(raw, args.songPath);
  if (parsed.kind !== "song") throw new Error(`Only song files are supported right now (got ${parsed.kind})`);
  const exports = await initHeadlessChimera();
  const piece = withSongMidi(parsed.id, buildSong(parsed.song));
  const totalSec = LEAD_IN + piece.beats * beatSeconds(piece) + 1.0;
  const totalFrames = Math.ceil(totalSec * SAMPLE_RATE);
  const hop = hopFor(SAMPLE_RATE);

  mkdirSync(args.outDir, { recursive: true });
  const vocalStems: Record<string, string> = {};
  const tracks: Record<string, ReturnType<typeof sampleTrackCurves24Fps>> = {};
  for (let i = 0; i < piece.tracks.length; i++) {
    const res = renderVocalStem(exports, piece, i, totalFrames, hop);
    const file = `stem_${res.id}.wav`;
    writeFileSync(resolve(args.outDir, file), new Uint8Array(res.wav));
    vocalStems[res.id] = file;
    tracks[res.id] = res.curves;
    console.log(`wrote ${file}`);
  }
  const band = await renderBandWav(piece, SAMPLE_RATE, totalFrames, LEAD_IN);
  writeFileSync(resolve(args.outDir, "stem_band.wav"), new Uint8Array(band.wav));
  console.log(`wrote stem_band.wav (${band.hasAudio ? "audio" : "silent"})`);
  const cues = buildCueSheet(parsed.id, piece, totalFrames, vocalStems, tracks, band.hasAudio);
  writeFileSync(resolve(args.outDir, "cues_24fps.json"), JSON.stringify(cues, null, 2) + "\n");
  console.log(`wrote cues_24fps.json -> ${args.outDir}`);
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
