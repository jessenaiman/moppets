/**
 * Flow Filmstrip & `rig.json` Modular Paper-Puppet Player (`S-3`).
 *
 * Implements:
 *  - Cached loader for `public/cast/<id>/rig.json` (`studio404.rig` schema).
 *  - Distance-driven gait solver (`phase += moved / stepLength * Math.PI`, never time)
 *    per `papercraft/references/motion.md` Section 8 so planted feet never skate.
 *  - CHIMERA vocal-tract viseme (`closed`, `small_o`, `mid_eh`, `wide_ah`),
 *    LED head-state (`neutral_404`, `play_sing`, `no_net_overdrive`), and
 *    2-jaw copper clamp hand (`open`, `neutral`, `grip`, `pick`) state selectors.
 */
import type { VocalArticSample } from "../../choir/vocalTiming.ts";

export interface RigLayerConstraints {
  readonly rotDeg?: readonly [number, number];
  readonly followThroughLagFrames?: number;
  readonly stringless?: boolean;
  readonly nonContactMic?: boolean;
}

export interface RigLayerSpec {
  readonly src: string;
  readonly parent: string;
  readonly zIndex: number;
  readonly pivot: readonly [number, number];
  readonly constraints?: RigLayerConstraints;
  readonly states?: Readonly<Record<string, string>>;
  readonly visemes?: Readonly<Record<string, string>>;
  readonly replacements?: Readonly<Record<string, string>>;
}

export interface RigPropSpec {
  readonly src: string;
  readonly layer: string;
  readonly parent: string;
  readonly zIndex: number;
  readonly pivot: readonly [number, number];
  readonly constraints?: RigLayerConstraints;
}

export interface RigSocketSpec {
  readonly layer: string;
  readonly maskHex: string;
  readonly states?: readonly string[];
  readonly emissiveHex?: string;
  readonly drive?: string;
}

export interface RigJsonSchema {
  readonly schema: string;
  readonly id: string;
  readonly name: string;
  readonly world: string;
  readonly canonId: string;
  readonly duHeight: number;
  readonly mmHeight: number;
  readonly footOriginY: number;
  readonly armsBaked: boolean;
  readonly tiers?: {
    readonly tier1Cardboard?: {
      readonly status?: string;
      readonly front?: string;
      readonly profile?: string;
      readonly back?: string;
      readonly glow?: string;
      readonly cutEdgeRule?: string;
      readonly tCardCrossed?: boolean;
      readonly gaitDrive?: string;
    };
    readonly tier2HqCutout?: {
      readonly heroFront?: string;
      readonly alpha?: string;
    };
    readonly tier3Model3d?: {
      readonly glb?: string;
    };
  };
  readonly layers: Readonly<Record<string, RigLayerSpec>>;
  readonly props?: Readonly<Record<string, RigPropSpec>>;
  readonly sockets?: Readonly<Record<string, RigSocketSpec>>;
}

export type FuzzVisemeKey = "closed" | "small_o" | "mid_eh" | "wide_ah";
export type SevenVisemeKey = FuzzVisemeKey | "rest" | "oh" | "fv";
export type FuzzHeadStateKey = "neutral_404" | "play_sing" | "no_net_overdrive";
export type FuzzHandPoseKey = "open" | "neutral" | "grip" | "pick";

export interface DistanceGaitPose {
  readonly phase: number;
  readonly gait: number;
  readonly hopY: number;
  readonly rollRad: number;
  readonly yawRad: number;
  readonly legLAngle: number;
  readonly legLLift: number;
  readonly legRAngle: number;
  readonly legRLift: number;
  readonly armLAngle: number;
  readonly armRAngle: number;
  readonly torsoLagRad: number;
  readonly headNodRad: number;
  readonly footfallCrossed: boolean;
}

const rigJsonCache = new Map<string, Promise<RigJsonSchema | null>>();

/** Normalize `public/...` paths from `rig.json` into Vite runtime `/...` URLs. */
export function normalizeRigAssetUrl(src: string): string {
  const trimmed = src.trim();
  if (trimmed.startsWith("public/")) {
    return `/${trimmed.slice("public/".length)}`;
  }
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export function loadCastRigJson(rigUrl: string): Promise<RigJsonSchema | null> {
  const cached = rigJsonCache.get(rigUrl);
  if (cached) return cached;

  if (typeof fetch !== "function") {
    return Promise.resolve(null);
  }

  const pending = fetch(rigUrl)
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as RigJsonSchema;
      if (!data || data.schema !== "studio404.rig" || !data.layers) return null;
      return data;
    })
    .catch(() => null);

  rigJsonCache.set(rigUrl, pending);
  return pending;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function solveSingleLeg(
  ph: number,
  gait: number,
  stepLength: number,
  legLength: number,
  lift: number,
): readonly [number, number] {
  const u = (((ph / Math.PI) % 2) + 2) % 2;
  const amp = (gait * stepLength) / Math.max(0.12, 2 * legLength);
  if (u >= 1) {
    // Stance: linear in distance moved so planted foot never skates.
    return [amp * (3 - 2 * u), 0];
  }
  // Swing: smoothstep back-to-front with lifted foot.
  const e = u * u * (3 - 2 * u);
  return [amp * (2 * e - 1), gait * lift * Math.sin(Math.PI * u)];
}

export class FlowFilmstripPlayer {
  private phase = 0;
  private gait = 0;
  private readonly stepLength: number;
  private readonly legLength: number;
  private readonly lift: number;

  constructor(opts: { stepLength?: number; legLength?: number; lift?: number } = {}) {
    this.stepLength = opts.stepLength ?? 0.58;
    this.legLength = opts.legLength ?? 0.36;
    this.lift = opts.lift ?? 0.055;
  }

  reset(): void {
    this.phase = 0;
    this.gait = 0;
  }

  /**
   * Advance walk stride strictly from planar distance `moved` (`moved / stepLength * Math.PI`).
   * Never uses elapsed time to advance phase, preventing foot skate at any frame rate.
   */
  stepDistanceGait(
    moved: number,
    dt: number,
    planarSpeed: number,
    topSpeed = 1.9,
    carryingInstrument = false,
  ): DistanceGaitPose {
    const safeDt = clamp(dt, 0, 0.05);
    const prevStepIdx = Math.floor(this.phase / Math.PI);
    const hasMoved = moved > 1e-5;

    if (hasMoved) {
      this.phase += (moved / this.stepLength) * Math.PI;
    } else {
      // Ease phase toward nearest k * Math.PI ("feet together under the body") without a footfall.
      const nearestPi = Math.round(this.phase / Math.PI) * Math.PI;
      const blend = 1 - Math.exp(-14 * safeDt);
      this.phase += (nearestPi - this.phase) * blend;
    }

    const nextStepIdx = Math.floor(this.phase / Math.PI);
    const footfallCrossed = hasMoved && nextStepIdx !== prevStepIdx;

    const targetGait = clamp(planarSpeed / (0.55 * topSpeed), 0, 1);
    const gaitBlend = 1 - Math.exp(-16 * safeDt);
    this.gait += (targetGait - this.gait) * gaitBlend;
    if (this.gait < 0.002 && targetGait === 0) this.gait = 0;

    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);

    const [legLAngle, legLLift] = solveSingleLeg(
      this.phase,
      this.gait,
      this.stepLength,
      this.legLength,
      this.lift,
    );
    const [legRAngle, legRLift] = solveSingleLeg(
      this.phase + Math.PI,
      this.gait,
      this.stepLength,
      this.legLength,
      this.lift,
    );

    const armScale = carryingInstrument ? 0.28 : 1.0;
    const armSwing = (22 * Math.PI) / 180;

    return {
      phase: this.phase,
      gait: this.gait,
      hopY: 0.033 * this.gait * Math.abs(s),
      rollRad: ((1.6 * Math.PI) / 180) * this.gait * s,
      yawRad: ((2.2 * Math.PI) / 180) * this.gait * s,
      legLAngle,
      legLLift,
      legRAngle,
      legRLift,
      armLAngle: armSwing * this.gait * c * armScale,
      armRAngle: -armSwing * this.gait * c * armScale,
      torsoLagRad: ((1.8 * Math.PI) / 180) * this.gait * Math.sin(2 * this.phase - 1.2),
      headNodRad: ((1.8 * Math.PI) / 180) * this.gait * Math.sin(2 * this.phase - 1.9),
      footfallCrossed,
    };
  }

  /** Map CHIMERA vocal-tract articulation + level to 7-viseme modular rigs (e.g. Tabby). */
  resolveSevenViseme(
    artic: VocalArticSample | undefined,
    singing: boolean,
    mouthOpen: boolean,
    level: number,
  ): SevenVisemeKey {
    if (!singing && !mouthOpen && (!artic || artic.open < 0.05)) {
      return "closed";
    }
    const open = artic ? artic.open : mouthOpen ? Math.max(0.45, level) : level;
    const round = artic?.round ?? 0;
    const lipWidth = artic?.lipWidth ?? 0;
    if (open < 0.08) return "closed";
    if (open < 0.16) return "rest";
    if (lipWidth >= 0.72 && open < 0.35) return "fv";
    if (round >= 0.58 && open < 0.48) return "small_o";
    if (round >= 0.42 && open >= 0.48) return "oh";
    if (open >= 0.58 && lipWidth < 0.55) return "wide_ah";
    return "mid_eh";
  }

  /** Map CHIMERA vocal-tract articulation + level to Fuzz's 4 speaker-cone viseme sprites. */
  resolveViseme(
    artic: VocalArticSample | undefined,
    singing: boolean,
    mouthOpen: boolean,
    level: number,
  ): FuzzVisemeKey {
    if (!singing && !mouthOpen && (!artic || artic.open < 0.08)) {
      return "closed";
    }
    const open = artic ? artic.open : mouthOpen ? Math.max(0.45, level) : level;
    const round = artic?.round ?? 0;
    const lipWidth = artic?.lipWidth ?? 0;
    if (open < 0.14) return "closed";
    if (round >= 0.42 && open < 0.65) return "small_o";
    if (open >= 0.58 && lipWidth < 0.55) return "wide_ah";
    return "mid_eh";
  }

  /** Map performance/gag/overdrive state to Fuzz's 3 LED readout head states. */
  resolveHeadState(
    singing: boolean,
    gagActive: boolean,
    level: number,
    actionClip: string | null,
  ): FuzzHeadStateKey {
    const clip = (actionClip ?? "").toLowerCase();
    if (gagActive || clip.includes("nonet") || clip.includes("overdrive") || level > 0.88) {
      return "no_net_overdrive";
    }
    if (singing || clip.includes("play") || clip.includes("shred") || clip.includes("sing")) {
      return "play_sing";
    }
    return "neutral_404";
  }

  /** Select weathered copper 2-jaw clamp hand sprites (`open` / `neutral` / `grip` / `pick`). */
  resolveHandPoses(
    performing: boolean,
    singing: boolean,
    hasGuitar: boolean,
    actionClip: string | null,
  ): { readonly left: FuzzHandPoseKey; readonly right: FuzzHandPoseKey } {
    const clip = (actionClip ?? "").toLowerCase();
    if (clip.includes("bow") || clip.includes("wave")) {
      return { left: "open", right: "open" };
    }
    if (hasGuitar && (performing || singing || clip.includes("shred") || clip.includes("play"))) {
      return { left: "grip", right: "pick" };
    }
    if (hasGuitar) {
      return { left: "grip", right: "neutral" };
    }
    return { left: "neutral", right: "neutral" };
  }
}
