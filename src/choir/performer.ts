/**
 * Unified Performer identity lookup + CHIMERA vocal tract presets.
 * Extends CHIMERA's official `PRESETS` (`@chimera/ui/body.ts`) and `MoppetCharacter`
 * (`cast/moppet.ts`) with zero legacy castManifest or rehearsal sprite hacks.
 */
import { getSongCastSpec, resolveSongCastId } from "./songCasting.ts";
import { resolveStageVoiceColor } from "./voiceColors.ts";
import type { PerformerIdentity } from "./performerTypes.ts";

export type { PerformerIdentity };

export function resolvePerformerIdentity(
  voice: { id: string; name: string; role?: string; color: string },
  studio404: boolean,
  songTitle?: string,
): PerformerIdentity {
  const artKey = resolveSongCastId(voice.id, studio404, songTitle);
  const displayOverride = studio404 ? getSongCastSpec(songTitle)?.voiceDisplayOverrides?.[voice.id] : undefined;
  return {
    id: voice.id,
    artKey,
    name: displayOverride?.name ?? voice.name,
    role: displayOverride?.role ?? voice.role ?? "CHIMERA performer",
    color: resolveStageVoiceColor(artKey, 0, voice.color),
    accentB: "#e3bd7f",
    scaleFactor: 1,
  };
}
