/**
 * Studio 404 Living 2D Pen-on-Paper Floorplan Component (`/line-art-animation`).
 *
 * Built strictly with the official `line-art-animation` library (`./lib/{ink,gait,motion,daynight}.ts`):
 *  - `PEN = 1.35` in 95-unit figure space (`scenePen = PEN * FIG_SCALE`), `inkDefs()` subtle paper wobble
 *  - Open-stroke `limb()` walkers driven by `gait({ kind: "walk" })` at exact `walk.speed * SCALE` (zero foot-skating)
 *  - Coat hems solved dynamically around `p.feet[p.front].knee` and both ankles (`references/motion.md`)
 *  - `pointerWind()`, `spring()`, and `pendulum()` for stage curtains, hanging Fresnel lamps, scarves, and tape cases
 *  - `palette(tau)` + `applyPalette()` + `nightTint()` day/night ink-paper inversion (`#fdfcf8` <-> `#1a2036` blueprint)
 *  - `run()` deterministic loop supporting `?debug` (`window.__step(s)`) and `?t=1.25`
 *
 * Step-1 Hero Corner (`moppet-choir-e9b.18`):
 *  - Detailed pen architecture for `Z-01 Main Stage`, `Z-03 Drum Riser & 5-Bay CRT Wall`, and
 *    `Z-02 Control Booth & Secret Passage` (referenced to `Map_v2_Var3_DualLayerSecretBlueprint.jpg`),
 *    with `Z-04 East Workbench Wing` & `Z-05 Apron/Auditorium` inked as light adjacent pencil plans.
 */
import type { CinemaLightingPresetId, PlayHudActorMarker } from "../../play/playStudioTypes.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { applyPalette, mix, nightTint, type Palette, palette, rgb, toRGB } from "./lib/daynight.ts";
import { gait } from "./lib/gait.ts";
import {
	blot,
	el,
	f,
	inkDefs,
	limb,
	PAPER,
	PEN,
	paint,
	pen,
	place,
	pt,
	run,
	shape,
	shoe,
	type Vec,
} from "./lib/ink.ts";
import { clamp, ease, lerp, pendulum, pointerWind, smooth, spring } from "./lib/motion.ts";

export const MAP2D_W = 960;
export const MAP2D_H = 540;

/** Exact metric window covering L1 Studio 404 (`1 DU = 2.54 mm` v8-rooms coordinate frame). */
const MIN_X_M = -11.6;
const MAX_X_M = 11.6;
const MIN_Z_M = -10.2;
const MAX_Z_M = 7.4;

const PAD_X = 56;
const PAD_TOP = 46;
const PAD_BOT = 44;
const PLAN_W = MAP2D_W - PAD_X * 2;
const PLAN_H = MAP2D_H - PAD_TOP - PAD_BOT;

/** Map 3D stage meters `(x, z)` -> 2D SVG plan coordinates `(sx, sy)`. */
export function metersToPlan(xM: number, zM: number): Vec {
	const u = (xM - MIN_X_M) / (MAX_X_M - MIN_X_M);
	const v = (zM - MIN_Z_M) / (MAX_Z_M - MIN_Z_M);
	return [PAD_X + u * PLAN_W, PAD_TOP + v * PLAN_H];
}

/** Inverse map 2D SVG plan coordinates `(sx, sy)` -> 3D stage meters `(x, z)`. */
export function planToMeters(sx: number, sy: number): Vec {
	const u = clamp((sx - PAD_X) / PLAN_W, 0.02, 0.98);
	const v = clamp((sy - PAD_TOP) / PLAN_H, 0.02, 0.98);
	return [MIN_X_M + u * (MAX_X_M - MIN_X_M), MIN_Z_M + v * (MAX_Z_M - MIN_Z_M)];
}

export function resolveWorldForMeters(xM: number, zM: number): StageWorldId {
	if (xM < -5.54) {
		return zM < -1.25 ? "s404-quiet-box" : "s404-control-booth";
	}
	if (xM > 5.54) {
		return "s404-workbench";
	}
	if (zM < -5.8) {
		return "s404-crt-riser";
	}
	if (zM > 5.15) {
		return "s404-auditorium";
	}
	return "theater";
}

export function presetToInitialTau(preset: CinemaLightingPresetId): number {
	switch (preset) {
		case "daylight":
			return 0.5;
		case "golden-hour":
			return 0.725;
		case "blue-hour":
			return 0.775;
		case "night-stage":
		case "blackout-hold":
			return 0.9;
	}
}

export interface Map2DLiveSyncState {
	readonly locationId: StageWorldId;
	readonly leaderCastId: string;
	readonly leaderX: number;
	readonly leaderZ: number;
	readonly actors: readonly PlayHudActorMarker[];
	readonly lightingPreset: CinemaLightingPresetId;
}

export interface MountStudio404Map2DOptions {
	readonly container: HTMLElement;
	readonly initialState: Map2DLiveSyncState;
	readonly onDropInto3D: (target: {
		readonly locationId: StageWorldId;
		readonly x: number;
		readonly z: number;
		readonly facingYaw: number;
	}) => void;
}

export interface MountedStudio404Map2D {
	syncLiveState(next: Map2DLiveSyncState): void;
	setTau(tau: number): void;
	dispose(): void;
}

interface InkWalker {
	readonly id: string;
	readonly g: SVGGElement;
	x: number;
	y: number;
	targetX: number;
	targetY: number;
	dir: 1 | -1;
	phase: number;
	go: number;
	reactT: number;
	patrolWaypoints: readonly Vec[] | null;
	patrolIdx: number;
	patrolPause: number;
	draw(t: number, dt: number, P: Palette, windVal: number): void;
	poke(): void;
}

const FIG_SCALE = 0.44;
const SCENE_PEN = +(PEN * FIG_SCALE).toFixed(2); // ~0.59 so architecture & 0.44-scale figures share one pen
const DETAIL_PEN = +(SCENE_PEN * 0.55).toFixed(2);

function rectPath(x0M: number, z0M: number, x1M: number, z1M: number, bow = 0.6): string {
	const [ax, ay] = metersToPlan(x0M, z0M);
	const [bx, by] = metersToPlan(x1M, z1M);
	const mx = (ax + bx) * 0.5;
	const my = (ay + by) * 0.5;
	return `M${f(ax)} ${f(ay)} Q${f(mx)} ${f(ay - bow)} ${f(bx)} ${f(ay)} Q${f(bx + bow)} ${f(my)} ${f(bx)} ${f(by)} Q${f(mx)} ${f(by + bow)} ${f(ax)} ${f(by)} Q${f(ax - bow)} ${f(my)} ${f(ax)} ${f(ay)}Z`;
}

function createMoppetInkWalker(
	parent: Element,
	opts: {
		readonly id: string;
		readonly kind: "tabby" | "deck" | "watt";
		readonly startXM: number;
		readonly startZM: number;
		readonly patrolM?: readonly Vec[];
	},
): InkWalker {
	const [sx, sy] = metersToPlan(opts.startXM, opts.startZM);
	const g = el("g", { style: "cursor:pointer", "data-walker": opts.id }, parent);
	el("title", {}, g).textContent =
		opts.kind === "tabby"
			? "Tabby (click to bow & perk ears)"
			: opts.kind === "deck"
				? "Deck (click to log Take 404)"
				: "Watt (click to spark rocker switch)";

	const farArm = limb(g, 3.6);
	const legs = [limb(g, 4.2), limb(g, 4.2)];
	const shoes = [blot(g), blot(g)];
	const tailRibbon = pen(g, PEN * 0.95);
	const coatColor = opts.kind === "tabby" ? "#c99738" : opts.kind === "deck" ? "#7a8450" : "#6c7a52";
	const scarfColor = opts.kind === "tabby" ? "#a63a32" : "#c87d32";
	const coat = paint(g, coatColor, PEN);
	const coatSeam = pen(g, PEN * 0.6);
	const scarfTail = paint(g, scarfColor, PEN * 0.8);
	const head = shape(g, PEN);
	const visor = pen(g, PEN * 0.75);
	const scarf = paint(g, scarfColor, PEN * 0.8);
	const nearArm = limb(g, 3.6);
	const propG = el("g", {}, g);
	const propBody = paint(propG, "#6b4a32", PEN * 0.78);
	const propDetail = pen(propG, PEN * 0.65);

	const walk = gait({ kind: "walk" });
	const armSwing = [spring(60, 9), spring(60, 9)];
	const tailSpring = spring(32, 4.4);
	const ribbonSpring = spring(26, 3.8);
	const propPend = pendulum(13, 1.7);

	const patrolPts = opts.patrolM ? opts.patrolM.map(([mx, mz]) => metersToPlan(mx, mz)) : null;

	const walker: InkWalker = {
		id: opts.id,
		g,
		x: sx,
		y: sy,
		targetX: sx,
		targetY: sy,
		dir: 1,
		phase: opts.kind === "deck" ? 0.37 : 0.12,
		go: 0,
		reactT: -1,
		patrolWaypoints: patrolPts,
		patrolIdx: 0,
		patrolPause: 0.4,
		poke() {
			if (this.reactT < 0) this.reactT = 0;
		},
		draw(t, dt, P, windVal) {
			let react = 0;
			if (this.reactT >= 0) {
				this.reactT += dt;
				react =
					this.reactT < 0.35
						? ease(this.reactT / 0.35)
						: this.reactT < 1.25
							? 1
							: 1 - ease((this.reactT - 1.25) / 0.4);
				if (this.reactT > 1.65) this.reactT = -1;
			}

			// Patrol logic when autonomous (Deck in Booth/Passage, Watt on Stage apron)
			if (this.patrolWaypoints && this.patrolWaypoints.length > 1) {
				const wp = this.patrolWaypoints[this.patrolIdx];
				const dx = wp[0] - this.x;
				const dy = wp[1] - this.y;
				const dist = Math.hypot(dx, dy);
				if (dist < 3.5) {
					this.patrolPause -= dt;
					if (this.patrolPause <= 0) {
						this.patrolIdx = (this.patrolIdx + 1) % this.patrolWaypoints.length;
						this.patrolPause = 1.1;
					}
				} else {
					this.targetX = wp[0];
					this.targetY = wp[1];
				}
			}

			const dx = this.targetX - this.x;
			const dy = this.targetY - this.y;
			const dist = Math.hypot(dx, dy);
			const wantWalk = dist > 2.2 ? 1 : 0;
			const maxGo = 1 - react * 0.92;
			this.go = lerp(this.go, wantWalk * maxGo, Math.min(1, dt * 8));

			// Exact travel speed = walk.speed * FIG_SCALE * dt * go so planted stance foot NEVER skates!
			const stepDist = walk.speed * FIG_SCALE * dt * this.go;
			if (dist > 0.5 && stepDist > 0.0001) {
				if (Math.abs(dx) > 0.6) this.dir = dx >= 0 ? 1 : -1;
				const move = Math.min(dist, stepDist);
				this.x += (dx / dist) * move;
				this.y += (dy / dist) * move;
			}
			this.phase += (dt / walk.period) * this.go;

			place(g, this.x, this.y, this.dir, FIG_SCALE);

			const p = walk.pose(this.phase, this.go);
			const breath = Math.sin(t * 2.3 + (opts.kind === "deck" ? 1.7 : 0)) * 0.35;
			const bowDip = react * 3.8;
			const b = p.bob + breath + bowDip * 0.45;

			p.feet.forEach((fo, i) => {
				legs[i].draw([p.hip, fo.knee, fo.ankle], [0.3, 0.85]);
				shoe(shoes[i], fo.ankle, fo.pitch);
			});
			g.insertBefore(legs[p.front].g, coat);
			g.insertBefore(shoes[p.front], coat);

			// Coat solved around forward knee & both ankles so hem opens/closes naturally
			const kF = p.feet[p.front].knee;
			const aF = p.feet[p.front].ankle;
			const aR = p.feet[1 - p.front].ankle;
			const sh: Vec = [41 + bowDip * 0.4, 42 + b];
			const hemY = 93;
			const fx = Math.max(kF[0] + 2.5, 46.6);
			const rx = Math.min(31.2, aR[0] - 2.2);
			coat.setAttribute("fill", nightTint(coatColor, P));
			coat.setAttribute(
				"d",
				`M${f(sh[0] - 6.2)} ${f(sh[1] + 1)} Q${f(sh[0] - 1)} ${f(sh[1] - 2.3)} ${f(sh[0] + 5.2)} ${f(sh[1] + 1)} L${f(fx - 0.5)} ${f(71 + b)} Q${f(fx)} ${f(83 + b * 0.5)} ${f(Math.max(fx, aF[0] - 3.6))} ${hemY} L${f(rx)} ${hemY + 1} L${f(33.2)} ${f(70 + b)}Z`,
			);
			coatSeam.setAttribute("d", `M${f(sh[0] + 2.4)} ${f(sh[1] + 4)} L${f(sh[0] + 3.6)} ${f(89 + b * 0.4)}`);

			// Ribbon / wire tail swaying behind coat hem on spring
			const rib = ribbonSpring.step(-7 - this.go * 3.5 - windVal * 4.5 + Math.sin(t * 3.1) * 1.1, dt);
			if (opts.kind !== "deck") {
				tailRibbon.setAttribute(
					"d",
					`M${f(rx + 1.5)} ${f(86 + b * 0.4)} C${f(rx - 7 + rib * 0.5)} ${f(84 + b * 0.3)}, ${f(rx - 13 + rib)} ${f(74 - react * 5)}, ${f(rx - 9 + rib * 0.8)} ${f(66 - react * 6)}`,
				);
			} else {
				tailRibbon.setAttribute("d", "");
			}

			// Head silhouette: Tabby cat-eared tablet bezel, Deck Walkman chassis, Watt Bakelite squirrel cap
			const hc: Vec = [42.4 + bowDip * 0.7, 30.8 + b];
			if (opts.kind === "tabby") {
				const earPerk = react * 2.8;
				head.setAttribute(
					"d",
					`M${f(hc[0] - 6.2)} ${f(hc[1] - 4.4)} L${f(hc[0] - 5.4)} ${f(hc[1] - 10.6 - earPerk)} L${f(hc[0] - 1.8)} ${f(hc[1] - 5.8)} Q${f(hc[0] + 0.6)} ${f(hc[1] - 6.2)} ${f(hc[0] + 2.8)} ${f(hc[1] - 5.8)} L${f(hc[0] + 6.2)} ${f(hc[1] - 10.2 - earPerk)} L${f(hc[0] + 6.4)} ${f(hc[1] - 4.2)} L${f(hc[0] + 6.2)} ${f(hc[1] + 4.8)} Q${f(hc[0])} ${f(hc[1] + 5.6)} ${f(hc[0] - 6.2)} ${f(hc[1] + 4.8)}Z`,
				);
				visor.setAttribute(
					"d",
					`M${f(hc[0] - 3.6)} ${f(hc[1] - 1.2)} L${f(hc[0] + 4.2)} ${f(hc[1] - 1.2)} M${f(hc[0] - 2.2)} ${f(hc[1] + 1.8)} Q${f(hc[0] + 0.8)} ${f(hc[1] + 2.8 + react)} ${f(hc[0] + 3.4)} ${f(hc[1] + 1.8)}`,
				);
			} else {
				head.setAttribute(
					"d",
					`M${f(hc[0] - 5.6)} ${f(hc[1] - 5.2)} Q${f(hc[0])} ${f(hc[1] - 6.2)} ${f(hc[0] + 5.6)} ${f(hc[1] - 5.2)} L${f(hc[0] + 5.8)} ${f(hc[1] + 4.6)} Q${f(hc[0])} ${f(hc[1] + 5.4)} ${f(hc[0] - 5.6)} ${f(hc[1] + 4.6)}Z`,
				);
				visor.setAttribute("d", `M${f(hc[0] - 2.6)} ${f(hc[1] - 0.8)} L${f(hc[0] + 3.2)} ${f(hc[1] - 0.8)}`);
			}

			scarf.setAttribute("fill", nightTint(scarfColor, P));
			scarfTail.setAttribute("fill", nightTint(scarfColor, P));
			scarf.setAttribute(
				"d",
				`M${f(hc[0] - 4.8)} ${f(hc[1] + 4.8)} Q${f(hc[0])} ${f(hc[1] + 8.2)} ${f(hc[0] + 4.4)} ${f(hc[1] + 5.0)} L${f(hc[0] + 4.8)} ${f(hc[1] + 7.6)} Q${f(hc[0])} ${f(hc[1] + 10.8)} ${f(hc[0] - 5.0)} ${f(hc[1] + 7.4)}Z`,
			);
			const flow = tailSpring.step(-5.5 - walk.speed * 0.08 * this.go - windVal * 5 + Math.sin(t * 7.5) * 0.7, dt);
			scarfTail.setAttribute(
				"d",
				`M${f(hc[0] - 3.6)} ${f(hc[1] + 6)} Q${f(hc[0] - 6 + flow * 0.4)} ${f(hc[1] + 9)} ${f(hc[0] - 4 + flow)} ${f(hc[1] + 16 + flow * 0.2)} L${f(hc[0] - 1 + flow * 0.9)} ${f(hc[1] + 16.5 + flow * 0.2)} Q${f(hc[0] - 3 + flow * 0.3)} ${f(hc[1] + 10)} ${f(hc[0] - 0.8)} ${f(hc[1] + 7.4)}Z`,
			);

			// Arms swinging opposite legs via springs
			const legSwing = (p.feet[0].ankle[0] - 40) / (walk.stride / 2);
			const farA = (armSwing[0].step(-legSwing * 16 * this.go, dt) * Math.PI) / 180;
			const nearA = (armSwing[1].step(legSwing * 14 * this.go - react * 38, dt) * Math.PI) / 180;
			const shF: Vec = [sh[0] - 1, sh[1] + 2];
			const shN: Vec = [sh[0] + 1.6, sh[1] + 2.4];
			const elbF: Vec = [shF[0] + 16 * Math.sin(farA), shF[1] + 16 * Math.cos(farA)];
			farArm.draw([shF, elbF, [elbF[0] + 15 * Math.sin(farA + 0.24), elbF[1] + 15 * Math.cos(farA + 0.24)]], [0.2, 0.5]);

			const elbN: Vec = [shN[0] + 16 * Math.sin(nearA), shN[1] + 16 * Math.cos(nearA)];
			const hand: Vec = [elbN[0] + 15 * Math.sin(nearA + 0.14), elbN[1] + 15 * Math.cos(nearA + 0.14)];
			nearArm.draw([shN, elbN, hand], [0.2, 0.45]);

			// Held tape case / gaffer roll hanging on pendulum at thigh height
			const accel = Math.cos(2 * Math.PI * this.phase * 2) * 1.4 * this.go;
			const ca = propPend.step(-accel - windVal * 0.3, dt);
			propG.setAttribute("transform", `rotate(${f(ca * 57.3)} ${pt(hand)})`);
			propBody.setAttribute("fill", nightTint("#7c5638", P));
			propBody.setAttribute(
				"d",
				`M${f(hand[0] - 5.5)} ${f(hand[1] + 2.2)} L${f(hand[0] + 5.5)} ${f(hand[1] + 2.2)} L${f(hand[0] + 5.5)} ${f(hand[1] + 10.6)} L${f(hand[0] - 5.5)} ${f(hand[1] + 10.6)}Z`,
			);
			propDetail.setAttribute(
				"d",
				`M${f(hand[0] - 2.2)} ${f(hand[1] + 2.2)} Q${pt(hand)} ${f(hand[0] + 2.2)} ${f(hand[1] + 2.2)}`,
			);
		},
	};
	return walker;
}

export function mountStudio404LineArtMap2D(opts: MountStudio404Map2DOptions): MountedStudio404Map2D {
	const { container, onDropInto3D } = opts;
	let liveState = opts.initialState;

	// Inject scoped `.pp` paper-fill CSS once (per `references/scenes.md`)
	if (!document.getElementById("s404-lineart-style")) {
		const st = document.createElement("style");
		st.id = "s404-lineart-style";
		st.textContent = `
			.s404-ink-svg .pp { fill: var(--paper, #fdfcf8); }
			.s404-ink-svg text { font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace; fill: currentColor; user-select: none; }
		`;
		document.head.appendChild(st);
	}

	const q = new URLSearchParams(window.location.search);
	let tau = q.has("tau") ? Number(q.get("tau")) : presetToInitialTau(liveState.lightingPreset);
	let lastPreset = liveState.lightingPreset;

	const svg = el("svg", {
		viewBox: `0 0 ${MAP2D_W} ${MAP2D_H}`,
		class: "s404-ink-svg h-full w-full block",
		role: "img",
		"aria-label":
			"Animated ink-on-paper Studio 404 floorplan showing Main Stage Z-01, Drum Riser & CRT Wall Z-03, and Control Booth & Secret Passage Z-02",
	});
	container.innerHTML = "";
	container.appendChild(svg);

	const ink = inkDefs(svg, "s404m");
	const defs = ink.defs;

	// Warm radial & cone light gradients for the `mix-blend-mode: screen` glow layer
	const addRadial = (id: string, hexInner: string, opInner: number) => {
		const g = el("radialGradient", { id }, defs);
		el("stop", { offset: "0", "stop-color": hexInner, "stop-opacity": opInner }, g);
		el("stop", { offset: "1", "stop-color": hexInner, "stop-opacity": 0 }, g);
	};
	addRadial("s404m-amberGlow", "#ffd58a", 0.72);
	addRadial("s404m-boothGlow", "#7be8d8", 0.44);
	addRadial("s404m-crtGlow", "#ffcf7c", 0.58);

	const bgPaper = el("rect", { x: 0, y: 0, width: MAP2D_W, height: MAP2D_H, class: "pp" }, svg);
	void bgPaper;

	// Main wobbling-ink architectural scene group (filter on scene, NOT on glow!)
	const scene = el("g", { filter: ink.filter }, svg);
	const pencilAdjL = el("g", { opacity: "0.34" }, scene);
	const floorL = el("g", {}, scene);
	const wallsL = el("g", {}, scene);
	const propsL = el("g", {}, scene);
	const curtainsL = el("g", {}, scene);
	const walkersL = el("g", {}, scene);
	const labelsL = el("g", {}, scene);
	const glowL = el("g", { style: "mix-blend-mode:screen;pointer-events:none" }, svg);
	const hitsL = el("g", {}, svg);

	// --- Outer drafting border & title block (inside the card, coloured with scene ink)
	pen(floorL, SCENE_PEN * 1.15).setAttribute(
		"d",
		`M16 14 Q${MAP2D_W * 0.5} 12.6 ${MAP2D_W - 16} 14 L${MAP2D_W - 16} ${MAP2D_H - 14} Q${MAP2D_W * 0.5} ${MAP2D_H - 12.6} 16 ${MAP2D_H - 14}Z`,
	);
	pen(floorL, DETAIL_PEN).setAttribute(
		"d",
		`M22 20 L${MAP2D_W - 22} 20 L${MAP2D_W - 22} ${MAP2D_H - 20} L22 ${MAP2D_H - 20}Z`,
	);

	// --- Unrevealed adjacent rooms as light pencil plans (`Z-04 East Workbench` & `Z-05 Auditorium`)
	pen(pencilAdjL, SCENE_PEN, ).setAttribute("d", rectPath(5.58, -6.05, 10.95, 5.25, 0.8));
	pen(pencilAdjL, DETAIL_PEN).setAttribute(
		"d",
		`${rectPath(7.6, -2.5, 9.2, 1.8, 0.4)} ${rectPath(6.0, 2.2, 7.3, 3.8, 0.3)}`,
	);
	const [z04Lx, z04Ly] = metersToPlan(8.25, -0.4);
	el("text", { x: f(z04Lx), y: f(z04Ly), "font-size": "10", "text-anchor": "middle", "letter-spacing": "1.4" }, pencilAdjL).textContent =
		"Z-04 WORKBENCH (PENCIL PLAN)";

	// Downstage Z-05 Auditorium curved seat rows (light pencil plan + clickable)
	for (let row = 0; row < 2; row++) {
		const rz = 5.65 + row * 0.95;
		const seats: string[] = [];
		for (let i = -5; i <= 5; i++) {
			if (i === 0) continue;
			const sx0 = i * 0.82 - 0.31;
			seats.push(rectPath(sx0, rz, sx0 + 0.62, rz + 0.56, 0.25));
		}
		pen(row === 0 ? propsL : pencilAdjL, DETAIL_PEN).setAttribute("d", seats.join(" "));
	}

	// =========================================================================
	// STEP-1 HERO CORNER ARCHITECTURE (`Z-02` + `Z-09` + `Z-03` + `Z-01`)
	// =========================================================================

	// 1. Northwest Secret Passage & Cable Tunnel (`Z-09` / outer `Z-02` wrap)
	const secretCorridor = paint(floorL, "#e8cfa0", DETAIL_PEN);
	const [sp0x, sp0y] = metersToPlan(-11.15, -6.05);
	const [sp1x, sp1y] = metersToPlan(-5.55, 5.55);
	secretCorridor.setAttribute(
		"d",
		`M${f(sp0x)} ${f(sp0y)} L${f(sp1x)} ${f(sp0y)} L${f(sp1x)} ${f(metersToPlan(-5.55, -1.25)[1])} L${f(metersToPlan(-10.15, -1.25)[0])} ${f(metersToPlan(-10.15, -1.25)[1])} L${f(metersToPlan(-10.15, 4.55)[0])} ${f(metersToPlan(-10.15, 4.55)[1])} L${f(sp1x)} ${f(metersToPlan(-5.55, 4.55)[1])} L${f(sp1x)} ${f(sp1y)} L${f(sp0x)} ${f(sp1y)}Z`,
	);

	// Northwest spiral catwalk stair (`Z-09` corner, matching Blueprint top-left!)
	const [stCx, stCy] = metersToPlan(-9.55, -4.35);
	const stairSteps: string[] = [];
	for (let a = 0; a < 12; a++) {
		const ang = (a / 12) * Math.PI * 1.75;
		stairSteps.push(`M${f(stCx + Math.cos(ang) * 5)} ${f(stCy + Math.sin(ang) * 5)} L${f(stCx + Math.cos(ang) * 23)} ${f(stCy + Math.sin(ang) * 23)}`);
	}
	shape(propsL, SCENE_PEN).setAttribute(
		"d",
		`M${f(stCx - 24)} ${f(stCy)} A24 24 0 1 1 ${f(stCx + 24)} ${f(stCy)} A24 24 0 1 1 ${f(stCx - 24)} ${f(stCy)}Z`,
	);
	pen(propsL, DETAIL_PEN).setAttribute("d", stairSteps.join(" "));

	// Secret passage curved ink guide arrows
	const secretGuide = pen(floorL, SCENE_PEN * 0.9);
	const [sgAx, sgAy] = metersToPlan(-7.3, -3.2);
	const [sgBx, sgBy] = metersToPlan(-10.65, -2.4);
	const [sgCx, sgCy] = metersToPlan(-10.65, 4.95);
	const [sgDx, sgDy] = metersToPlan(-6.2, 4.95);
	secretGuide.setAttribute(
		"d",
		`M${f(sgAx)} ${f(sgAy)} Q${f(sgBx)} ${f(sgAy)} ${f(sgBx)} ${f(sgBy)} L${f(sgBx)} ${f(sgCy - 10)} Q${f(sgBx)} ${f(sgCy)} ${f(sgBx + 12)} ${f(sgCy)} L${f(sgDx)} ${f(sgDy)} M${f(sgDx - 6)} ${f(sgDy - 4)} L${f(sgDx)} ${f(sgDy)} L${f(sgDx - 6)} ${f(sgDy + 4)}`,
	);

	// 2. `Z-02 Control Booth` double-framed timber/cardboard walls (`X ∈ [-9.95, -5.65], Z ∈ [-1.05, 4.42]`)
	shape(wallsL, SCENE_PEN * 1.25).setAttribute("d", rectPath(-9.98, -1.08, -5.62, 4.44, 0.7));
	const boothPane = shape(wallsL, SCENE_PEN);
	boothPane.setAttribute("d", rectPath(-9.66, -0.78, -5.92, 4.14, 0.5));
	const [bGx, bGy] = metersToPlan(-7.8, 1.65);
	const boothGlow = el("ellipse", { cx: f(bGx), cy: f(bGy), rx: "76", ry: "72", fill: "url(#s404m-boothGlow)", opacity: "0" }, glowL);

	// Booth interior: D-140 Patch Bay along West wall, Mixing Console, Tape Reels, Observation Window
	shape(propsL, DETAIL_PEN).setAttribute("d", rectPath(-9.52, 0.05, -9.05, 2.95, 0.25));
	const patchDots: string[] = [];
	for (let k = 0; k < 8; k++) {
		const [px, py] = metersToPlan(-9.28, 0.28 + k * 0.34);
		patchDots.push(`M${f(px - 2)} ${f(py)} L${f(px + 2)} ${f(py)}`);
	}
	pen(propsL, DETAIL_PEN).setAttribute("d", patchDots.join(" "));
	// Mixing desk + faders
	shape(propsL, SCENE_PEN * 0.9).setAttribute("d", rectPath(-8.85, 3.15, -6.75, 3.92, 0.3));
	const faderLines: string[] = [];
	for (let k = 0; k < 9; k++) {
		const [fx0, fy0] = metersToPlan(-8.65 + k * 0.21, 3.28);
		const [fx1, fy1] = metersToPlan(-8.65 + k * 0.21, 3.78);
		faderLines.push(`M${f(fx0)} ${f(fy0)} L${f(fx1)} ${f(fy1)}`);
	}
	pen(propsL, DETAIL_PEN).setAttribute("d", faderLines.join(" "));
	// Twin reel-to-reel tape spokes (rotate gently on click / playback!)
	const [r1x, r1y] = metersToPlan(-8.45, -0.25);
	const [r2x, r2y] = metersToPlan(-7.65, -0.25);
	const reelSpokes = pen(propsL, DETAIL_PEN);
	// Booth glass window facing Main Stage (`X = -5.62, Z ∈ [0.45, 2.85]`)
	const boothWindow = paint(wallsL, "#bfe8e2", SCENE_PEN);
	boothWindow.setAttribute("d", rectPath(-5.94, 0.45, -5.58, 2.85, 0.2));

	// 3. `Z-01 Main Stage` cardboard frame walls, floor planks, gaffer marks & spotlights
	shape(wallsL, SCENE_PEN * 1.35).setAttribute(
		"d",
		// Thick left & right stage wing frame piers with doorway breaks P-02, P-17, P-18
		`${rectPath(-5.58, -6.12, -5.28, -4.85, 0.3)} ${rectPath(-5.58, -1.35, -5.28, 3.45, 0.4)} ${rectPath(5.28, -6.12, 5.58, -4.65, 0.3)} ${rectPath(5.28, 3.75, 5.58, 5.05, 0.3)}`,
	);
	// Stage deck plank lines & acting-pad gaffer L-marks (`X ∈ [-4.5, 4.5], Z ∈ [-4.75, 4.75]`)
	const plankStrokes: string[] = [];
	for (let xM = -4.8; xM <= 4.8; xM += 1.2) {
		const [px0, py0] = metersToPlan(xM, -5.85);
		const [px1, py1] = metersToPlan(xM, 4.95);
		plankStrokes.push(`M${f(px0)} ${f(py0 + (xM % 2 === 0 ? 3 : 0))} L${f(px1)} ${f(py1 - 2)}`);
	}
	pen(floorL, DETAIL_PEN * 0.72).setAttribute("d", plankStrokes.join(" "));

	const gafferMarks: string[] = [];
	for (const gx of [-4.5, 0, 4.5]) {
		for (const gz of [-4.75, 0, 4.75]) {
			const [mx, my] = metersToPlan(gx, gz);
			const sx = gx <= 0 ? 7 : -7;
			const sy = gz <= 0 ? 7 : -7;
			gafferMarks.push(`M${f(mx)} ${f(my + sy)} L${f(mx)} ${f(my)} L${f(mx + sx)} ${f(my)}`);
		}
	}
	const gafferPath = pen(floorL, SCENE_PEN * 1.1);
	gafferPath.setAttribute("d", gafferMarks.join(" "));

	// 4. `Z-03 Drum Riser` (`X ∈ [-1.22, 1.22], Z ∈ [-4.28, -2.45]`) + 5-Bay CRT Wall (`Z ∈ [-7.4, -6.05]`)
	const crtUnits: Array<{ pane: SVGPathElement; glow: SVGCircleElement; thr: number }> = [];
	for (let bay = 0; bay < 5; bay++) {
		const bx0 = -4.85 + bay * 1.98;
		const bx1 = bx0 + 1.76;
		shape(wallsL, SCENE_PEN).setAttribute("d", rectPath(bx0, -7.25, bx1, -6.08, 0.35));
		const pane = shape(propsL, DETAIL_PEN);
		pane.setAttribute("d", rectPath(bx0 + 0.22, -7.02, bx1 - 0.22, -6.28, 0.2));
		const [cx, cy] = metersToPlan((bx0 + bx1) * 0.5, -6.65);
		const glow = el("circle", { cx: f(cx), cy: f(cy), r: "26", fill: "url(#s404m-crtGlow)", opacity: "0" }, glowL);
		crtUnits.push({ pane, glow, thr: 0.14 + bay * 0.13 });
	}

	// Drum Riser wooden slats + Click's Suitcase Drum Kit top-down ink vignette
	shape(propsL, SCENE_PEN * 1.2).setAttribute("d", rectPath(-1.26, -4.32, 1.26, -2.42, 0.45));
	const riserSlats: string[] = [];
	for (let rz = -4.02; rz <= -2.65; rz += 0.34) {
		const [lx, ly] = metersToPlan(-1.2, rz);
		const [rx, ry] = metersToPlan(1.2, rz);
		riserSlats.push(`M${f(lx)} ${f(ly)} Q${f((lx + rx) * 0.5)} ${f(ly + 0.5)} ${f(rx)} ${f(ry)}`);
	}
	pen(propsL, DETAIL_PEN).setAttribute("d", riserSlats.join(" "));
	// Click's leather suitcase kick + film-canister floor tom & rack snare + brass cymbal
	const [dkX, dkY] = metersToPlan(-0.22, -3.28);
	const drumCase = paint(propsL, "#7d4c2d", SCENE_PEN * 0.9);
	drumCase.setAttribute("d", `M${f(dkX - 13)} ${f(dkY - 6)} L${f(dkX + 13)} ${f(dkY - 6)} L${f(dkX + 13)} ${f(dkY + 7)} L${f(dkX - 13)} ${f(dkY + 7)}Z`);
	shape(propsL, DETAIL_PEN).setAttribute(
		"d",
		`M${f(dkX - 21)} ${f(dkY - 1)} A6 6 0 1 1 ${f(dkX - 9)} ${f(dkY - 1)} A6 6 0 1 1 ${f(dkX - 21)} ${f(dkY - 1)}Z M${f(dkX + 3)} ${f(dkY - 9)} A4.8 4.8 0 1 1 ${f(dkX + 12.6)} ${f(dkY - 9)} A4.8 4.8 0 1 1 ${f(dkX + 3)} ${f(dkY - 9)}Z`,
	);
	const drumCymbal = paint(propsL, "#c9a14a", DETAIL_PEN);
	const clickPendArm = pen(propsL, SCENE_PEN * 0.85);

	// 5. Pleated Crimson Stage Wing Curtains on `pendulum()` + Twin Overhead Fresnel Spotlights
	const curtainPendL = pendulum(11, 1.3);
	const curtainPendR = pendulum(10.5, 1.25);
	const curtainL = paint(curtainsL, "#9e3632", SCENE_PEN);
	const curtainR = paint(curtainsL, "#9e3632", SCENE_PEN);

	const lampPendL = pendulum(9.5, 1.15);
	const lampPendR = pendulum(9.8, 1.2);
	const fresnelL = shape(propsL, SCENE_PEN);
	const fresnelR = shape(propsL, SCENE_PEN);
	const beamConeL = el("path", { fill: "url(#s404m-amberGlow)", opacity: "0.5" }, glowL);
	const beamConeR = el("path", { fill: "url(#s404m-amberGlow)", opacity: "0.5" }, glowL);

	// Downstage CAM A / CAM B / CAM C ink tripods + dotted sightlines
	const sightLines: string[] = [];
	for (const [camLabel, cxM] of [["CAM A", -2.9], ["CAM B", 0], ["CAM C", 2.9]] as const) {
		const [cx, cy] = metersToPlan(cxM, 5.28);
		const [tx, ty] = metersToPlan(0, 0.2);
		shape(propsL, DETAIL_PEN).setAttribute("d", `M${f(cx - 5)} ${f(cy - 4)} L${f(cx + 5)} ${f(cy - 4)} L${f(cx + 3.5)} ${f(cy + 5)} L${f(cx - 3.5)} ${f(cy + 5)}Z`);
		el("text", { x: f(cx + 8), y: f(cy + 3), "font-size": "8.5" }, labelsL).textContent = camLabel;
		sightLines.push(`M${f(cx)} ${f(cy - 5)} L${f(tx)} ${f(ty)}`);
	}
	const sightPath = pen(floorL, DETAIL_PEN * 0.7);
	sightPath.setAttribute("stroke-dasharray", "3.5 4.5");
	sightPath.setAttribute("d", sightLines.join(" "));

	// Architectural ink labels (matching `Map_v2_Var3_DualLayerSecretBlueprint.jpg`)
	const placeLabel = (txt: string, xM: number, zM: number, size = 10.5) => {
		const [lx, ly] = metersToPlan(xM, zM);
		el("text", { x: f(lx), y: f(ly), "font-size": String(size), "text-anchor": "middle", "letter-spacing": "1.6" }, labelsL).textContent = txt;
	};
	placeLabel("MAIN STAGE · Z-01", 0, 1.45, 12);
	placeLabel("DRUM RISER", 0, -4.62, 8.8);
	placeLabel("CONTROL BOOTH · Z-02", -7.8, 1.45, 9.5);
	placeLabel("SECRET PASSAGE", -8.35, -2.55, 8.2);
	placeLabel("CABLE TUNNEL", -8.0, 5.18, 8.2);
	el("text", { x: "34", y: String(MAP2D_H - 27), "font-size": "12.5", "letter-spacing": "2.2", "font-weight": "700" }, labelsL).textContent =
		"STUDIO 404 MASTER FLOORPLAN · INK & CARD EDITION";
	const hintText = el("text", { x: String(MAP2D_W - 34), y: String(MAP2D_H - 27), "font-size": "9.5", "text-anchor": "end", opacity: "0.78" }, labelsL);
	hintText.textContent = "click any floor mark to drop into 3D · move pointer for stage breeze · click sun/moon dial for night cue";

	// --- Time-of-day dial inside top-right of card (scrubs `tau` smoothly)
	const dialG = el("g", { style: "cursor:pointer" }, labelsL);
	el("title", {}, dialG).textContent = "Cycle Day Drafting Paper / Dusk / Night Stage Blueprint";
	const dialFrame = shape(dialG, SCENE_PEN);
	dialFrame.setAttribute("d", `M${MAP2D_W - 156} 26 L${MAP2D_W - 30} 26 L${MAP2D_W - 30} 46 L${MAP2D_W - 156} 46Z`);
	const dialReadout = el("text", { x: String(MAP2D_W - 93), y: "39.5", "font-size": "9.5", "text-anchor": "middle", "letter-spacing": "1.1" }, dialG);
	dialG.addEventListener("pointerdown", (e) => {
		e.stopPropagation();
		const presets = [0.5, 0.725, 0.9];
		const nextIdx = (presets.findIndex((p) => Math.abs(p - tau) < 0.12) + 1) % presets.length;
		tau = presets[nextIdx];
	});

	// --- Ink drop-target X-mark ripple when clicking the floor
	const ripplePath = pen(floorL, SCENE_PEN * 1.2);
	let rippleT = -1;
	let ripplePos: Vec = metersToPlan(liveState.leaderX, liveState.leaderZ);

	// --- Living Walkers (`Tabby` synced to 3D leader + `Deck` patrolling Booth/Secret Passage + `Watt` stage wing)
	const tabbyWalker = createMoppetInkWalker(walkersL, {
		id: "tabby",
		kind: "tabby",
		startXM: liveState.leaderX,
		startZM: liveState.leaderZ,
	});
	const deckWalker = createMoppetInkWalker(walkersL, {
		id: "deck",
		kind: "deck",
		startXM: -7.8,
		startZM: 0.4,
		patrolM: [
			[-7.8, 2.3],
			[-7.8, -0.3],
			[-6.3, 4.0],
			[-9.6, 4.8],
			[-10.5, -2.0],
			[-7.4, -3.2],
		],
	});
	const wattWalker = createMoppetInkWalker(walkersL, {
		id: "watt",
		kind: "watt",
		startXM: -2.4,
		startZM: 0.9,
		patrolM: [
			[-2.6, 0.9],
			[2.5, 0.9],
			[1.8, -1.5],
			[-1.9, -1.4],
		],
	});
	const walkers = [tabbyWalker, deckWalker, wattWalker];

	// --- World hit areas: spotlights, booth window,walkers, and floor click-to-drop-into-3D
	const toSvgPoint = (e: PointerEvent): Vec => {
		const ctm = svg.getScreenCTM();
		if (!ctm) return [MAP2D_W * 0.5, MAP2D_H * 0.5];
		const p = svg.createSVGPoint();
		p.x = e.clientX;
		p.y = e.clientY;
		const tp = p.matrixTransform(ctm.inverse());
		return [tp.x, tp.y];
	};

	let boothSpinBoost = 0;
	const floorHit = el("rect", { x: PAD_X, y: PAD_TOP, width: PLAN_W, height: PLAN_H, fill: "transparent", style: "cursor:crosshair" }, hitsL);
	el("title", {}, floorHit).textContent = "Click any Studio 404 floor mark to drop straight into 3D right here";

	floorHit.addEventListener("pointerdown", (e) => {
		const [sx, sy] = toSvgPoint(e);
		const [xM, zM] = planToMeters(sx, sy);
		ripplePos = [sx, sy];
		rippleT = 0;
		const locationId = resolveWorldForMeters(xM, zM);
		const facingYaw = Math.atan2(-xM, Math.max(0.5, 3.5 - zM));
		onDropInto3D({ locationId, x: xM, z: zM, facingYaw });
	});

	// Interactive scenery targets above floorHit
	const makeSceneryHit = (x0M: number, z0M: number, x1M: number, z1M: number, title: string, fn: () => void) => {
		const h = el("path", { d: rectPath(x0M, z0M, x1M, z1M, 0), fill: "transparent", style: "cursor:pointer" }, hitsL);
		el("title", {}, h).textContent = title;
		h.addEventListener("pointerdown", (e) => {
			e.stopPropagation();
			fn();
		});
	};
	makeSceneryHit(-3.55, -5.35, -2.35, -4.35, "Swing Stage-Left Fresnel Spotlight", () => lampPendL.kick(0.65));
	makeSceneryHit(2.35, -5.35, 3.55, -4.35, "Swing Stage-Right Fresnel Spotlight", () => lampPendR.kick(-0.65));
	makeSceneryHit(-9.8, -0.9, -5.6, 4.2, "Spin Control Booth Take-404 Tape Reels", () => {
		boothSpinBoost = 2.4;
		deckWalker.poke();
	});

	for (const w of walkers) {
		w.g.addEventListener("pointerdown", (e) => {
			e.stopPropagation();
			w.poke();
		});
	}
	// Keep walkers & dial clickable above floorHit
	svg.appendChild(walkersL);
	svg.appendChild(dialG);

	const wind = pointerWind(svg, 0.22);
	let reelAngle = 0;

	const stopLoop = run((t, dt) => {
		dt = dt || 1 / 60;
		wind.step(t);

		if (liveState.lightingPreset !== lastPreset) {
			lastPreset = liveState.lightingPreset;
			tau = presetToInitialTau(lastPreset);
		}
		const P = palette(tau);
		applyPalette(svg, P);

		dialReadout.textContent =
			P.inkT > 0.5 ? "NIGHT BLUEPRINT" : tau > 0.68 ? "GOLDEN WORKLIGHT" : "DAY DRAFTING PAPER";

		// Tint flat accents through `nightTint`
		secretCorridor.setAttribute("fill", rgb(mix(P.paper, toRGB("#e5be78"), 0.22 + P.lamp * 0.25)));
		curtainL.setAttribute("fill", nightTint("#9e3632", P));
		curtainR.setAttribute("fill", nightTint("#9e3632", P));
		drumCase.setAttribute("fill", nightTint("#7d4c2d", P));
		drumCymbal.setAttribute("fill", nightTint("#c9a14a", P));
		gafferPath.setAttribute("stroke", P.inkT > 0.5 ? "#f4c96b" : "#9c6b24");

		// Booth & CRT lamps come on smoothly at their own thresholds (`references/scenes.md`)
		const boothLit = smooth(0.18, 0.48, P.lamp);
		boothPane.style.fill = rgb(mix(P.paper, toRGB("#4e8a84"), 0.14 + boothLit * 0.28));
		boothWindow.setAttribute("fill", rgb(mix(P.paper, toRGB("#8fe8dc"), 0.35 + boothLit * 0.5)));
		boothGlow.setAttribute("opacity", f(0.18 + boothLit * 0.72));

		for (const crt of crtUnits) {
			const lit = smooth(crt.thr, crt.thr + 0.24, P.lamp);
			crt.pane.style.fill = rgb(mix(P.paper, toRGB("#ffd27d"), 0.16 + lit * 0.74));
			crt.glow.setAttribute("opacity", f(0.12 + lit * 0.72));
		}

		// Booth tape reels turning + Click's metronome pendulum ticking on the riser
		boothSpinBoost = Math.max(0, boothSpinBoost - dt * 1.1);
		reelAngle += dt * (1.4 + boothSpinBoost * 5.2);
		const spokePaths: string[] = [];
		for (const [rx, ry] of [
			[r1x, r1y],
			[r2x, r2y],
		]) {
			spokePaths.push(`M${f(rx - 7)} ${f(ry)} A7 7 0 1 1 ${f(rx + 7)} ${f(ry)} A7 7 0 1 1 ${f(rx - 7)} ${f(ry)}Z`);
			for (let s = 0; s < 3; s++) {
				const a = reelAngle + (s * Math.PI * 2) / 3;
				spokePaths.push(`M${f(rx)} ${f(ry)} L${f(rx + Math.cos(a) * 6.2)} ${f(ry + Math.sin(a) * 6.2)}`);
			}
		}
		reelSpokes.setAttribute("d", spokePaths.join(" "));

		// Click's cymbal & metronome pendulum behind the suitcase drum kit
		const cymSway = Math.sin(t * 4.2) * 0.6;
		drumCymbal.setAttribute(
			"d",
			`M${f(dkX + 12)} ${f(dkY - 6 + cymSway)} A6.5 5.5 0 1 1 ${f(dkX + 25)} ${f(dkY - 6 + cymSway)} A6.5 5.5 0 1 1 ${f(dkX + 12)} ${f(dkY - 6 + cymSway)}Z`,
		);
		const pendAng = Math.sin(t * 5.4) * 0.45;
		const [clX, clY] = metersToPlan(-0.22, -3.75);
		clickPendArm.setAttribute(
			"d",
			`M${f(clX - 4)} ${f(clY + 3)} L${f(clX + 4)} ${f(clY + 3)} L${f(clX + 2.5)} ${f(clY - 6)} L${f(clX - 2.5)} ${f(clY - 6)}Z M${f(clX)} ${f(clY + 2)} L${f(clX + Math.sin(pendAng) * 9)} ${f(clY - 7 * Math.cos(pendAng))}`,
		);

		// Pleated crimson wing curtains swaying in `pointerWind`
		const cSwL = curtainPendL.step(wind.value * 0.55, dt) * 14;
		const cSwR = curtainPendR.step(wind.value * 0.52, dt) * 14;
		const [cL0x, cL0y] = metersToPlan(-5.25, -5.8);
		const [cL1x, cL1y] = metersToPlan(-3.65, -4.9);
		const [cL2y] = [metersToPlan(-5.25, -1.4)[1]];
		curtainL.setAttribute(
			"d",
			`M${f(cL0x)} ${f(cL0y)} Q${f((cL0x + cL1x) * 0.5)} ${f(cL0y + 6 + cSwL * 0.3)} ${f(cL1x + cSwL)} ${f(cL1y)} Q${f(cL0x + 14 + cSwL * 0.7)} ${f((cL1y + cL2y) * 0.5)} ${f(cL0x + 6 + cSwL * 0.4)} ${f(cL2y)} L${f(cL0x)} ${f(cL2y)}Z`,
		);
		const [cR0x, cR0y] = metersToPlan(5.25, -5.8);
		const [cR1x, cR1y] = metersToPlan(3.65, -4.9);
		curtainR.setAttribute(
			"d",
			`M${f(cR0x)} ${f(cR0y)} Q${f((cR0x + cR1x) * 0.5)} ${f(cR0y + 6 + cSwR * 0.3)} ${f(cR1x + cSwR)} ${f(cR1y)} Q${f(cR0x - 14 + cSwR * 0.7)} ${f((cR1y + cL2y) * 0.5)} ${f(cR0x - 6 + cSwR * 0.4)} ${f(cL2y)} L${f(cR0x)} ${f(cL2y)}Z`,
		);

		// Overhead Fresnel spotlights & warm crossed cones
		const lAngL = lampPendL.step(wind.value * 0.35, dt);
		const lAngR = lampPendR.step(wind.value * 0.35, dt);
		const [flX, flY] = metersToPlan(-2.95, -4.85);
		const [frX, frY] = metersToPlan(2.95, -4.85);
		const [stMidX, stMidY] = metersToPlan(0, 0.85);
		fresnelL.setAttribute(
			"d",
			`M${f(flX - 7)} ${f(flY - 5)} L${f(flX + 7)} ${f(flY - 5)} L${f(flX + 5 + lAngL * 8)} ${f(flY + 7)} L${f(flX - 5 + lAngL * 8)} ${f(flY + 7)}Z`,
		);
		fresnelR.setAttribute(
			"d",
			`M${f(frX - 7)} ${f(frY - 5)} L${f(frX + 7)} ${f(frY - 5)} L${f(frX + 5 + lAngR * 8)} ${f(frY + 7)} L${f(frX - 5 + lAngR * 8)} ${f(frY + 7)}Z`,
		);
		const coneOp = 0.28 + P.lamp * 0.46;
		beamConeL.setAttribute("opacity", f(coneOp));
		beamConeR.setAttribute("opacity", f(coneOp));
		beamConeL.setAttribute(
			"d",
			`M${f(flX)} ${f(flY + 6)} L${f(stMidX - 74 + lAngL * 45)} ${f(stMidY + 56)} L${f(stMidX + 96 + lAngL * 45)} ${f(stMidY + 34)}Z`,
		);
		beamConeR.setAttribute(
			"d",
			`M${f(frX)} ${f(frY + 6)} L${f(stMidX - 96 + lAngR * 45)} ${f(stMidY + 34)} L${f(stMidX + 74 + lAngR * 45)} ${f(stMidY + 56)}Z`,
		);

		// Sync Tabby's target directly to live 3D coordinates (or let her walk smoothly across stage!)
		const [liveTx, liveTy] = metersToPlan(
			clamp(liveState.leaderX, MIN_X_M + 0.5, MAX_X_M - 0.5),
			clamp(liveState.leaderZ, MIN_Z_M + 0.5, MAX_Z_M - 0.5),
		);
		tabbyWalker.targetX = liveTx;
		tabbyWalker.targetY = liveTy;

		for (const w of walkers) {
			w.draw(t, dt, P, wind.value);
		}
		// Depth-sort walkers back-to-front by ground Y (`references/scenes.md`)
		walkers
			.slice()
			.sort((a, b) => a.y - b.y)
			.forEach((w) => walkersL.appendChild(w.g));

		// Floor drop-mark ripple
		if (rippleT >= 0) {
			rippleT += dt;
			const r = 5 + rippleT * 22;
			ripplePath.setAttribute(
				"d",
				`M${f(ripplePos[0] - 5)} ${f(ripplePos[1] - 5)} L${f(ripplePos[0] + 5)} ${f(ripplePos[1] + 5)} M${f(ripplePos[0] + 5)} ${f(ripplePos[1] - 5)} L${f(ripplePos[0] - 5)} ${f(ripplePos[1] + 5)} M${f(ripplePos[0] - r)} ${f(ripplePos[1])} A${f(r)} ${f(r)} 0 1 1 ${f(ripplePos[0] + r)} ${f(ripplePos[1])} A${f(r)} ${f(r)} 0 1 1 ${f(ripplePos[0] - r)} ${f(ripplePos[1])}`,
			);
			ripplePath.setAttribute("opacity", f(Math.max(0, 1 - rippleT / 0.7)));
			if (rippleT > 0.7) {
				rippleT = -1;
				ripplePath.setAttribute("d", "");
			}
		}
	});

	const handle = {
		walkers,
		tabbyWalker,
		deckWalker,
		wattWalker,
		get tau() {
			return tau;
		},
		setTau(next: number) {
			tau = next;
		},
	};
	(window as unknown as { __s404Map2d?: unknown }).__s404Map2d = handle;

	return {
		syncLiveState(next) {
			liveState = next;
		},
		setTau(next) {
			tau = next;
		},
		dispose() {
			stopLoop();
			if ((window as unknown as { __s404Map2d?: unknown }).__s404Map2d === handle) {
				delete (window as unknown as { __s404Map2d?: unknown }).__s404Map2d;
			}
			container.innerHTML = "";
		},
	};
}
