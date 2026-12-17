/**
 * Every song, skit and round's words, loaded strictly from `songs/*.song`.
 */
import { parseSongFile, type SongFile } from "./songFile.ts";

const SONG_ORDER: readonly string[] = [
  "intro.song",
  "tabby-solo.song",
  "found.song",
  "chip.song",
  "tabby.song",
  "gruff.song",
  "loading.song",
  "autocomplete.song",
  "rewind.song",
  "mainframe.song",
  "lullaby.song",
  "askme.song",
  "pip.song",
  "band-night.song",
  "quiet-bar.song",
  "neon-duet.song",
  "neon-canon.song",
  "neon-playbook.song",
  "zap.song",
  "take-two.song",
  "borrowed-light.song",
  "line.song",
  "right-on-cue.song",
  "late-answer.song",
  "every-socket.song",
  "close-up.song",
  "one-tape.song",
  "one-more-thing.song",
  "cue-intro.song",
  "cue-pairs.song",
  "cue-blank.song",
  "cue-playbook.song",
  "hush-codebase.song",
  "rock-royalty-404.song",
  "overdrive-404.song",
  "riff-clank-fuzz.song",
  "two-taps-for-a-stamp.song",
  "deck-audition.song",
  "tally-audition.song",
  "ozzi-audition.song",
  "tracker-hertz-cart.song",
  "cardboard-horse.song",
  "scout-winter-skiffle.song",
  "broadcast-404-mayhem.song",
  "hopper-winter-ska.song",
  "whiskers-winter-tango.song",
  "woolly-winter-lullaby.song",
  "rusty-winter-funk.song",
  "puddles-winter-pond.song",
  "macdonald-winter-bell.song",
  "hayley-winter-fiddle.song",
  "maisy-barn-hoedown.song",
  "sam-winter-porch.song",
  "cow-pasture-two-step.song",
  "mr-pig-pocket-watch.song",
  "puddles-minnow-barcarolle.song",
  "patchwork-storybook-jubilee.song",
  "jenny-penny-recess-bell.song",
  "rafter-three-midnight-rag.song",
  "toby-toasty-feathers-chrome.song",
  "skit-room-tone.song",
  "skit-rerun.song",
  "skit-toaster.song",
  "skit-pocket-watch-court.song",
  "skit-pond-judges.song",
  "skit-greenroom-toast.song",
  "skit-all-rise.song",
  "skit-letter.song",
  "skit-cast-check-1.song",
  "skit-cast-check-2.song",
  "skit-cast-check-3.song",
  "round.song",
  "good-bit.song",
];

function loadDiskSheets(): [string, string][] {
  if (typeof Bun !== "undefined") {
    const fs: typeof import("node:fs") = import.meta.require("node:fs");
    const path: typeof import("node:path") = import.meta.require("node:path");
    const dir = path.resolve(import.meta.dir, "../../songs");
    return SONG_ORDER.flatMap((name) => {
      const p = path.join(dir, name);
      return fs.existsSync(p) ? [[name, fs.readFileSync(p, "utf8")] as [string, string]] : [];
    });
  }
  const globbed = import.meta.glob<string>("../../songs/*.song", { eager: true, import: "default", query: "?raw" });
  const byName = new Map<string, string>(
    Object.entries(globbed).map(([k, v]) => [k.split("/").pop()!, v]),
  );
  return SONG_ORDER.flatMap((name) => {
    const v = byName.get(name);
    return v !== undefined ? [[name, v] as [string, string]] : [];
  });
}

const FILES: [string, string][] = loadDiskSheets();

/** Each lead sheet's file name and text as loaded (updated in place when the app saves one). */
export const SONG_SOURCES = new Map<string, string>(FILES);

export const SONG_FILES: SongFile[] = FILES.map(([name, text]) => parseSongFile(text, `songs/${name}`));

function extractSongHeaderWorld(text: string): string | undefined {
  for (const raw of text.split("\n")) {
    const clean = raw.replace(/\s+#.*$/, "").trim();
    if (!clean) continue;
    if (clean.startsWith("[")) break;
    const m = /^(?:world|worldid):\s*(.+)$/i.exec(clean);
    if (m?.[1]) return m[1].trim();
  }
  return undefined;
}

/** Explicit `world:` universe tags parsed directly from `songs/*.song` headers (keyed by id and title). */
export const SONG_WORLD_IDS: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  FILES.forEach(([, text], idx) => {
    const worldId = extractSongHeaderWorld(text);
    const parsed = SONG_FILES[idx];
    if (!worldId || !parsed) return;
    map.set(parsed.id, worldId);
    const title = parsed.kind === "song" ? parsed.song.title : parsed.kind === "skit" ? parsed.skit.title : "";
    if (title) map.set(title, worldId);
  });
  return map;
})();

export function getSongWorldId(idOrTitle?: string): string | undefined {
  return idOrTitle ? SONG_WORLD_IDS.get(idOrTitle) : undefined;
}

/** Hydrate browser-persisted draft `.song` sheets into memory at startup (`src/app/wire.ts`). */
export function hydrateDraftSheets(drafts: Readonly<Record<string, string>>): SongFile[] {
  const added: SongFile[] = [];
  for (const [name, text] of Object.entries(drafts)) {
    if (!/^(skit-)?draft-[a-z0-9-]+\.song$/.test(name) || typeof text !== "string") continue;
    if (SONG_SOURCES.has(name)) continue;
    try {
      const parsed = parseSongFile(text, name);
      SONG_SOURCES.set(name, text);
      SONG_FILES.push(parsed);
      added.push(parsed);
    } catch {
      /* Ignore a damaged browser draft. */
    }
  }
  return added;
}

export function registerDraftInMemory(file: string, text: string): void {
  SONG_SOURCES.set(file, text);
}

/** The file a song, skit or the round's words came from. */
export function fileOf(id: string, kind: SongFile["kind"]): string {
  return kind === "skit" ? `skit-${id}.song` : `${id}.song`;
}

export function catalogSong(id: string) {
  const file = SONG_FILES.find((f) => f.id === id);
  if (file?.kind !== "song") throw new Error(`Missing song: ${id}`);
  return file.song;
}

export function introLyrics(id: string, _studio404 = true): string[] {
  const song = catalogSong("intro");
  return song.sections.find((section) => section.name === id)?.lines.flatMap((line) => ("rest" in line ? [] : [line.words])) ?? [];
}
