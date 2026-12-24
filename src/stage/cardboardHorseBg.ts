import * as THREE from "three";
import { buildCaravanRig } from "./caravanParts.ts";
import { clampDt, windSway } from "./paperCraft.ts";
import { computeWagonBaseMark } from "./wagonBlocking.ts";

export interface RideContext {
  readonly beat: number;
  readonly sectionName: string;
  readonly sectionStartBeat: number;
  readonly sectionSpanBeats: number;
  readonly active: boolean;
  readonly dt: number;
  readonly rms: number;
  readonly focusX?: number;
}

export interface RiderPose {
  readonly x: number;
  readonly z: number;
  readonly extraY: number;
  readonly scale: number;
  readonly extraTilt: number;
  readonly reachHorn?: boolean;
  readonly hornYaw?: number;
}

interface CameraCue {
  readonly posX: number;
  readonly posY: number;
  readonly posZ: number;
  readonly lookX: number;
  readonly lookY: number;
}

export interface AnimatedBackdropHandle {
  readonly group: THREE.Group;
  readonly riderMount?: THREE.Group;
  readonly ready?: Promise<void>;
  readonly update: (elapsedSec: number, rms: number, ctx: RideContext) => void;
  readonly getRiderPose?: (idx: number, count: number, ctx: RideContext) => RiderPose;
  readonly getCameraCue?: (aspect: number, fovDeg: number, count: number, ctx: RideContext) => CameraCue;
  readonly dispose: () => void;
}

const ORBIT_PERIOD_BEATS = 48; // 1 full 360° carousel lap every 48 beats (24.0s at 120 BPM)
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function computeRiderPose(idx: number, count: number, ctx: RideContext): RiderPose {
  const sec = ctx.sectionName.toLowerCase();
  const isSaddle = sec.includes("saddle");
  const isGallop = sec.includes("trot") || sec.includes("chorus") || sec.includes("reprise");
  const isHorn = sec.includes("horn");
  const isBow = sec.includes("curtain") || sec.includes("finale") || sec.includes("bow");
  const base = computeWagonBaseMark(idx, count);
  const scale = count <= 1 ? 1.12 : count <= 4 ? 1.04 : 0.88;
  const entranceBeat = 4 + idx * 8;
  const boardPop = ctx.active && isSaddle && ctx.beat > 0.05 ? clamp01((ctx.beat - entranceBeat + 1.5) / 1.5) : 1;
  const boardHop = ctx.active && isSaddle && boardPop > 0 && boardPop < 1 ? Math.sin(boardPop * Math.PI) * 0.14 : 0;
  const waitBounce = ctx.active && isSaddle && boardPop <= 0 ? Math.abs(Math.sin(ctx.beat * Math.PI * 0.5 + idx)) * 0.04 : 0;
  const gallopBounce = ctx.active && isGallop ? Math.abs(Math.sin(ctx.beat * Math.PI + idx * 1.4)) * 0.11 : 0;
  const extraY = Math.max(0, gallopBounce + boardHop + waitBounce);
  const extraTilt = ctx.active && isHorn ? Math.sin(ctx.beat * Math.PI * 2 + idx) * 0.08 : ctx.active && isBow ? Math.sin(ctx.beat * Math.PI + idx * 0.6) * 0.06 : 0;
  return { x: base.x, z: base.z, extraY, scale, extraTilt };
}

/** Fixed wide diorama camera framing the entire Centerpiece Perch Tree + circular orbit + speech bubbles. */
function computeCameraCue(aspect: number, fovDeg: number): CameraCue {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const halfSpan = 5.45;
  const fitDist = halfSpan / Math.max(0.28, vHalfTan * aspect);
  const dist = Math.max(12.6, fitDist);
  return {
    posX: 0,
    posY: 4.45,
    posZ: dist,
    lookX: 0,
    lookY: 1.56,
  };
}

export function createCardboardHorseBackdrop(
  loader: THREE.TextureLoader,
  grainTex: THREE.Texture,
): AnimatedBackdropHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => { disposables.push(item); return item; };
  const rig = buildCaravanRig(loader, grainTex, track);
  let idleBeat = 0;

  return {
    group: rig.group,
    riderMount: rig.riderMount,
    ready: Promise.all([rig.tree.ready, rig.horseReady]).then(() => undefined),
    update(elapsedSec, rms, ctx) {
      rig.skyMat.uniforms["uTime"]!.value = elapsedSec;
      const sec = ctx.sectionName.toLowerCase();
      const isGallop = sec.includes("trot") || sec.includes("chorus") || sec.includes("reprise");
      const isHornBreak = sec.includes("horn");
      const isBow = sec.includes("curtain") || sec.includes("finale") || sec.includes("bow");
      const b = ctx.active ? ctx.beat : (idleBeat += clampDt(ctx.dt) * 0.45);
      const speedMul = ctx.active ? (isGallop ? 1.55 : isHornBreak ? 1.85 : 1.05) : 0.42;
      const travel = b * speedMul;

      // Continuous 360° circular carousel orbit around Centerpiece Perch Tree at (0,0,0).
      rig.orbitPivot.rotation.y = (b / ORBIT_PERIOD_BEATS) * Math.PI * 2;

      const stepBounce = Math.abs(Math.sin(b * Math.PI * (isGallop ? 2 : 1))) * (ctx.active ? (isGallop ? 0.14 : 0.08 + rms * 0.05) : 0.025);
      const hornHop = ctx.active && isHornBreak ? Math.abs(Math.sin(b * Math.PI * 2)) * 0.24 : 0;
      rig.wagonGroup.position.y = stepBounce + hornHop;
      rig.wagonGroup.rotation.z =
        Math.sin(b * Math.PI * (isGallop ? 1 : 0.5)) * (ctx.active ? (isGallop ? 0.036 : 0.022) : 0.01) +
        (hornHop > 0.08 ? 0.048 : 0) + (ctx.active && isBow ? Math.sin(b * Math.PI) * 0.028 : 0);

      // Silly vigorous rocking cardboard horse pitch (±0.22 rad chorus gallop, ±0.14 rad verse) + FlapSpring cut-paper tail wag.
      rig.horseGroup.position.y = stepBounce * 0.9 + hornHop * 0.72;
      rig.horseGroup.rotation.z = Math.sin(b * Math.PI * (isGallop ? 2 : 1)) * (ctx.active ? (isGallop ? 0.22 : 0.14) : 0.06);
      rig.stepHorse(b, ctx.dt, ctx.active, isGallop);

      for (const w of rig.wheels) w.rotation.z = -travel * 1.45;
      rig.windmillSails.rotation.z = -(elapsedSec * 0.52 + travel * 0.25);
      rig.hillNearTex.offset.x = (elapsedSec * 0.004) % 1;
      rig.hillFarTex.offset.x = (elapsedSec * 0.002) % 1;
      for (const tuft of rig.grassTufts) tuft.rotation.z = windSway(elapsedSec, tuft.position.x, tuft.position.z, 1.5);
      rig.hornMat.emissive.set(isHornBreak ? "#ffcb47" : "#f5a538");
      rig.hornMat.emissiveIntensity = 0.5 + rms * 1.4 + (isHornBreak ? 1.85 : 0);
      rig.dustGroup.scale.setScalar(0.72 + Math.abs(Math.sin(b * Math.PI)) * 0.34 + (isGallop ? 0.26 : 0) + hornHop * 2.0);
      rig.tree.update(elapsedSec, b, { beat: ctx.beat, active: ctx.active, rms, sectionName: ctx.sectionName }, rig.wagonGroup);
    },
    getRiderPose: computeRiderPose,
    getCameraCue: computeCameraCue,
    dispose() { rig.tree.dispose(); for (const d of disposables) d.dispose(); },
  };
}
