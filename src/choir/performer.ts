/**
 * Unified Performer lookup + CHIMERA vocal tract presets.
 * Extends CHIMERA's official `PRESETS` (`@chimera/ui/body.ts`) and `MoppetCharacter`
 * (`cast/moppet.ts`) with zero dead FMV cel wrappers or fake Bestiary animal presets.
 */
import { PRESETS, type BodyMix } from "@chimera/ui/body.ts";
import { safeMoppetSize } from "./cast/moppet.ts";
import { collectCastAssetUrls, getCastCharacter, resolveManifestCel, type ActiveTakeState } from "./castManifest.ts";
import { getSongCastSpec, resolveSongCastId } from "./songCasting.ts";
import { STUDIO_404_CAST } from "./studio404.ts";
import { resolveStageVoiceColor } from "./voiceColors.ts";
import type { MoppetArtic, MoppetSource, MoppetVoice } from "./voices.ts";

export interface PerformerAvatarCel {
  readonly atlasUrl: string;
  readonly cols: number;
  readonly rows: number;
  readonly frame: number;
  readonly action: string;
  readonly source: "fmv-manifest" | "pin-atlas" | "sprite-pair";
  readonly anchorY?: number;
}

export interface PerformerIdentity {
  readonly id: string;
  readonly artKey: string;
  readonly name: string;
  readonly role: string;
  readonly color: string;
  readonly accentB: string;
  readonly scaleFactor?: number;
}

export interface PerformerPoseInput {
  readonly singing: boolean;
  readonly level: number;
  readonly open: number;
  readonly viseme: number;
}

export function resolvePerformerIdentity(
  voice: { id: string; name: string; role?: string; color: string },
  studio404: boolean,
  songTitle?: string,
): PerformerIdentity {
  const artKey = resolveSongCastId(voice.id, studio404, songTitle);
  const manifestChar = studio404 ? getCastCharacter(artKey) : undefined;
  const s404 = studio404 ? STUDIO_404_CAST[voice.id] : undefined;
  const displayOverride = studio404 ? getSongCastSpec(songTitle)?.voiceDisplayOverrides?.[voice.id] : undefined;
  const resolvedArtKey = manifestChar?.id ?? artKey;
  return {
    id: voice.id,
    artKey: resolvedArtKey,
    name: displayOverride?.name ?? manifestChar?.displayName ?? s404?.name ?? voice.name,
    role: displayOverride?.role ?? manifestChar?.role ?? s404?.role ?? voice.role ?? "CHIMERA performer",
    color: resolveStageVoiceColor(resolvedArtKey, 0, manifestChar?.color ?? s404?.color ?? voice.color),
    accentB: manifestChar?.accentB ?? "#e3bd7f",
    scaleFactor: manifestChar?.scaleFactor ?? 1,
  };
}

export function resolvePerformerCel(
  artKey: string,
  pose: PerformerPoseInput,
  beat: number,
  timeSec: number,
  plateIndex: number,
  mouthOpen: boolean,
  still = false,
  activeTake?: ActiveTakeState | null,
): PerformerAvatarCel {
  const compiled = resolveManifestCel(artKey, pose, beat, timeSec, plateIndex, mouthOpen, still, activeTake);
  if (compiled) return compiled;
  const stateName = mouthOpen || (pose.singing && pose.level > 0.14) ? "sing" : "rest";
  return { atlasUrl: `/rehearsal/img/${artKey}-${stateName}.webp`, cols: 1, rows: 1, frame: 0, action: stateName, source: "sprite-pair", anchorY: 0.95 };
}

export function performerAtlasUrls(artKey: string): string[] {
  const compiled = collectCastAssetUrls(artKey);
  return compiled.length > 0 ? compiled : [`/rehearsal/img/${artKey}-rest.webp`, `/rehearsal/img/${artKey}-sing.webp`];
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
