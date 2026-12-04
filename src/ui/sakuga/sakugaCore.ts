/**
 * Sakuga VFX Core for Studio 404 (`src/ui/sakuga/sakugaCore.ts` — `S-35`).
 *
 * Implements `finktheartist/sakuga-vfx` principles in pure TypeScript with zero import-time DOM side effects:
 *  - `SakugaSpring`: substepped (`h <= 0.008`) damped harmonic oscillator for tactile overshoot & settle.
 *  - `squashStretchVolume(sy)`: strictly area/volume-conserving (`sx * sy === 1`) squash & stretch.
 *  - Two tones and an ink line (`#FFF5E4` cream fill, `#E0BA82` warm kraft shade, `#221712` sepia ink line,
 *    `#62F7FF` / `#FF5FA8` neon accents) — zero gradients, zero blur, zero opacity fading!
 *  - Every effect (`burst`, `puff`, `ticks`, `slamDustRing`) exits strictly by shrinking or thinning to zero,
 *    starts outside button label bounds so text stays 100% legible, settles within `<= 460 ms` (`0` active at rest),
 *    and bypasses instantly under `prefers-reduced-motion: reduce`.
 */

const TAU = Math.PI * 2;

export const SAKUGA_PALETTE = {
  fill: "#FFF5E4",
  shade: "#DFB880",
  line: "#221712",
  accent: "#34D399",
  hotAccent: "#FF5FA8",
} as const;

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const outCubic = (t: number): number => 1 - (1 - t) ** 3;
const inCubic = (t: number): number => t * t * t;
const backOut = (t: number): number => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

/** Deterministic Park-Miller PRNG so frame-stepped QA captures never vary randomly. */
function makeSeededRng(seed: number): (a?: number, b?: number) => number {
  let s = Math.floor(Math.abs(seed)) % 2147483647 || 404;
  return (a = 1, b?: number) => {
    s = (s * 16807) % 2147483647;
    const u = (s - 1) / 2147483646;
    return b === undefined ? u * a : a + u * (b - a);
  };
}

export class SakugaSpring {
  x: number;
  v = 0;
  to: number;
  readonly k: number;
  readonly d: number;

  constructor(x = 0, k = 460, d = 26) {
    this.x = x;
    this.to = x;
    this.k = k;
    this.d = d;
  }

  step(dt: number): number {
    if (!(dt > 0) || !Number.isFinite(dt)) return this.x;
    const safeDt = Math.min(0.05, dt);
    const n = Math.max(1, Math.ceil(safeDt / 0.008));
    const h = safeDt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.k * (this.x - this.to) - this.d * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }

  isSettled(): boolean {
    return Math.abs(this.x - this.to) < 1e-3 && Math.abs(this.v) < 1e-2;
  }
}

/** Volume-preserving (`sx * sy === 1`) squash & stretch transform pair. */
export function squashStretchVolume(syRaw: number): { readonly sx: number; readonly sy: number } {
  const sy = clamp(syRaw, 0.55, 1.65);
  return { sx: 1 / sy, sy };
}

export interface SakugaParticle {
  t: number;
  readonly life: number;
  readonly draw: (g: CanvasRenderingContext2D, k: number, t: number) => void;
}

interface ActiveElementSpring {
  readonly el: HTMLElement;
  readonly spring: SakugaSpring;
  age: number;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function drawTwoToneBlob(
  g: CanvasRenderingContext2D,
  circles: readonly (readonly [number, number, number])[],
  lw = 1.6,
): void {
  const valid = circles.filter((c) => c[2] > 0.35);
  if (valid.length === 0) return;
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";

  // 1. Outer sepia ink contour
  g.fillStyle = SAKUGA_PALETTE.line;
  g.beginPath();
  for (const [x, y, r] of valid) {
    const rr = r + lw;
    g.moveTo(x + rr, y);
    g.arc(x, y, rr, 0, TAU);
  }
  g.fill();

  // 2. Flat shadow kraft tone
  g.fillStyle = SAKUGA_PALETTE.shade;
  g.beginPath();
  for (const [x, y, r] of valid) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fill();

  // 3. Flat cream highlight tone slid up-left (clipped to interior)
  g.clip();
  const baseR = valid[0]![2];
  g.translate(-baseR * 0.18, -baseR * 0.24);
  g.fillStyle = SAKUGA_PALETTE.fill;
  g.beginPath();
  for (const [x, y, r] of valid) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fill();
  g.restore();
}

export class SakugaOverlayEngine {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private dpr = 1;
  private running = false;
  private paused = false;
  private lastMs = 0;
  private seedCounter = 1;
  private particles: SakugaParticle[] = [];
  private elementSprings = new Map<HTMLElement, ActiveElementSpring>();
  private resizeBound = false;

  private ensureCanvas(): CanvasRenderingContext2D | null {
    if (typeof document === "undefined" || !document.body) return null;
    if (!this.canvas) {
      const c = document.createElement("canvas");
      c.className = "sakuga-fx";
      c.setAttribute("aria-hidden", "true");
      c.setAttribute("data-testid", "sakuga-fx-canvas");
      c.style.position = "fixed";
      c.style.inset = "0";
      c.style.width = "100vw";
      c.style.height = "100vh";
      c.style.pointerEvents = "none";
      c.style.zIndex = "2147483000";
      document.body.appendChild(c);
      this.canvas = c;
      this.ctx = c.getContext("2d");
      this.syncSize();
      if (!this.resizeBound && typeof window !== "undefined") {
        this.resizeBound = true;
        window.addEventListener("resize", () => this.syncSize());
      }
    }
    return this.ctx;
  }

  syncSize(): void {
    if (!this.canvas || typeof window === "undefined") return;
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(window.innerWidth * this.dpr));
    const h = Math.max(1, Math.round(window.innerHeight * this.dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  get activeCount(): number {
    return this.particles.length + this.elementSprings.size;
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  private startLoop(): void {
    if (this.running || typeof requestAnimationFrame === "undefined") return;
    this.running = true;
    this.lastMs = typeof performance !== "undefined" ? performance.now() : 0;
    const stepFrame = (ms: number) => {
      if (!this.running) return;
      const dt = clamp((ms - this.lastMs) / 1000, 0, 0.034);
      this.lastMs = ms;
      if (!this.paused) {
        this.advance(dt);
      }
      if (this.particles.length === 0 && this.elementSprings.size === 0) {
        this.running = false;
        if (this.ctx && this.canvas) {
          this.ctx.setTransform(1, 0, 0, 1, 0, 0);
          this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
        return;
      }
      requestAnimationFrame(stepFrame);
    };
    requestAnimationFrame(stepFrame);
  }

  advance(dt: number): void {
    if (!(dt > 0)) return;

    // 1. Advance spring-squashed controls and clear inline transform at rest
    for (const [el, entry] of this.elementSprings.entries()) {
      entry.age += dt;
      const sy = entry.spring.step(dt);
      if (entry.spring.isSettled() || entry.age >= 0.46 || !el.isConnected) {
        el.style.transform = "";
        this.elementSprings.delete(el);
      } else {
        const { sx, sy: cleanSy } = squashStretchVolume(sy);
        el.style.transform = `scale(${sx.toFixed(4)}, ${cleanSy.toFixed(4)})`;
      }
    }

    // 2. Advance & paint active 2-tone ink VFX particles (zero opacity fade!)
    const g = this.ctx ?? (this.particles.length > 0 ? this.ensureCanvas() : null);
    if (g && this.canvas) {
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.clearRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
      g.lineJoin = "round";
      g.lineCap = "round";
    }

    const next: SakugaParticle[] = [];
    for (const p of this.particles) {
      p.t += dt;
      if (p.t < p.life) {
        next.push(p);
        if (g) {
          g.save();
          p.draw(g, clamp(p.t / p.life, 0, 1), p.t);
          g.restore();
        }
      }
    }
    this.particles = next;
  }

  /** Volume-preserving spring squash-overshoot pop on a real button/switch element. */
  springPop(el: HTMLElement | null | undefined, initialSy = 0.8, velocity = 2.4): void {
    if (!el || prefersReducedMotion()) return;
    const sp = new SakugaSpring(initialSy, 460, 26);
    sp.to = 1;
    sp.v = velocity;
    const { sx, sy } = squashStretchVolume(initialSy);
    el.style.transform = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    this.elementSprings.set(el, { el, spring: sp, age: 0 });
    this.startLoop();
  }

  /**
   * Hollowing 2-tone anime impact burst (`Play` / `Cue (E)` downbeat).
   * Starts outside `clearRadius` so button text/icons are NEVER covered!
   */
  burstAt(
    x: number,
    y: number,
    opts: { r?: number; clearRadius?: number; spikes?: number; life?: number; accentHex?: string } = {},
  ): void {
    if (prefersReducedMotion()) return;
    this.ensureCanvas();
    const rnd = makeSeededRng(4040 + this.seedCounter++);
    const maxR = opts.r ?? 42;
    const clearR = opts.clearRadius ?? 22;
    const spikes = opts.spikes ?? 10;
    const life = Math.min(0.42, opts.life ?? 0.34);
    const acc = opts.accentHex ?? SAKUGA_PALETTE.accent;

    const pins = Array.from({ length: spikes }, (_, i) => ({
      a: (i / spikes) * TAU + rnd(-0.14, 0.14),
      lenMul: rnd(1.05, 1.42),
      halfW: rnd(0.045, 0.08),
    }));

    this.particles.push({
      t: 0,
      life,
      draw: (g, k) => {
        const reach = clearR + (maxR - clearR) * outCubic(clamp(k / 0.36));
        const inner = clearR + (reach - clearR) * inCubic(clamp((k - 0.18) / 0.82));
        if (reach - inner < 0.8) return;

        // 2-tone wedges + sepia ink contour radiating strictly outside `clearR`
        for (let idx = 0; idx < pins.length; idx++) {
          const n = pins[idx]!;
          const tip = clearR + (reach - clearR) * n.lenMul;
          const tail = Math.max(clearR, inner * n.lenMul * 0.92);
          if (tip - tail < 1.0) continue;

          g.beginPath();
          g.moveTo(x + Math.cos(n.a - n.halfW) * tail, y + Math.sin(n.a - n.halfW) * tail);
          g.lineTo(x + Math.cos(n.a) * tip, y + Math.sin(n.a) * tip);
          g.lineTo(x + Math.cos(n.a + n.halfW) * tail, y + Math.sin(n.a + n.halfW) * tail);
          g.closePath();

          g.lineWidth = 2.6;
          g.strokeStyle = SAKUGA_PALETTE.line;
          g.stroke();
          g.fillStyle = idx % 2 === 0 ? acc : SAKUGA_PALETTE.fill;
          g.fill();
        }
      },
    });
    this.startLoop();
  }

  /**
   * Radial 2-tone smoke-puff dust ring (`Set Stage (P)` gaffer-slam mark confirmation).
   * Puffs expand outward around the button perimeter and exit strictly by shrinking to zero (`<= 440 ms`).
   */
  slamPuffRingAt(x: number, y: number, opts: { clearRadius?: number; count?: number; life?: number } = {}): void {
    if (prefersReducedMotion()) return;
    this.ensureCanvas();
    const rnd = makeSeededRng(8080 + this.seedCounter++);
    const clearR = opts.clearRadius ?? 34;
    const count = opts.count ?? 6;
    const life = Math.min(0.45, opts.life ?? 0.42);

    const puffs = Array.from({ length: count }, (_, i) => ({
      ang: (i / count) * TAU + rnd(-0.15, 0.15),
      dist: rnd(18, 28),
      size: rnd(6.5, 9.5),
    }));

    // Thinning outer shockwave ellipse + shrinking 2-tone dust puffs
    this.particles.push({
      t: 0,
      life,
      draw: (g, k, t) => {
        const ringS = outCubic(k);
        const lw = 3.6 * (1 - k);
        if (lw > 0.35) {
          g.beginPath();
          g.ellipse(x, y, clearR + ringS * 24, (clearR + ringS * 24) * 0.46, 0, 0, TAU);
          g.strokeStyle = SAKUGA_PALETTE.line;
          g.lineWidth = lw + 2.2;
          g.stroke();
          g.strokeStyle = SAKUGA_PALETTE.fill;
          g.lineWidth = lw;
          g.stroke();
        }

        const grow = Math.max(0, backOut(clamp(t / 0.14)));
        const die = 1 - inCubic(clamp((k - 0.42) / 0.58));
        const circles = puffs.map((pf) => {
          const d = clearR + pf.dist * outCubic(k);
          const px = x + Math.cos(pf.ang) * d;
          const py = y + Math.sin(pf.ang) * d * 0.56;
          return [px, py, pf.size * grow * die] as const;
        });
        drawTwoToneBlob(g, circles, 1.5);
      },
    });
    this.startLoop();
  }

  /** Crisp 3-wedge mechanical latch ticks (`カチッ`) outside console switches (`<= 320 ms`). */
  ticksAt(x: number, y: number, opts: { clearRadius?: number; dir?: number; accentHex?: string } = {}): void {
    if (prefersReducedMotion()) return;
    this.ensureCanvas();
    const clearR = opts.clearRadius ?? 18;
    const dir = opts.dir ?? -Math.PI * 0.5;
    const acc = opts.accentHex ?? SAKUGA_PALETTE.hotAccent;
    const life = 0.3;

    this.particles.push({
      t: 0,
      life,
      draw: (g, k) => {
        const a = outCubic(clamp(k / 0.48));
        const b = inCubic(clamp((k - 0.36) / 0.64));
        const len = 11;
        for (let i = 0; i < 3; i++) {
          const an = dir + (i - 1) * 0.42;
          const r0 = clearR + len * b * 1.25;
          const r1 = clearR + len * a * 1.25;
          if (r1 - r0 < 0.7) continue;
          const hw = 0.085;
          g.beginPath();
          g.moveTo(x + Math.cos(an) * r0, y + Math.sin(an) * r0);
          g.lineTo(x + Math.cos(an - hw) * r1, y + Math.sin(an - hw) * r1);
          g.lineTo(x + Math.cos(an + hw) * r1, y + Math.sin(an + hw) * r1);
          g.closePath();
          g.lineWidth = 2.2;
          g.strokeStyle = SAKUGA_PALETTE.line;
          g.stroke();
          g.fillStyle = i === 1 ? acc : SAKUGA_PALETTE.fill;
          g.fill();
        }
      },
    });
    this.startLoop();
  }
}

let sharedEngine: SakugaOverlayEngine | null = null;

export function getSakugaEngine(): SakugaOverlayEngine {
  if (!sharedEngine) {
    sharedEngine = new SakugaOverlayEngine();
    if (typeof window !== "undefined") {
      (window as unknown as { __SAKUGA_FX__?: SakugaOverlayEngine }).__SAKUGA_FX__ = sharedEngine;
    }
  }
  return sharedEngine;
}

function centerAndClearRadius(el: HTMLElement): { x: number; y: number; clearRadius: number } {
  const r = el.getBoundingClientRect();
  return {
    x: r.left + r.width * 0.5,
    y: r.top + r.height * 0.5,
    clearRadius: Math.max(16, Math.hypot(r.width * 0.5, r.height * 0.5) * 0.82),
  };
}

/** High-value Reaction 1: `Play` / `Cue (E)` downbeat (`burst` + volume-preserving spring pop). */
export function triggerSakugaDownbeat(el: HTMLElement | null | undefined, accentHex = "#34D399"): void {
  if (!el || prefersReducedMotion()) return;
  const eng = getSakugaEngine();
  eng.springPop(el, 0.78, 2.8);
  const { x, y, clearRadius } = centerAndClearRadius(el);
  eng.burstAt(x, y, { clearRadius, r: clearRadius + 22, accentHex });
}

/** High-value Reaction 2: `Set Stage (P)` mark confirmation (gaffer slam overshoot + radial `puff` dust ring). */
export function triggerSakugaStageSlam(el: HTMLElement | null | undefined): void {
  if (!el || prefersReducedMotion()) return;
  const eng = getSakugaEngine();
  eng.springPop(el, 0.72, 3.4);
  const { x, y, clearRadius } = centerAndClearRadius(el);
  eng.slamPuffRingAt(x, y, { clearRadius });
}

/** High-value Reaction 3: Console toggle/action switch throw (crisp mechanical latch `ticks`). */
export function triggerSakugaSwitchTicks(el: HTMLElement | null | undefined, accentHex = "#FF5FA8"): void {
  if (!el || prefersReducedMotion()) return;
  const eng = getSakugaEngine();
  eng.springPop(el, 0.86, 1.9);
  const { x, y, clearRadius } = centerAndClearRadius(el);
  eng.ticksAt(x, y, { clearRadius: Math.min(26, clearRadius), accentHex });
}
