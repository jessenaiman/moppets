/**
 * Typed accessors and authored impact parameters for Click's measured clip event table.
 *
 * Measured positions, timings, sockets, and per-clip speed stats come directly from
 * `clickEvents.generated.json` (produced by `tools/measure-cast-events.ts click`).
 * Palette colours, hitstop durations, and impact motion sizing are authored in `IMPACT_KINDS`.
 */
import rawEvents from "./clickEvents.generated.json";

export type ClickEventKind = "tick" | "downbeat" | "clap" | "step" | "stomp" | "land" | "jolt";

export interface ClickMeasuredSocket {
  readonly parentBone: string;
  readonly localOffset: readonly [number, number, number];
  readonly vertexIndices: readonly number[];
  readonly sampleCount: number;
}

export interface ClickMeasuredEvent {
  readonly clip: string;
  readonly t: number;
  readonly kind: ClickEventKind;
  readonly joint: string;
  readonly pos: readonly [number, number, number];
  readonly approachSpeed: number;
  readonly windupStart?: number;
  readonly dir?: readonly [number, number, number];
}

export interface ClickClipStats {
  readonly duration: number;
  readonly samples: number;
  readonly poseReturnDeg: number;
  readonly tipSpeedP50: number;
  readonly tipSpeedP90: number;
  readonly tipSpeedP95: number;
  readonly chestSpeedP90: number;
  readonly meanBodySpeed: number;
  readonly energy: number;
}

export interface ImpactKindSpec {
  readonly hitstop: number;
  readonly label: string;
}

export const HITSTOP_SLOW_FACTOR = 0.08;

/** Authored hitstop seconds per impact kind (0 for light step). */
export const IMPACT_KINDS: Readonly<Record<ClickEventKind, ImpactKindSpec>> = {
  tick: { hitstop: 0.025, label: "Single mallet tick" },
  downbeat: { hitstop: 0.06, label: "Heavy mallet downbeat" },
  clap: { hitstop: 0.04, label: "Mallet-to-mallet clap" },
  step: { hitstop: 0, label: "Light boot step" },
  stomp: { hitstop: 0.03, label: "Single-leg boot stomp" },
  land: { hitstop: 0.07, label: "Two-foot landing" },
  jolt: { hitstop: 0.09, label: "External blow taken at chest" },
};

/** Authored palette pulled from Studio 404 Click colors (`voiceColors.ts` + `manifest.json`). */
export const CLICK_VFX_PALETTE = {
  marigold: 0xfbbf24,
  brass: 0xc8963e,
  copper: 0xb0623a,
  cream: 0xffe6b0,
  dust: 0x8a7a66,
  shadow: 0x925d07,
  /** Contrasting tempo-strip LED accent, reserved strictly for downbeat LED flash & jolt flicker. */
  led: 0xe06a4f,
} as const;

interface RawEventFile {
  readonly castId: string;
  readonly sourceGlbSha256: string;
  readonly H: number;
  readonly keyDt: number;
  readonly sockets: {
    readonly malletTip_L: ClickMeasuredSocket;
    readonly malletTip_R: ClickMeasuredSocket;
    readonly sole_L: ClickMeasuredSocket;
    readonly sole_R: ClickMeasuredSocket;
  };
  readonly locomotionExcluded: { readonly clips: readonly string[]; readonly reason: string };
  readonly reactionClips: { readonly clips: readonly string[]; readonly reason: string };
  readonly clipStats: Readonly<Record<string, ClickClipStats>>;
  readonly events: readonly ClickMeasuredEvent[];
}

const data = rawEvents as unknown as RawEventFile;

export const CLICK_EVENT_SOURCE_SHA256 = data.sourceGlbSha256;
export const CLICK_NATIVE_HEIGHT = data.H;
export const SOCKETS = data.sockets;
export const CLICK_LOCOMOTION_EXCLUDED = data.locomotionExcluded.clips;
export const CLICK_REACTION_CLIPS = data.reactionClips.clips;
export const CLICK_ALL_EVENTS: readonly ClickMeasuredEvent[] = data.events;
export const CLICK_ALL_CLIP_STATS: Readonly<Record<string, ClickClipStats>> = data.clipStats;

const eventsByClipMap = new Map<string, ClickMeasuredEvent[]>();
for (const ev of data.events) {
  let list = eventsByClipMap.get(ev.clip);
  if (!list) {
    list = [];
    eventsByClipMap.set(ev.clip, list);
  }
  list.push(ev);
}

const EMPTY_EVENTS: readonly ClickMeasuredEvent[] = [];

export function eventsForClip(clip: string): readonly ClickMeasuredEvent[] {
  return eventsByClipMap.get(clip) ?? EMPTY_EVENTS;
}

export function clipStats(clip: string): ClickClipStats | undefined {
  return data.clipStats[clip];
}

let maxChestP90 = 0.001;
let maxMeanBodySpeed = 0.001;
for (const st of Object.values(data.clipStats)) {
  if (st.chestSpeedP90 > maxChestP90) maxChestP90 = st.chestSpeedP90;
  if (st.meanBodySpeed > maxMeanBodySpeed) maxMeanBodySpeed = st.meanBodySpeed;
}

export const MAX_CHEST_P90 = maxChestP90;
export const MAX_MEAN_BODY_SPEED = maxMeanBodySpeed;
