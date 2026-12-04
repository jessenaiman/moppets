/**
 * Pure TypeScript + Canvas2D Line-Art Gait, IK & Performer Rig (`lineArtRig.ts`).
 *
 * Adapts `JDhruv14/line-art-animation` (`ink.ts`, `gait.ts`, `motion.ts`) for Studio 404's
 * 2D Canvas comic-lineart pop-up performers with zero DOM globals at import time:
 *  - Deterministic math & frame-rate-safe substepped `spring` / `pendulum` second-order dynamics,
 *  - Analytic two-bone inverse kinematics (`solveTwoBoneIk`),
 *  - Foot-planted geometric gait solver (`createLineArtGait`) in figure space (`hipX = 40`, `ground = 120`)
 *    with toe-pivoted heel peel, minimum-jerk swing trajectories, and leg-reach hip height (no sine moonwalking),
 *  - Open double-stroke sepia-ink Canvas2D limb renderer (`drawOpenDoubleStrokeLimb`) + Studio 404 canon
 *    lower-limb overlays (`drawInkBoot`, `drawCasterWheelLeg`, `drawTurnedWoodLeg`, `drawTentacleWave`).
 */

export type Vec = readonly [number, number];

export const INK_SEPIA = "#221712";
export const PAPER_CREAM_RIM = "#FFF5E4";
export const FIGURE_HIP_X = 40;
export const FIGURE_GROUND_Y = 120;
export const FIGURE_PEN_WIDTH = 1.35;

const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEP_DT = 1 / 120;

// ---------------------------------------------------------------------------
// 1. Math & Physics Primitives (adapted from `motion.ts` & `ink.ts`)
// ---------------------------------------------------------------------------

export function clamp(x: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, x));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec(a: Vec, b: Vec, t: number): Vec {
  const u = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Hermite smoothstep on `[e0, e1]`. */
export function smooth(e0: number, e1: number, x: number): number {
  if (e1 === e0) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Unit smoothstep `[0, 1]`. */
export function ease(t: number): number {
  return smooth(0, 1, t);
}

/** Minimum-jerk trajectory (`10s^3 - 15s^4 + 6s^5`) clamped safely on `[0, 1]`. */
export function minJerk(s: number): number {
  const u = clamp(s, 0, 1);
  return u * u * u * (10 - 15 * u + 6 * u * u);
}

/** Deterministic Park-Miller Lehmer PRNG for repeatable line-art textures and props. */
export function seeded(seed = 11): (a?: number, b?: number) => number {
  let s = Math.floor(Math.abs(seed)) % 2147483647;
  if (s <= 0) s = 11;
  return (a = 0, b = 1) => {
    s = (s * 16807) % 2147483647;
    return a + ((s - 1) / 2147483646) * (b - a);
  };
}

/** Layered incommensurate sines for non-looping organic idle drift. */
export function wobble(t: number, k = 1): number {
  return (
    Math.sin(t * 1.3 * k) * 0.6 +
    Math.sin(t * 2.7 * k + 1.7) * 0.3 +
    Math.sin(t * 5.1 * k + 4.1) * 0.1
  );
}

/** Point `len` units from `from` at `deg` degrees forward (`+x`) from straight down (`+y`). */
export function hang(from: Vec, len: number, deg: number): Vec {
  const r = (deg * Math.PI) / 180;
  return [from[0] + len * Math.sin(r), from[1] + len * Math.cos(r)];
}

/** Map a figure-space coordinate (`hipX = 40`, `ground = 120`) onto target Canvas2D coordinates. */
export function figureToCanvas(
  pt: Vec,
  anchorX: number,
  groundY: number,
  scale = 1,
  dir: 1 | -1 = 1,
): Vec {
  return [anchorX + dir * scale * (pt[0] - FIGURE_HIP_X), groundY + scale * (pt[1] - FIGURE_GROUND_Y)];
}

export interface SpringState {
  x: number;
  v: number;
  step(target: number, dt: number): number;
  kick(impulse: number): void;
  reset(x0?: number): void;
}

/**
 * Damped second-order spring toward a moving target (`sleeves`, `arms`, `cables`, `ears`).
 * Uses clamped frame delta (`dt <= 0.1`) + semi-implicit Euler substepping (`h <= 1/120`)
 * so large frame hitches never explode.
 */
export function spring(stiffness = 40, damping = 6, x0 = 0): SpringState {
  return {
    x: x0,
    v: 0,
    step(target: number, dt: number): number {
      if (!Number.isFinite(dt) || dt <= 0) return this.x;
      const safeDt = Math.min(MAX_FRAME_DT, dt);
      const substeps = Math.max(1, Math.ceil(safeDt / MAX_SUBSTEP_DT));
      const h = safeDt / substeps;
      for (let i = 0; i < substeps; i++) {
        this.v += (stiffness * (target - this.x) - damping * this.v) * h;
        this.x += this.v * h;
      }
      return this.x;
    },
    kick(impulse: number): void {
      if (Number.isFinite(impulse)) this.v += impulse;
    },
    reset(nextX = x0): void {
      this.x = nextX;
      this.v = 0;
    },
  };
}

export interface PendulumState {
  a: number;
  v: number;
  step(force: number, dt: number): number;
  kick(impulse: number): void;
  reset(a0?: number): void;
}

/**
 * Damped angular pendulum (radians) for hanging props (`cords`, `lanterns`, `tags`, `mallets`).
 * Uses clamped frame delta (`dt <= 0.1`) + semi-implicit Euler substepping (`h <= 1/120`).
 */
export function pendulum(stiffness = 10, damping = 1.1, a0 = 0): PendulumState {
  return {
    a: a0,
    v: 0,
    step(force: number, dt: number): number {
      if (!Number.isFinite(dt) || dt <= 0) return this.a;
      const safeDt = Math.min(MAX_FRAME_DT, dt);
      const substeps = Math.max(1, Math.ceil(safeDt / MAX_SUBSTEP_DT));
      const h = safeDt / substeps;
      for (let i = 0; i < substeps; i++) {
        this.v += (-this.a * stiffness + force - this.v * damping) * h;
        this.a += this.v * h;
      }
      return this.a;
    },
    kick(impulse: number): void {
      if (Number.isFinite(impulse)) this.v += impulse;
    },
    reset(nextA = a0): void {
      this.a = nextA;
      this.v = 0;
    },
  };
}

/**
 * Analytic two-bone inverse kinematics (`joint()` from `ink.ts`).
 * Returns the middle joint (`knee` or `elbow`) at distance `l1` from `a`.
 * `bend = +1` biases the joint toward `+x` (forward knee); `bend = -1` toward `-x` (backward elbow).
 */
export function solveTwoBoneIk(
  a: Vec,
  b: Vec,
  l1: number,
  l2: number,
  bend: 1 | -1 = 1,
): Vec {
  const safeL1 = Math.max(1e-4, l1);
  const safeL2 = Math.max(1e-4, l2);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const rawD = Math.hypot(dx, dy);
  const minD = Math.max(1e-4, Math.abs(safeL1 - safeL2) + 1e-4);
  const maxD = Math.max(minD, safeL1 + safeL2 - 0.01);
  const d = clamp(rawD, minD, maxD);
  const th = rawD > 1e-8 ? Math.atan2(dy, dx) : Math.PI * 0.5;
  const cosAl = clamp((safeL1 * safeL1 + d * d - safeL2 * safeL2) / (2 * safeL1 * d), -1, 1);
  const al = Math.acos(cosAl);
  const c1: Vec = [a[0] + safeL1 * Math.cos(th - al), a[1] + safeL1 * Math.sin(th - al)];
  const c2: Vec = [a[0] + safeL1 * Math.cos(th + al), a[1] + safeL1 * Math.sin(th + al)];
  if (Math.abs(c1[0] - c2[0]) > 1e-6) {
    return (c1[0] - c2[0]) * bend > 0 ? c1 : c2;
  }
  return (c1[1] - c2[1]) * bend >= 0 ? c1 : c2;
}

// ---------------------------------------------------------------------------
// 2. Foot-Planted Gait Solver (`createLineArtGait`, adapted from `gait.ts`)
// ---------------------------------------------------------------------------

export type LineArtGaitKind = "walk" | "shuffle" | "run" | "bounce";

export interface LineArtGaitOptions {
  readonly kind?: LineArtGaitKind;
  /** Seconds for one full left + right stride cycle. */
  readonly period?: number;
  /** Fraction of the cycle each foot stays planted on the ground. */
  readonly duty?: number;
  /** Distance a planted foot travels backward in figure units. */
  readonly stride?: number;
  /** Peak vertical foot lift during swing, in figure units. */
  readonly lift?: number;
  /** Toe-down pitch in degrees as the heel peels off before swing. */
  readonly heelOff?: number;
  /** Extra backward heel kick during swing (`> 0` for running gaits). */
  readonly heelKick?: number;
  readonly thigh?: number;
  readonly shin?: number;
  /** Ankle y when the foot rests flat (`ground - 1.6` for standard boots). */
  readonly ankleY?: number;
  readonly ground?: number;
  readonly hipX?: number;
  /** Horizontal distance from ankle to toe pivot point. */
  readonly toe?: number;
  readonly kneeBend?: 1 | -1;
}

export interface FootPose {
  readonly ankle: Vec;
  readonly knee: Vec;
  readonly pitch: number;
  readonly stance: boolean;
}

export interface LineArtGaitPose {
  readonly hip: Vec;
  readonly feet: [FootPose, FootPose];
  readonly front: 0 | 1;
  readonly bob: number;
  readonly legSwingNorm: number;
}

export interface LineArtGait extends Required<LineArtGaitOptions> {
  /** Travel speed in figure units per second (`stride / (duty * period)`). */
  readonly speed: number;
  /** Upright mid-stance hip Y in figure coordinates. */
  readonly restHipY: number;
  /** Evaluate full hip, knee, and ankle pose at `phaseCycles`; `go in [0,1]` blends to standstill. */
  pose(phaseCycles: number, go?: number): LineArtGaitPose;
}

export const LINE_ART_GAIT_PRESETS: Record<
  LineArtGaitKind,
  Required<Omit<LineArtGaitOptions, "kind">>
> = {
  walk: {
    period: 1.0,
    duty: 0.62,
    stride: 24,
    lift: 3.4,
    heelOff: 15,
    heelKick: 0,
    thigh: 23,
    shin: 23,
    ankleY: 118.4,
    ground: 120,
    hipX: 40,
    toe: 4.2,
    kneeBend: 1,
  },
  shuffle: {
    period: 0.9,
    duty: 0.64,
    stride: 18,
    lift: 2.4,
    heelOff: 12,
    heelKick: 0,
    thigh: 23,
    shin: 23,
    ankleY: 116,
    ground: 120,
    hipX: 40,
    toe: 4.2,
    kneeBend: 1,
  },
  run: {
    period: 0.52,
    duty: 0.36,
    stride: 28,
    lift: 10.5,
    heelOff: 12,
    heelKick: 3.5,
    thigh: 23,
    shin: 23,
    ankleY: 118.4,
    ground: 120,
    hipX: 40,
    toe: 3.8,
    kneeBend: 1,
  },
  bounce: {
    period: 0.76,
    duty: 0.56,
    stride: 26,
    lift: 6.8,
    heelOff: 18,
    heelKick: 0,
    thigh: 23,
    shin: 23,
    ankleY: 118.4,
    ground: 120,
    hipX: 40,
    toe: 4.2,
    kneeBend: 1,
  },
};

export function createLineArtGait(options: LineArtGaitOptions = {}): LineArtGait {
  const kind = options.kind ?? "walk";
  const cfg: Required<LineArtGaitOptions> = {
    ...LINE_ART_GAIT_PRESETS[kind],
    ...options,
    kind,
  };
  const {
    period,
    duty,
    stride: S,
    lift,
    heelOff,
    heelKick,
    thigh,
    shin,
    ankleY,
    ground,
    hipX,
    toe,
    kneeBend,
  } = cfg;

  const reach = (thigh + shin) * 0.983;
  const restHip = ankleY - reach;
  const speed = S / Math.max(1e-4, duty * period);

  interface RawFoot {
    ankle: Vec;
    pitch: number;
    stance: boolean;
  }

  const sampleFoot = (cycleU: number): RawFoot => {
    const u = ((cycleU % 1) + 1) % 1;
    if (u < duty) {
      // Planted foot slides back linearly at travel speed; heel peels off on toe near end of stance.
      const x = hipX + S * 0.5 - (S * u) / duty;
      const peelStart = Math.max(0, duty - 0.14);
      const peel = smooth(peelStart, duty, u);
      const th = (heelOff * peel * Math.PI) / 180;
      const px = x + toe;
      const py = ground;
      const ox = -toe;
      const oy = ankleY - ground;
      return {
        ankle: [
          px + ox * Math.cos(th) - oy * Math.sin(th),
          py + ox * Math.sin(th) + oy * Math.cos(th),
        ],
        pitch: heelOff * peel,
        stance: true,
      };
    }

    // Swinging foot follows a minimum-jerk forward trajectory with clean arc lift.
    const s = (u - duty) / Math.max(1e-4, 1 - duty);
    const kickOffset = heelKick > 0 ? heelKick * Math.sin(Math.PI * Math.min(1, s * 1.6)) : 0;
    const x = hipX - S * 0.5 + S * minJerk(s) - kickOffset;
    const arcPhase = Math.pow(s, heelKick > 0 ? 0.7 : 1);
    const y = ankleY - lift * Math.pow(Math.max(0, Math.sin(Math.PI * arcPhase)), 1.2);
    const pitch = heelOff * Math.pow(1 - smooth(0, 0.55, s), 1.4);
    return { ankle: [x, y], pitch, stance: false };
  };

  return {
    ...cfg,
    speed,
    restHipY: restHip,
    pose(phaseCycles: number, go = 1): LineArtGaitPose {
      const g = clamp(Number.isFinite(go) ? go : 1, 0, 1);
      const raw: [RawFoot, RawFoot] = [sampleFoot(phaseCycles), sampleFoot(phaseCycles + 0.5)];

      if (g < 1) {
        for (let i = 0; i < 2; i++) {
          const fo = raw[i]!;
          const restX = hipX + (i === 0 ? 2 : -2);
          fo.ankle = [
            restX + (fo.ankle[0] - restX) * g,
            ankleY + (fo.ankle[1] - ankleY) * g,
          ];
          fo.pitch = g === 0 ? 0 : fo.pitch * g;
          fo.stance = true;
        }
      }

      // Geometric hip height from leg reach: lowest at double support, highest over passing leg.
      let solvedHipY = restHip;
      const anyStance = raw[0].stance || raw[1].stance;
      if (anyStance) {
        for (const fo of raw) {
          if (fo.stance) {
            const dx = fo.ankle[0] - hipX;
            const verticalReach = Math.sqrt(Math.max(1, reach * reach - dx * dx));
            solvedHipY = Math.max(solvedHipY, fo.ankle[1] - verticalReach);
          }
        }
        // Extra cushioned knee-flex dip at double-support contact for upbeat `'bounce'` preset.
        if (kind === "bounce" && raw[0].stance && raw[1].stance && g > 0) {
          const spread = Math.abs(raw[0].ankle[0] - raw[1].ankle[0]) / Math.max(1, S);
          solvedHipY += 1.35 * clamp(spread, 0, 1);
        }
        // Impact absorption over single-leg stance during `'run'`.
        if (kind === "run" && duty < 0.5 && g > 0) {
          const half = ((phaseCycles % 0.5) + 0.5) % 0.5;
          if (half < duty) {
            const uStance = half / Math.max(1e-4, duty);
            solvedHipY += 1.4 * 4 * uStance * (1 - uStance);
          }
        }
      } else if (duty < 0.5) {
        // Ballistic parabolic flight arc when neither foot is on the ground (`duty < 0.5`).
        const half = ((phaseCycles % 0.5) + 0.5) % 0.5;
        const uFlight = clamp((half - duty) / Math.max(1e-4, 0.5 - duty), 0, 1);
        solvedHipY = restHip - 2.6 * 4 * uFlight * (1 - uFlight);
      }

      const bob = g === 0 ? 0 : (solvedHipY - restHip) * g;
      const hip: Vec = [hipX, restHip + bob];

      const feet: [FootPose, FootPose] = [
        {
          ankle: raw[0].ankle,
          knee: solveTwoBoneIk(hip, raw[0].ankle, thigh, shin, kneeBend),
          pitch: raw[0].pitch,
          stance: raw[0].stance,
        },
        {
          ankle: raw[1].ankle,
          knee: solveTwoBoneIk(hip, raw[1].ankle, thigh, shin, kneeBend),
          pitch: raw[1].pitch,
          stance: raw[1].stance,
        },
      ];

      const front: 0 | 1 = feet[0].ankle[0] >= feet[1].ankle[0] ? 0 : 1;
      const rawSwing = S > 0 ? (feet[0].ankle[0] - hipX) / (S * 0.5) : 0;
      const legSwingNorm = g === 0 ? 0 : clamp(rawSwing * g, -1, 1);

      return { hip, feet, front, bob, legSwingNorm };
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Canvas2D Line-Art Drawing Helpers
// ---------------------------------------------------------------------------

/**
 * Structural subset of `CanvasRenderingContext2D` so both real HTML5 2D contexts
 * and lightweight unit-test mocks execute without DOM globals.
 */
export interface LineArtCanvas2D {
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  fill(): void;
  stroke(): void;
  closePath?(): void;
  save?(): void;
  restore?(): void;
  arc?(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  quadraticCurveTo?(cpx: number, cpy: number, x: number, y: number): void;
  fillStyle?: string | CanvasGradient | CanvasPattern;
  strokeStyle?: string | CanvasGradient | CanvasPattern;
  lineWidth?: number;
  lineCap?: CanvasLineCap;
  lineJoin?: CanvasLineJoin;
}

export interface OpenDoubleStrokeLimbOptions {
  /** Total outer width of the limb band (default `4.2` in figure units). */
  readonly width?: number;
  /** Ink pen stroke thickness (default `1.35` in figure units). */
  readonly penWidth?: number;
  /** Interior fill color between the two ink strokes (default `PAPER_CREAM_RIM`). */
  readonly fillColor?: string;
  /** Ink stroke color (default `#221712` Studio 404 sepia ink). */
  readonly inkColor?: string;
  /** How far each open pen stroke stops short of the far end (default `[0.4, 0.9]`). */
  readonly endGap?: readonly [number, number];
  /** Draw a cream `#FFF5E4` scissor-cut paper rim pass behind the limb. */
  readonly paperRim?: boolean;
  /** Explicit extra scissor-cut rim padding per side when `paperRim` is enabled. */
  readonly paperRimWidth?: number;
  /** Paper rim color (default `#FFF5E4`). */
  readonly paperRimColor?: string;
}

export interface OpenDoubleStrokeLimbGeometry {
  readonly centerline: readonly Vec[];
  readonly left: readonly Vec[];
  readonly right: readonly Vec[];
}

function traceOpenPolyline(ctx: LineArtCanvas2D, pts: readonly Vec[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i]![0], pts[i]![1]);
  }
}

function traceClosedPolygon(ctx: LineArtCanvas2D, pts: readonly Vec[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i]![0], pts[i]![1]);
  }
  ctx.lineTo(pts[0]![0], pts[0]![1]);
  ctx.closePath?.();
}

function traceCirclePath(ctx: LineArtCanvas2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  if (typeof ctx.arc === "function") {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath?.();
    return;
  }
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath?.();
}

/**
 * Draws `ink.ts`'s signature **open double-stroke limb** on a 2D canvas context:
 *  - 17-point quadratic curve through 2 or 3 joints (`[start, end]` or `[start, bend, end]`),
 *  - Left `L` and right `R` normal rails offset by `(width - penWidth) / 2`,
 *  - Optional `#FFF5E4` cream paper scissor-rim pass behind the limb,
 *  - Interior polygon fill (`fillColor`),
 *  - Two separate open pen strokes shortened by `endGap = [0.4, 0.9]` in `#221712` sepia ink —
 *    never a closed rectangular tube!
 */
export function drawOpenDoubleStrokeLimb(
  ctx: LineArtCanvas2D,
  joints: readonly Vec[],
  options: OpenDoubleStrokeLimbOptions = {},
): OpenDoubleStrokeLimbGeometry {
  if (joints.length < 2) {
    return { centerline: [], left: [], right: [] };
  }

  const width = options.width ?? 4.2;
  const penWidth = options.penWidth ?? FIGURE_PEN_WIDTH;
  const fillColor = options.fillColor ?? PAPER_CREAM_RIM;
  const inkColor = options.inkColor ?? INK_SEPIA;
  const endGap = options.endGap ?? [0.4, 0.9];
  const hasRim = Boolean(options.paperRim) || (options.paperRimWidth ?? 0) > 0;
  const rimPad = options.paperRimWidth ?? (options.paperRim ? Math.max(1.8, penWidth * 1.5) : 0);
  const rimColor = options.paperRimColor ?? PAPER_CREAM_RIM;

  const half = Math.max(0.15, (width - penWidth) * 0.5);
  const s = joints[0]!;
  const e = joints[joints.length - 1]!;
  let c: Vec = [(s[0] + e[0]) * 0.5, (s[1] + e[1]) * 0.5];
  if (joints.length >= 3) {
    const m = joints[1]!;
    c = [m[0] + 0.55 * (m[0] - c[0]), m[1] + 0.55 * (m[1] - c[1])];
  }

  const P: Vec[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const u = 1 - t;
    P.push([
      u * u * s[0] + 2 * u * t * c[0] + t * t * e[0],
      u * u * s[1] + 2 * u * t * c[1] + t * t * e[1],
    ]);
  }

  const buildSide = (sgn: 1 | -1): Vec[] =>
    P.map((p, i) => {
      const q = P[Math.min(P.length - 1, i + 1)]!;
      const o = P[Math.max(0, i - 1)]!;
      const dx = q[0] - o[0];
      const dy = q[1] - o[1];
      const l = Math.hypot(dx, dy) || 1;
      return [p[0] - (dy / l) * half * sgn, p[1] + (dx / l) * half * sgn];
    });

  const L = buildSide(1);
  const R = buildSide(-1);

  ctx.save?.();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Optional scissor-cut cream paper rim behind the limb
  if (hasRim && rimPad > 0) {
    traceOpenPolyline(ctx, P);
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = width + rimPad * 2;
    ctx.stroke();
  }

  // 1) Fill interior band polygon (`L` forward + `R` reversed)
  const poly: Vec[] = [...L];
  for (let i = R.length - 1; i >= 0; i--) {
    poly.push(R[i]!);
  }
  traceClosedPolygon(ctx, poly);
  ctx.fillStyle = fillColor;
  ctx.fill();

  // 2) Stroke `L` and `R` as two separate OPEN sepia-ink pen lines shortened at the far end
  const cutStroke = (arr: readonly Vec[], gap: number): readonly Vec[] => {
    const drop = Math.max(0, Math.round(gap * 2));
    const keep = clamp(arr.length - drop, 2, arr.length);
    return arr.slice(0, keep);
  };

  ctx.strokeStyle = inkColor;
  ctx.lineWidth = penWidth;

  traceOpenPolyline(ctx, cutStroke(L, endGap[0]));
  ctx.stroke();

  traceOpenPolyline(ctx, cutStroke(R, endGap[1]));
  ctx.stroke();

  ctx.restore?.();

  return { centerline: P, left: L, right: R };
}

export interface InkBootOptions {
  readonly scale?: number;
  readonly dir?: 1 | -1;
  readonly penWidth?: number;
  readonly inkColor?: string;
  readonly paperRim?: boolean;
  readonly paperRimWidth?: number;
  readonly toeCap?: boolean;
}

/**
 * Draws a pitched Studio 404 work boot / Chuck Taylor sneaker anchored at `ankle`
 * and rotated by `pitchDeg` (toe-down positive, matching `createLineArtGait` heel peel).
 */
export function drawInkBoot(
  ctx: LineArtCanvas2D,
  ankle: Vec,
  pitchDeg = 0,
  bootColor = "#3A281E",
  soleColor = "#EFE2C8",
  options: InkBootOptions = {},
): void {
  const s = options.scale ?? 1;
  const dir = options.dir ?? 1;
  const pen = options.penWidth ?? FIGURE_PEN_WIDTH * s;
  const inkColor = options.inkColor ?? INK_SEPIA;
  const rad = (pitchDeg * dir * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const xf = (lx: number, ly: number): Vec => {
    const sx = lx * s * dir;
    const sy = ly * s;
    return [ankle[0] + sx * cos - sy * sin, ankle[1] + sx * sin + sy * cos];
  };

  const upperPts: Vec[] = [
    xf(-1.8, -1.6),
    xf(1.5, -1.5),
    xf(2.6, -0.4),
    xf(5.3, 0.1),
    xf(6.1, 0.7),
    xf(5.9, 1.15),
    xf(-2.0, 1.15),
    xf(-2.1, -0.3),
  ];

  const solePts: Vec[] = [
    xf(-2.05, 1.05),
    xf(6.0, 1.05),
    xf(5.85, 1.65),
    xf(-1.95, 1.65),
  ];

  ctx.save?.();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (options.paperRim) {
    const rimW = options.paperRimWidth ?? Math.max(2 * s, pen * 1.6);
    const fullOutline: Vec[] = [
      xf(-1.8, -1.6),
      xf(1.5, -1.5),
      xf(2.6, -0.4),
      xf(5.3, 0.1),
      xf(6.1, 0.8),
      xf(5.85, 1.65),
      xf(-1.95, 1.65),
      xf(-2.1, -0.3),
    ];
    traceClosedPolygon(ctx, fullOutline);
    ctx.strokeStyle = PAPER_CREAM_RIM;
    ctx.lineWidth = pen + rimW * 2;
    ctx.stroke();
  }

  // Boot upper body
  traceClosedPolygon(ctx, upperPts);
  ctx.fillStyle = bootColor;
  ctx.fill();
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = pen;
  ctx.stroke();

  // Optional canvas sneaker cream toe-cap wedge
  if (options.toeCap !== false) {
    const capPts: Vec[] = [xf(4.1, -0.1), xf(5.3, 0.1), xf(6.1, 0.7), xf(5.9, 1.1), xf(3.9, 1.1)];
    traceClosedPolygon(ctx, capPts);
    ctx.fillStyle = soleColor;
    ctx.fill();
    ctx.lineWidth = pen * 0.8;
    ctx.stroke();
  }

  // Cream rubber sole band
  traceClosedPolygon(ctx, solePts);
  ctx.fillStyle = soleColor;
  ctx.fill();
  ctx.lineWidth = pen * 0.9;
  ctx.stroke();

  // Two crisp comic lace ticks across the instep
  ctx.lineWidth = pen * 0.65;
  traceOpenPolyline(ctx, [xf(1.6, -0.8), xf(2.6, -0.15)]);
  ctx.stroke();
  traceOpenPolyline(ctx, [xf(2.5, -0.45), xf(3.4, 0.1)]);
  ctx.stroke();

  ctx.restore?.();
}

export interface CasterWheelLegOptions {
  readonly scale?: number;
  readonly penWidth?: number;
  readonly outerTubeColor?: string;
  readonly brassColor?: string;
  readonly wheelColor?: string;
  readonly inkColor?: string;
  readonly paperRim?: boolean;
}

/**
 * Draws **Neon**'s canon left backstage light-stand rolling caster leg:
 * telescoping gunmetal/brass stand tube with knurled locking collar, stamped swivel fork,
 * and dark rubber caster wheel whose spokes rotate by `wheelSpinRad`.
 */
export function drawCasterWheelLeg(
  ctx: LineArtCanvas2D,
  hip: Vec,
  ankle: Vec,
  wheelSpinRad: number,
  options: CasterWheelLegOptions = {},
): void {
  const s = options.scale ?? 1;
  const pen = options.penWidth ?? FIGURE_PEN_WIDTH * s;
  const outerTubeColor = options.outerTubeColor ?? "#4A4E58";
  const brassColor = options.brassColor ?? "#D4A857";
  const wheelColor = options.wheelColor ?? "#2A2624";
  const inkColor = options.inkColor ?? INK_SEPIA;

  const collarPt = lerpVec(hip, ankle, 0.52);
  const yokeTop = lerpVec(hip, ankle, 0.88);
  const wheelRadius = 1.85 * s;
  const wheelCenter: Vec = [ankle[0] - 0.45 * s, ankle[1] + 1.6 * s - wheelRadius];

  // Upper outer telescoping stand tube (open double stroke)
  drawOpenDoubleStrokeLimb(ctx, [hip, collarPt], {
    width: 3.4 * s,
    penWidth: pen,
    fillColor: outerTubeColor,
    inkColor,
    endGap: [0.2, 0.5],
    paperRim: options.paperRim,
  });

  // Lower inner brass telescoping shaft (open double stroke)
  drawOpenDoubleStrokeLimb(ctx, [collarPt, yokeTop], {
    width: 2.3 * s,
    penWidth: pen * 0.92,
    fillColor: brassColor,
    inkColor,
    endGap: [0.2, 0.5],
    paperRim: options.paperRim,
  });

  ctx.save?.();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = inkColor;

  // Knurled brass locking collar clamp at midpoint
  const dx = ankle[0] - hip[0];
  const dy = ankle[1] - hip[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const ux = dx / len;
  const uy = dy / len;
  const cw = 2.2 * s;
  const ch = 1.1 * s;
  const collarPoly: Vec[] = [
    [collarPt[0] - nx * cw - ux * ch, collarPt[1] - ny * cw - uy * ch],
    [collarPt[0] + nx * cw - ux * ch, collarPt[1] + ny * cw - uy * ch],
    [collarPt[0] + nx * cw + ux * ch, collarPt[1] + ny * cw + uy * ch],
    [collarPt[0] - nx * cw + ux * ch, collarPt[1] - ny * cw + uy * ch],
  ];
  traceClosedPolygon(ctx, collarPoly);
  ctx.fillStyle = brassColor;
  ctx.fill();
  ctx.lineWidth = pen * 0.85;
  ctx.stroke();

  // Rolling rubber caster wheel + rotating spokes
  traceCirclePath(ctx, wheelCenter[0], wheelCenter[1], wheelRadius);
  ctx.fillStyle = wheelColor;
  ctx.fill();
  ctx.lineWidth = pen;
  ctx.stroke();

  ctx.strokeStyle = brassColor;
  ctx.lineWidth = pen * 0.65;
  for (let k = 0; k < 2; k++) {
    const a = wheelSpinRad + k * Math.PI * 0.5;
    const rIn = wheelRadius * 0.72;
    traceOpenPolyline(ctx, [
      [wheelCenter[0] - Math.cos(a) * rIn, wheelCenter[1] - Math.sin(a) * rIn],
      [wheelCenter[0] + Math.cos(a) * rIn, wheelCenter[1] + Math.sin(a) * rIn],
    ]);
    ctx.stroke();
  }

  // Stamped brass swivel fork/yoke connecting shaft to wheel axle
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = pen * 0.95;
  traceOpenPolyline(ctx, [
    [yokeTop[0] - 1.1 * s, yokeTop[1]],
    [yokeTop[0] + 1.1 * s, yokeTop[1]],
    wheelCenter,
  ]);
  ctx.stroke();

  // Brass axle hub dot
  traceCirclePath(ctx, wheelCenter[0], wheelCenter[1], wheelRadius * 0.3);
  ctx.fillStyle = brassColor;
  ctx.fill();
  ctx.lineWidth = pen * 0.6;
  ctx.stroke();

  ctx.restore?.();
}

export interface TurnedWoodLegOptions {
  readonly scale?: number;
  readonly penWidth?: number;
  readonly woodColor?: string;
  readonly ferruleColor?: string;
  readonly inkColor?: string;
  readonly paperRim?: boolean;
}

/**
 * Draws **Cue** and **Folio**'s canon lathe-turned wooden chair/lectern leg:
 * warm walnut/oak spindle segments (`hip -> knee -> ankle`), lathe-turned baluster bead rings,
 * pinned knee dowel joint, and a brass floor ferrule tip.
 */
export function drawTurnedWoodLeg(
  ctx: LineArtCanvas2D,
  hip: Vec,
  knee: Vec,
  ankle: Vec,
  options: TurnedWoodLegOptions = {},
): void {
  const s = options.scale ?? 1;
  const pen = options.penWidth ?? FIGURE_PEN_WIDTH * s;
  const woodColor = options.woodColor ?? "#C88A36";
  const ferruleColor = options.ferruleColor ?? "#E0B45C";
  const inkColor = options.inkColor ?? INK_SEPIA;

  const ferruleTop = lerpVec(knee, ankle, 0.84);

  // Upper turned wooden thigh spindle
  drawOpenDoubleStrokeLimb(ctx, [hip, knee], {
    width: 3.9 * s,
    penWidth: pen,
    fillColor: woodColor,
    inkColor,
    endGap: [0.3, 0.6],
    paperRim: options.paperRim,
  });

  // Lower tapered wooden chair-leg spindle
  drawOpenDoubleStrokeLimb(ctx, [knee, ferruleTop], {
    width: 3.2 * s,
    penWidth: pen,
    fillColor: woodColor,
    inkColor,
    endGap: [0.2, 0.5],
    paperRim: options.paperRim,
  });

  // Brass floor ferrule tip at the bottom of the chair leg
  drawOpenDoubleStrokeLimb(ctx, [ferruleTop, [ankle[0], ankle[1] + 1.3 * s]], {
    width: 2.3 * s,
    penWidth: pen * 0.9,
    fillColor: ferruleColor,
    inkColor,
    endGap: [0.1, 0.3],
    paperRim: options.paperRim,
  });

  ctx.save?.();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = inkColor;

  // Decorative lathe-turned baluster bead rings along thigh & shin
  const drawBeadRing = (a: Vec, b: Vec, t: number, halfW: number) => {
    const p = lerpVec(a, b, t);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * halfW;
    const ny = (dx / l) * halfW;
    traceOpenPolyline(ctx, [
      [p[0] - nx, p[1] - ny],
      [p[0] + nx, p[1] + ny],
    ]);
    ctx.lineWidth = pen * 0.85;
    ctx.stroke();
  };

  drawBeadRing(hip, knee, 0.36, 2.1 * s);
  drawBeadRing(hip, knee, 0.48, 1.95 * s);
  drawBeadRing(knee, ankle, 0.28, 1.85 * s);
  drawBeadRing(knee, ankle, 0.4, 1.7 * s);

  // Brass-pinned wooden knee dowel cap
  traceCirclePath(ctx, knee[0], knee[1], 1.75 * s);
  ctx.fillStyle = ferruleColor;
  ctx.fill();
  ctx.lineWidth = pen * 0.85;
  ctx.stroke();

  ctx.restore?.();
}

export interface TentacleWaveOptions {
  readonly rootWidth?: number;
  readonly tipWidth?: number;
  readonly amplitude?: number;
  readonly frequency?: number;
  readonly penWidth?: number;
  readonly inkColor?: string;
  readonly paperRim?: boolean;
  readonly paperRimWidth?: number;
}

/**
 * Draws one of **Moonbell**'s 4 waving seafoam/periwinkle ribbon tentacles:
 * anchored cleanly at `origin`, propagating a smooth travelling wave + organic `wobble`
 * along `length`, rendered with open sepia-ink double strokes that taper to a rounded tip.
 */
export function drawTentacleWave(
  ctx: LineArtCanvas2D,
  origin: Vec,
  length: number,
  timeSec: number,
  phaseOffset = 0,
  color = "#7ED8D4",
  options: TentacleWaveOptions = {},
): readonly Vec[] {
  const safeLen = Math.max(2, length);
  const scaleEst = safeLen / 28;
  const pen = options.penWidth ?? FIGURE_PEN_WIDTH * Math.max(0.75, scaleEst);
  const rootWidth = options.rootWidth ?? 4.0 * scaleEst;
  const tipWidth = options.tipWidth ?? 1.3 * scaleEst;
  const ampMax = options.amplitude ?? safeLen * 0.16;
  const omega = options.frequency ?? 3.4;
  const inkColor = options.inkColor ?? INK_SEPIA;

  const N = 16;
  const spine: Vec[] = [];
  const drift = wobble(timeSec * 0.85 + phaseOffset, 1) * ampMax * 0.22;

  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const envelope = s * (0.25 + 0.75 * s);
    const wave = Math.sin(timeSec * omega - s * 4.4 + phaseOffset);
    const swayX = (wave * ampMax + drift) * envelope;
    const curlY = Math.cos(timeSec * omega - s * 4.4 + phaseOffset) * ampMax * 0.08 * s * s;
    spine.push([origin[0] + swayX, origin[1] + s * safeLen + curlY]);
  }

  const buildRail = (sgn: 1 | -1): Vec[] =>
    spine.map((p, i) => {
      const s = i / N;
      const w = lerp(rootWidth, tipWidth, s);
      const half = Math.max(0.12, (w - pen) * 0.5);
      const q = spine[Math.min(N, i + 1)]!;
      const o = spine[Math.max(0, i - 1)]!;
      const dx = q[0] - o[0];
      const dy = q[1] - o[1];
      const l = Math.hypot(dx, dy) || 1;
      return [p[0] - (dy / l) * half * sgn, p[1] + (dx / l) * half * sgn];
    });

  const L = buildRail(1);
  const R = buildRail(-1);

  ctx.save?.();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (options.paperRim) {
    const rimPad = options.paperRimWidth ?? Math.max(1.8, pen * 1.5);
    traceOpenPolyline(ctx, spine);
    ctx.strokeStyle = PAPER_CREAM_RIM;
    ctx.lineWidth = rootWidth + rimPad * 2;
    ctx.stroke();
  }

  const poly: Vec[] = [...L];
  for (let i = R.length - 1; i >= 0; i--) {
    poly.push(R[i]!);
  }
  traceClosedPolygon(ctx, poly);
  ctx.fillStyle = color;
  ctx.fill();

  // Open double-stroke sepia ink edges staggered slightly short of the ribbon tip
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = pen;
  traceOpenPolyline(ctx, L.slice(0, N));
  ctx.stroke();
  traceOpenPolyline(ctx, R.slice(0, N - 1));
  ctx.stroke();

  ctx.restore?.();

  return spine;
}

// ---------------------------------------------------------------------------
// 5. Two-Bone IK Instrument Playing Pose Solver (`S-50`, `S-51`)
// ---------------------------------------------------------------------------

export type RigInstrumentPlayStyle =
  | "guitar"
  | "bass"
  | "keys"
  | "drums"
  | "mic"
  | "fiddle"
  | "sticks"
  | "handbell";

export interface InstrumentPlayPoseInput {
  readonly playStyle: RigInstrumentPlayStyle;
  readonly shoulderLeft: Vec;
  readonly shoulderRight: Vec;
  readonly targetLeft: Vec;
  readonly targetRight: Vec;
  readonly armLength: number;
  readonly beat: number;
  readonly timeSec: number;
  readonly impulse: number;
  readonly performing: boolean;
  readonly singing: boolean;
  readonly gaitGo: number;
}

export interface InstrumentPlayPose {
  readonly leftShoulder: Vec;
  readonly leftElbow: Vec;
  readonly leftWrist: Vec;
  readonly rightShoulder: Vec;
  readonly rightElbow: Vec;
  readonly rightWrist: Vec;
  readonly instrumentTiltOffsetRad: number;
  readonly instrumentBounceY: number;
}

/**
 * Compute 2-bone IK arm joint chains for a performer holding & playing a drawn instrument
 * in sync with live MIDI/beat impulses (`S-50`, `S-51`).
 */
export function solveInstrumentPlayPose(inp: InstrumentPlayPoseInput): InstrumentPlayPose {
  const seg = Math.max(4, inp.armLength * 0.52);
  const imp = clamp(inp.impulse, 0, 1.5);
  const active = inp.performing || inp.singing ? 1 : 0.25;
  const subBeat = inp.beat * Math.PI * 2;
  const halfBeat = inp.beat * Math.PI;
  const idleDrift = wobble(inp.timeSec * 0.9, 1) * (1 - inp.gaitGo * 0.5);

  let lx = inp.targetLeft[0];
  let ly = inp.targetLeft[1];
  let rx = inp.targetRight[0];
  let ry = inp.targetRight[1];
  let tilt = 0;
  let bounceY = 0;

  switch (inp.playStyle) {
    case "guitar":
    case "bass": {
      // Fret hand slides smoothly along neck; strum/pluck hand arcs on note-on impulses.
      const fretShift = Math.sin(halfBeat * 0.5) * 7 * active + idleDrift * 2;
      lx += fretShift * 0.45;
      ly -= fretShift * 0.75;
      const strumArc = Math.sin(subBeat) * (6 + imp * 11) * active;
      rx += Math.cos(subBeat) * 3 * active;
      ry += strumArc;
      tilt = (Math.sin(halfBeat) * 0.035 + imp * 0.06) * active;
      bounceY = -imp * 0.012 * active;
      break;
    }
    case "drums":
    case "sticks": {
      // Alternating left/right downward strike arcs synced to beat subdivisions.
      const leftHit = Math.max(0, Math.sin(subBeat));
      const rightHit = Math.max(0, -Math.sin(subBeat));
      ly -= (leftHit * 14 + imp * 8) * active;
      ry -= (rightHit * 14 + imp * 8) * active;
      lx += Math.cos(subBeat) * 3 * active;
      rx -= Math.cos(subBeat) * 3 * active;
      tilt = Math.sin(subBeat) * 0.045 * active;
      bounceY = -imp * 0.016 * active;
      break;
    }
    case "keys": {
      // Left/right hands walk across keys with downward press dips on beats.
      const walkL = Math.sin(halfBeat) * 9 * active;
      const walkR = Math.cos(halfBeat * 1.5) * 10 * active;
      lx += walkL;
      rx += walkR;
      ly += Math.abs(Math.sin(subBeat)) * (5 + imp * 6) * active;
      ry += Math.abs(Math.cos(subBeat)) * (5 + imp * 6) * active;
      tilt = Math.sin(halfBeat) * 0.02 * active;
      bounceY = -imp * 0.008 * active;
      break;
    }
    case "fiddle": {
      // Left hand holds neck with subtle vibrato; right hand sweeps bow across strings.
      lx += Math.sin(inp.timeSec * 14) * 1.6 * active;
      const bow = Math.sin(halfBeat) * (15 + imp * 7) * active;
      rx += bow;
      ry += bow * 0.35;
      tilt = Math.sin(halfBeat) * 0.05 * active;
      bounceY = -imp * 0.01 * active;
      break;
    }
    case "handbell": {
      // Crisp figure-8 / pendulum bell shake on beat impulses.
      const shake = Math.sin(subBeat * 1.5) * (8 + imp * 12) * active;
      rx += shake;
      ry -= Math.abs(Math.cos(subBeat * 1.5)) * (6 + imp * 8) * active;
      tilt = Math.sin(subBeat * 1.5) * (0.14 + imp * 0.18) * active;
      bounceY = -imp * 0.014 * active;
      break;
    }
    case "mic": {
      // Right hand grips mic stand/barrel; left hand gestures expressively while singing.
      rx += idleDrift * 1.5;
      ry += (inp.singing ? -4 - imp * 4 : 2) + idleDrift * 1.5;
      lx += Math.sin(halfBeat) * (inp.singing ? 12 : 4);
      ly -= (inp.singing ? 8 + Math.abs(Math.cos(halfBeat)) * 10 + imp * 6 : 2);
      tilt = (inp.singing ? -0.05 : 0) + Math.sin(halfBeat) * 0.025 * active;
      bounceY = -imp * 0.006 * active;
      break;
    }
  }

  const leftWrist: Vec = [lx, ly];
  const rightWrist: Vec = [rx, ry];
  const leftElbow = solveTwoBoneIk(inp.shoulderLeft, leftWrist, seg, seg, -1);
  const rightElbow = solveTwoBoneIk(inp.shoulderRight, rightWrist, seg, seg, 1);

  return {
    leftShoulder: inp.shoulderLeft,
    leftElbow,
    leftWrist,
    rightShoulder: inp.shoulderRight,
    rightElbow,
    rightWrist,
    instrumentTiltOffsetRad: tilt,
    instrumentBounceY: bounceY,
  };
}

/** Draw both 2-bone IK instrument-playing arms with open double-stroke sepia ink lines. */
export function drawInstrumentPlayArms(
  ctx: LineArtCanvas2D,
  pose: InstrumentPlayPose,
  options: OpenDoubleStrokeLimbOptions = {},
): void {
  const opts: OpenDoubleStrokeLimbOptions = {
    width: options.width ?? 8.5,
    penWidth: options.penWidth ?? 2.6,
    fillColor: options.fillColor ?? PAPER_CREAM_RIM,
    inkColor: options.inkColor ?? INK_SEPIA,
    paperRim: options.paperRim ?? true,
  };
  drawOpenDoubleStrokeLimb(ctx, [pose.leftShoulder, pose.leftElbow, pose.leftWrist], opts);
  drawOpenDoubleStrokeLimb(ctx, [pose.rightShoulder, pose.rightElbow, pose.rightWrist], opts);
}
