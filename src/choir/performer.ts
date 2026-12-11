/**
 * Unified Performer identity lookup + CHIMERA vocal tract presets.
 * Extends CHIMERA's official `PRESETS` (`@chimera/ui/body.ts`) and `MoppetCharacter`
 * (`cast/moppet.ts`) with zero legacy castManifest or rehearsal sprite hacks.
 */
import { PRESETS, type BodyMix } from "@chimera/ui/body.ts";
import { safeMoppetSize } from "./cast/moppet.ts";
import { getSongCastSpec, resolveSongCastId } from "./songCasting.ts";
import { resolveStageVoiceColor } from "./voiceColors.ts";
import type { MoppetArtic, MoppetSource, MoppetVoice } from "./cast/moppet.ts";
import type { PerformerAvatarCel, PerformerIdentity, PerformerPoseInput } from "./performerTypes.ts";

export type { PerformerAvatarCel, PerformerIdentity, PerformerPoseInput };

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

export interface ChimeraPhysicsPreset {
  readonly id: string;
  readonly label: string;
  readonly size: number;
  readonly body: BodyMix;
  readonly artic: Partial<MoppetArtic>;
  readonly source: Partial<MoppetSource>;
  readonly vibrato: number;
}

export const CHIMERA_VOICE_PRESETS: readonly ChimeraPhysicsPreset[] = [
  { id: "pop-lead", label: "Bright Pop Lead", size: 1.0, body: { ...PRESETS.female, child: 0.25 }, artic: { larynx: 0.28, epilarynx: 0.28, velum: 0.04 }, source: { tension: 0.58, brightness: 0.42, roughness: 0.05, breathiness: 0.1 }, vibrato: 22 },
  { id: "barbershop", label: "Barbershop Blend", size: 1.0, body: { female: 0.25, child: 0.05 }, artic: { larynx: 0.08, root: 0.08, epilarynx: 0.22 }, source: { tension: 0.54, brightness: 0.34, roughness: 0.04, breathiness: 0.1 }, vibrato: 12 },
  { id: "soul-alto", label: "Warm Soul Alto", size: 1.02, body: PRESETS.female, artic: { larynx: -0.12, root: 0.1, epilarynx: 0.24 }, source: { tension: 0.52, brightness: 0.3, roughness: 0.12, breathiness: 0.16 }, vibrato: 28 },
  { id: "treble-kid", label: "Treble Choir", size: 1.05, body: PRESETS.child, artic: { larynx: 0.35, epilarynx: 0.22, velum: 0.03 }, source: { tension: 0.55, brightness: 0.38, roughness: 0.03, breathiness: 0.12 }, vibrato: 16 },
  { id: "sub-bass", label: "Sub-Bass Anchor", size: 1.32, body: PRESETS.male, artic: { larynx: -0.65, root: -0.2, epilarynx: 0.2, ventricular: 0.18 }, source: { tension: 0.44, brightness: 0.2, roughness: 0.24, pressure: 7.8 }, vibrato: 10 },
  { id: "tuvan", label: "Tuvan Overtone", size: 1.08, body: PRESETS.male, artic: { larynx: -0.75, root: -0.3, epilarynx: 0.65, ventricular: 0.55 }, source: { tension: 0.66, brightness: 0.48, roughness: 0.32, pressure: 8.2 }, vibrato: 6 },
];

export function applyPresetToVoice(v: MoppetVoice, preset: ChimeraPhysicsPreset): void {
  v.body = { ...v.body, ...preset.body };
  v.size = safeMoppetSize(v.body, preset.size);
  v.artic = { ...v.artic, ...preset.artic };
  v.source = { ...v.source, ...preset.source };
  v.vibrato = preset.vibrato;
}
