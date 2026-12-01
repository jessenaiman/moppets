/**
 * Canonical Studio 404 Character Bible Solo Review registry — derived directly from `CAST_MANIFEST`
 * so no character needs boilerplate `songs/bible-*.song` or `.mid` files.
 */
import { CAST_MANIFEST } from "./castManifest.ts";

export interface BibleSoloEntry {
  readonly index: number;
  readonly castId: string;
  readonly bibleDir: string;
  readonly lessonId: string;
  readonly songTitle: string;
  readonly voiceId: string;
  readonly expectedClips: readonly string[];
  readonly vocalSyncFocus: string;
  readonly ikFocus: string;
}

export const BIBLE_SOLO_ORDER: readonly BibleSoloEntry[] = Object.values(CAST_MANIFEST.characters)
  .sort((a, b) => a.id.localeCompare(b.id))
  .map((ch, idx) => {
    const clips = Object.keys(ch.clips);
    return {
      index: idx + 1,
      castId: ch.id,
      bibleDir: ch.bibleDir,
      lessonId: `bible-${ch.id}`,
      songTitle: `Bible · ${ch.displayName}`,
      voiceId: ch.id,
      expectedClips: clips,
      vocalSyncFocus: `${ch.role} — CHIMERA vocal tract & articulator sync`,
      ikFocus: `Clips (${clips.join(", ")}) + stage anchor & gesture verification`,
    };
  });

/** Compact inherited solo audition lead sheets synthesized from cast metadata (replaces 40 `songs/bible-*` files). */
export function buildBibleSoloSheets(): [string, string][] {
  return BIBLE_SOLO_ORDER.map((entry) => {
    const ch = CAST_MANIFEST.characters[entry.castId];
    const takeKeys = ch ? Object.keys(ch.directedTakes) : [];
    const primaryTake = takeKeys[0];
    const takeCue = primaryTake ? ` ; take ${primaryTake}` : "";
    const text = [
      `title: ${entry.songTitle}`,
      `id: ${entry.lessonId}`,
      `tab: ${entry.songTitle}`,
      `about: Studio 404 Character Bible solo showcase for ${ch?.displayName ?? entry.castId}`,
      `lead: ${entry.voiceId}`,
      `key: C major`,
      `bpm: 112`,
      `backing:`,
      `bass: none`,
      `stage: ${entry.castId}`,
      `breath: .5`,
      `finale: "Shine" on 0`,
      ``,
      `[Vocal Sync]`,
      `"Step right out on the stage" = 0 2 4 5 4 2/2.5 | I 4, V 4 ; do nod ; move center 3 ; cam wide`,
      `"Hold one clear note up high" = 4 5 7 5 4 0/2.5 | IV 4, I 4 ; do tilt${takeCue} ; cam closeup`,
      ``,
      `[Stage Motion]`,
      `"Turn left then bow right down" = 2 4 5 4 2 1/2.5 | II 4, V 4 ; do cheer ; dance 4 ; cam low-angle`,
      `"Four oh four shines tonight" = 4 5 7 5 2 0/2.5 | IV 4, I 4 ; do bow ; celebrate 4 ; cam wide`,
      ``,
    ].join("\n");
    return [`${entry.lessonId}.song`, text];
  });
}
