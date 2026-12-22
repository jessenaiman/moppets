import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { BasicMIDI, SoundBankLoader, SpessaSynthProcessor, SpessaSynthSequencer } from "spessasynth_core";
import { midiBytes } from "../src/choir/midi.ts";
import { wavBytes } from "../src/choir/mix.ts";
import type { Piece } from "../src/choir/music.ts";

const SOUNDFONT_PATH = resolve("public/soundfonts/GeneralUserGS.sf3");
const BLOCK_SIZE = 128;
const DEFAULT_SAMPLE_RATE = 48_000;

/**
 * Render only the instrumental band + beatbox tracks of `piece` to 48 kHz stereo WAV bytes
 * via `spessasynth_core` (`SpessaSynthProcessor` + `SpessaSynthSequencer`), aligned to `LEAD_IN`.
 */
export async function renderBandWav(
  piece: Piece,
  sampleRate: number,
  totalFrames: number,
  leadInSec: number,
): Promise<{ wav: ArrayBuffer; hasAudio: boolean }> {
  const bandOnly: Piece = { ...piece, tracks: [] };
  const smf = midiBytes(bandOnly);
  const midi = BasicMIDI.fromArrayBuffer(smf.slice().buffer);
  const left = new Float32Array(totalFrames);
  const right = new Float32Array(totalFrames);
  const hasNotes = midi.tracks.some((tr, i) => i > 0 && tr.channels.size > 0);
  if (!hasNotes || !existsSync(SOUNDFONT_PATH)) {
    return { wav: wavBytes(left, sampleRate, right), hasAudio: false };
  }

  const sfRaw = readFileSync(SOUNDFONT_PATH);
  const bank = SoundBankLoader.fromArrayBuffer(sfRaw.slice().buffer);
  const synth = new SpessaSynthProcessor(sampleRate);
  synth.soundBankManager.addSoundBank(bank, "main");
  await synth.ready;

  const seq = new SpessaSynthSequencer(synth);
  seq.loopCount = 0;
  seq.loadNewSongList([midi]);
  seq.play();

  let filled = Math.min(totalFrames, Math.max(0, Math.round(leadInSec * sampleRate)));
  while (filled < totalFrames) {
    seq.processTick();
    const count = Math.min(BLOCK_SIZE, totalFrames - filled);
    synth.process(left, right, filled, count);
    filled += count;
  }

  let peak = 0;
  for (let i = 0; i < totalFrames; i++) {
    peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
  }
  if (peak > 0.94) {
    const scale = 0.94 / peak;
    for (let i = 0; i < totalFrames; i++) {
      left[i]! *= scale;
      right[i]! *= scale;
    }
  }
  return { wav: wavBytes(left, sampleRate, right), hasAudio: peak > 1e-4 };
}

async function runCli(argv: string[]): Promise<void> {
  const flag = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const songId = (flag("--song") ?? "").trim();
  const outPath = flag("--out");
  if (!/^[a-z0-9-]+$/i.test(songId) || !outPath) {
    throw new Error("Usage: bun tools/export-band-wav.ts --song <id> --out <stem_band.wav>");
  }
  const songPath = resolve("songs", `${songId}.song`);
  if (!existsSync(songPath)) throw new Error(`Missing song: songs/${songId}.song`);
  const [{ withSongMidi }, { beatSeconds, LEAD_IN }, { buildSong }, { parseSongFile }] = await Promise.all([
    import("../src/choir/midi.ts"),
    import("../src/choir/plan.ts"),
    import("../src/choir/songbook.ts"),
    import("../src/choir/songFile.ts"),
  ]);
  const parsed = parseSongFile(readFileSync(songPath, "utf8"), songPath);
  if (parsed.kind !== "song") throw new Error(`Only song files are supported (got ${parsed.kind})`);
  const piece = withSongMidi(parsed.id, buildSong(parsed.song));
  const totalFrames = Math.ceil((LEAD_IN + piece.beats * beatSeconds(piece) + 1.0) * DEFAULT_SAMPLE_RATE);
  const { wav, hasAudio } = await renderBandWav(piece, DEFAULT_SAMPLE_RATE, totalFrames, LEAD_IN);
  const absOut = resolve(outPath);
  mkdirSync(dirname(absOut), { recursive: true });
  writeFileSync(absOut, new Uint8Array(wav));
  console.log(JSON.stringify({
    ok: true,
    hasAudio,
    sampleRate: DEFAULT_SAMPLE_RATE,
    channels: 2,
    frames: totalFrames,
    durationSec: Math.round((totalFrames / DEFAULT_SAMPLE_RATE) * 1000) / 1000,
    bytes: wav.byteLength,
  }));
}

if (import.meta.main) {
  void runCli(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
