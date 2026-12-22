/**
 * Declarative per-song Bible casting, riser band lineups, and directed takes (`S-5`, `D-9`).
 *
 * Every Studio 404 character uses one canonical Character Bible ID (`neon`, `cue`, `folio`, `watt`, `tracker`,
 * `tabby`, `gruff`, `chip`, `clank`, `zap`, `hertz`, `ozzi`, `deck`, `tally`, `clacker`, `click`, `fuzz`,
 * `leadsinger`, `moonbell`, `thrum`) across songs, voices, console, and stage.
 * `voiceToCast` is used strictly when an ensemble song deliberately casts a synthesis voice into a guest/band role.
 */
import { canonicalCastId } from "./voiceColors.ts";

interface TimedDirectedTake {
  readonly who: string;
  readonly take: string;
  readonly startSec: number;
  readonly durationSec?: number;
}

export interface SongCastSpec {
  readonly roomId?: string;
  readonly worldId?: string;
  readonly voiceToCast?: Readonly<Record<string, string>>;
  readonly voiceDisplayOverrides?: Readonly<Record<string, { name: string; role?: string }>>;
  readonly riserBand?: readonly string[];
  readonly broadcastMic?: { readonly x: number; readonly z: number; readonly scale: number };
  readonly pullTabStopX?: number;
  readonly theaterPropMarks?: Readonly<Record<string, { readonly x: number; readonly z: number }>>;
  readonly performerMarks?: Readonly<Record<string, {
    baseX: number; baseZ: number; onRiser: boolean; rotY?: number; foldLayer?: number; topY?: number; sideTickerRig?: boolean; instrument?: "kit" | "piano" | "boxes"; heightScale?: number;
  }>>;
  readonly timedTakes?: readonly TimedDirectedTake[];
  readonly extraRiserCast?: readonly string[];
  /** Hold unintroduced performers off-view in the wings until they walk onto their mark to sing. */
  readonly walkOnIntro?: boolean;
}

export interface EnsembleSongLike {
  readonly id?: string;
  readonly title?: string;
  readonly tab?: string;
  readonly ensemble?: boolean;
  readonly stage?: readonly string[];
}

const ENSEMBLE_IDS = new Set(["intro", "the-first-hello"]);
const ENSEMBLE_TITLES = new Set(["The First Hello"]);

/** Returns true only for explicitly labeled Ensemble songs (like `intro` / *The First Hello*). */
export function isEnsembleSong(songOrId?: string | EnsembleSongLike | null): boolean {
  if (!songOrId) return false;
  if (typeof songOrId === "string") {
    const clean = songOrId.trim();
    return ENSEMBLE_IDS.has(clean.toLowerCase()) || ENSEMBLE_TITLES.has(clean) || /\bensemble\b/i.test(clean);
  }
  if (songOrId.ensemble === true) return true;
  if (songOrId.id && ENSEMBLE_IDS.has(songOrId.id.toLowerCase())) return true;
  if (songOrId.title && (ENSEMBLE_TITLES.has(songOrId.title) || /\bensemble\b/i.test(songOrId.title))) {
    return true;
  }
  if (songOrId.tab && /\bensemble\b/i.test(songOrId.tab)) return true;
  return false;
}

export interface ProsceniumMark {
  readonly baseX: number;
  readonly baseZ: number;
  readonly onRiser: boolean;
}

/** Fixed 2.5D proscenium marks evenly spacing the active `.song` `stage:` cast (no 3D blocking JSON). */
export function fixedProsceniumMarks(castIds: readonly string[]): Record<string, ProsceniumMark> {
  const unique = [...new Set(castIds.map(canonicalCastId))];
  const n = unique.length;
  const span = Math.min(6.4, Math.max(1.2, (n - 1) * 1.05));
  const out: Record<string, ProsceniumMark> = {};
  unique.forEach((id, i) => {
    const t = n <= 1 ? 0 : i / (n - 1) - 0.5;
    out[id] = { baseX: Number((t * span).toFixed(3)), baseZ: Number((Math.abs(t) * 0.35).toFixed(3)), onRiser: false };
  });
  return out;
}

const SONG_CASTING: Readonly<Record<string, SongCastSpec>> = {};

export function getSongCastSpec(songTitle?: string): SongCastSpec | undefined {
  return songTitle ? SONG_CASTING[songTitle] : undefined;
}

/** Resolve the Studio 404 Bible `castId` for a CHIMERA voice track ID inside `songTitle`. */
export function resolveSongCastId(voiceId: string, _studio404 = true, songTitle?: string): string {
  const spec = getSongCastSpec(songTitle);
  const override = spec?.voiceToCast?.[voiceId];
  if (override) return canonicalCastId(override);
  return canonicalCastId(voiceId);
}
