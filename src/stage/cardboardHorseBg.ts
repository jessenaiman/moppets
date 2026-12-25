import * as THREE from "three";
import type { BeatAccent } from "./caravanMelodyMotion.ts";
import { buildCaravanRig } from "./caravanParts.ts";
import { CAROUSEL_RADIUS } from "./caravanScenery.ts";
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
  readonly melodyMidi?: number;
  readonly melodyDegree?: number;
  readonly noteOnset?: boolean;
  readonly beatAccent?: BeatAccent;
  readonly callout?: string;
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
  readonly lookZ?: number;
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

function wrapSpan(x: number, halfSpan: number): number {
  const span = halfSpan * 2;
  return ((((x + halfSpan) % span) + span) % span) - halfSpan;
}

function computeRiderPose(idx: number, count: number, ctx: RideContext): RiderPose {
  const sec = ctx.sectionName.toLowerCase();
  const isGallop = sec.includes("trot") || sec.includes("chorus") || sec.includes("reprise");
  const isHorn = sec.includes("horn");
  const isBow = sec.includes("curtain") || sec.includes("finale") || sec.includes("bow");
  const base = computeWagonBaseMark(idx, count);
  const scale = count <= 1 ? 1.12 : count <= 4 ? 1.04 : 0.88;
  // Tabby (idx 1) stands on her physical +0.25m wooden step-crate; all 4 riders start on the wagon with zero teleporting.
  const crateElevation = count === 4 && idx === 1 ? 0.25 : 0;
  const gallopBounce = ctx.active && isGallop ? Math.abs(Math.sin(ctx.beat * Math.PI + idx * 1.4)) * 0.11 : 0;
  const extraY = crateElevation + Math.max(0, gallopBounce);
  const extraTilt = ctx.active && isHorn ? Math.sin(ctx.beat * Math.PI * 2 + idx) * 0.08 : ctx.active && isBow ? Math.sin(ctx.beat * Math.PI + idx * 0.6) * 0.06 : 0;
  return { x: base.x, z: base.z, extraY, scale, extraTilt };
}

/** Close 2.5D follow camera centered on the stationary wagon + rocking horse + speech bubbles (no circular track). */
function computeCameraCue(aspect: number, fovDeg: number): CameraCue {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const halfSpanX = 3.88;
  const halfSpanY = 2.18;
  const fitDistX = halfSpanX / Math.max(0.24, vHalfTan * aspect);
  const fitDistY = halfSpanY / Math.max(0.2, vHalfTan);
  const dist = Math.max(7.25, fitDistX, fitDistY);
  const portraitSkyLift = Math.max(0, (1.15 - aspect) * 1.45);
  return {
    posX: 0.74,
    posY: 1.9,
    posZ: CAROUSEL_RADIUS + dist,
    lookX: 0.74,
    lookY: 1.84 + portraitSkyLift,
    lookZ: CAROUSEL_RADIUS,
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

      // 2.5D Three.js follow view: cart & singers stay facing right (no 3D orbit); background moves in parallax.
      rig.orbitPivot.rotation.y = 0;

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
      rig.roadTex.offset.x = (travel * 0.13) % 1;
      rig.meadowTex.offset.x = (travel * 0.15) % 1;
      rig.fenceGroup.position.x = -((travel * 1.15) % 2.4);
      rig.hillNearTex.offset.x = (travel * 0.034) % 1;
      rig.hillFarTex.offset.x = (travel * 0.015) % 1;
      rig.windmillGroup.position.x = wrapSpan(-3.8 - travel * 0.22, 10.5);
      rig.windmillSails.rotation.z = -(elapsedSec * 0.52 + travel * 0.25);
      for (const tuft of rig.grassTufts) {
        tuft.obj.position.x = wrapSpan(tuft.baseX - travel * 1.42, 12.3);
        tuft.obj.rotation.z = windSway(elapsedSec, tuft.baseX, tuft.obj.position.z, 1.5);
      }
      rig.hornMat.emissive.set(isHornBreak ? "#ffcb47" : "#d99a32");
      rig.hornMat.emissiveIntensity = isHornBreak ? 0.65 + rms * 1.4 : 0.12 + rms * 0.28;
      rig.tree.update(elapsedSec, b, { beat: ctx.beat, active: ctx.active, rms, sectionName: ctx.sectionName }, rig.wagonGroup);
    },
    getRiderPose: computeRiderPose,
    getCameraCue: computeCameraCue,
    dispose() { rig.tree.dispose(); for (const d of disposables) d.dispose(); },
  };
}
