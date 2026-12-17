/**
 * OO Moppet Character Base (`MoppetCharacter`):
 * Directly extends CHIMERA's canonical upstream `HumanArtic`, `VoiceSource`, `BodyMix`
 * (`@chimera/wasm/types.ts`), `PRESETS` / `bodyWeights` / `nearestBody` / `defaultF0` / `bodyLabel`
 * (`@chimera/ui/body.ts`), live `catalog` defaults (`@chimera/wasm/chimera.ts`), and damped-spring
 * `Expression` (`@chimera/ui/render/expression.ts`) instead of reinventing voice/body structs.
 */
import { call, chimeraReady } from "@chimera/wasm/chimera.ts";
import type { BodyMix, HumanArtic, VoiceSource } from "@chimera/wasm/types.ts";
import { bodyLabel, bodyWeights, defaultF0, nearestBody, PRESETS } from "@chimera/ui/body.ts";
import { Expression } from "@chimera/ui/render/expression.ts";
import { resolveVoiceColorPair, type VoiceColorPair } from "../voiceColors.ts";

export type MoppetArtic = Pick<HumanArtic, "larynx" | "velum" | "root" | "epilarynx" | "ventricular">;
export type MoppetSource = Pick<
  VoiceSource,
  "tension" | "breathiness" | "roughness" | "brightness" | "pressure" | "glide" | "drift"
> &
  Partial<Pick<VoiceSource, "fry" | "vibratoRate">>;

export interface MoppetVoice {
  speechModulation?: { hz: number; depth: number };
  id: string;
  name: string;
  role: string;
  color: string;
  body: BodyMix;
  size?: number;
  artic: MoppetArtic;
  source: MoppetSource;
  vibrato: number;
  register: [number, number];
  octave: number;
  level: number;
  lyrics: string[];
}

export type PropEffect = "reels" | "typewriter" | "lamps" | "sac" | "dial" | "scope" | "led";
export const MOPPET_STAGE_ACTIONS = ["idle", "sing", "walk", "jump", "spin", "bow"] as const;
export type MoppetActionId = (typeof MOPPET_STAGE_ACTIONS)[number];

export interface Moppet {
  readonly voice: MoppetVoice;
  readonly art: "cels" | "solo";
  readonly prop: PropEffect;
  readonly pad: string;
  readonly seat?: number;
}

const FALLBACK_SOURCE: Readonly<MoppetSource> = {
  tension: 0.5,
  breathiness: 0.15,
  roughness: 0.1,
  brightness: 0.25,
  pressure: 7.2,
  glide: 0.06,
  drift: 4.0,
  vibratoRate: 6.0,
};

const FALLBACK_ARTIC: Readonly<MoppetArtic> = {
  larynx: 0,
  velum: 0.04,
  root: 0,
  epilarynx: 0.12,
  ventricular: 0,
};

function resolveChimeraDefaults(): { source: Readonly<MoppetSource>; artic: Readonly<MoppetArtic> } {
  if (!chimeraReady()) return { source: FALLBACK_SOURCE, artic: FALLBACK_ARTIC };
  const cat = call<{ neutral: HumanArtic; defaultSource: VoiceSource }>("catalog");
  const s = cat.defaultSource;
  return {
    source: {
      tension: s.tension,
      breathiness: s.breathiness,
      roughness: s.roughness,
      brightness: s.brightness,
      pressure: Math.max(7.2, s.pressure),
      glide: s.glide,
      drift: s.drift,
      fry: s.fry,
      vibratoRate: s.vibratoRate,
    },
    artic: {
      larynx: cat.neutral.larynx,
      velum: Math.max(0.04, cat.neutral.velum),
      root: cat.neutral.root,
      epilarynx: Math.max(0.12, cat.neutral.epilarynx),
      ventricular: cat.neutral.ventricular,
    },
  };
}

const DEFAULTS = resolveChimeraDefaults();
export const BASE_MOPPET_SOURCE: Readonly<MoppetSource> = DEFAULTS.source;
export const BASE_MOPPET_ARTIC: Readonly<MoppetArtic> = DEFAULTS.artic;

export interface MoppetCharacterSpec {
  speechModulation?: MoppetVoice["speechModulation"];
  id: string;
  name: string;
  role: string;
  color: string;
  body?: Partial<BodyMix>;
  size?: number;
  artic?: Partial<MoppetArtic>;
  source?: Partial<MoppetSource>;
  vibrato?: number;
  register?: [number, number];
  octave?: number;
  level?: number;
  lyrics?: string[];
  art?: "cels" | "solo";
  prop?: PropEffect;
  pad?: string;
  seat?: number;
}

const BODY_SCALE = { male: 1.0, female: 0.87, child: 0.74 } as const;

/** Clamp `size` using CHIMERA's `bodyWeights` so `effectiveBodyScale * size >= 0.75` (above 0.65 phonation floor). */
export function safeMoppetSize(body: BodyMix, requestedSize = 1): number {
  const approxScale = bodyWeights(body).reduce((sum, [preset, w]) => sum + w * BODY_SCALE[preset], 0);
  const minSize = 0.75 / Math.max(0.65, approxScale);
  return Number(Math.max(minSize, Math.min(1.6, requestedSize)).toFixed(3));
}

export class MoppetCharacter implements Moppet {
  readonly voice: MoppetVoice;
  readonly art: "cels" | "solo";
  readonly prop: PropEffect;
  readonly pad: string;
  readonly seat?: number;
  readonly actions: readonly MoppetActionId[] = MOPPET_STAGE_ACTIONS;

  constructor(spec: MoppetCharacterSpec) {
    const body: BodyMix = { ...PRESETS.male, ...spec.body };
    this.voice = {
      speechModulation: spec.speechModulation,
      id: spec.id,
      name: spec.name,
      role: spec.role,
      color: spec.color,
      body,
      size: safeMoppetSize(body, spec.size ?? 1),
      artic: { ...BASE_MOPPET_ARTIC, ...spec.artic },
      source: { ...BASE_MOPPET_SOURCE, ...spec.source },
      vibrato: spec.vibrato ?? 28,
      register: spec.register ?? [60, 76],
      octave: spec.octave ?? 0,
      level: spec.level ?? 1,
      lyrics: spec.lyrics ?? [],
    };
    this.art = spec.art ?? "cels";
    this.prop = spec.prop ?? "led";
    this.pad = spec.pad ?? "oo";
    this.seat = spec.seat;
  }

  get id(): string { return this.voice.id; }
  get bodyPreset() { return nearestBody(this.voice.body); }
  get bodySummary(): string { return bodyLabel(this.voice.body); }
  get defaultF0(): number { return defaultF0(this.voice.body); }
  get colors(): VoiceColorPair { return resolveVoiceColorPair(this.voice.id, 0, this.voice.color); }

  createExpression(): Expression {
    return new Expression();
  }

  static from(raw: Moppet): MoppetCharacter {
    if (raw instanceof MoppetCharacter) return raw;
    return new MoppetCharacter({ ...raw.voice, art: raw.art, prop: raw.prop, pad: raw.pad, seat: raw.seat });
  }
}
