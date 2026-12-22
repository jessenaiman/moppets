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
  readonly update: (elapsedSec: number, rms: number, ctx: RideContext) => void;
  readonly getRiderPose?: (idx: number, count: number, ctx: RideContext) => RiderPose;
  readonly getCameraCue?: (aspect: number, fovDeg: number, count: number, ctx: RideContext) => CameraCue;
  readonly dispose: () => void;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function computeRiderPose(idx: number, count: number, ctx: RideContext): RiderPose {
  const sec = ctx.sectionName.toLowerCase();
  const isSaddle = sec.includes("saddle");
  const isGallop = sec.includes("trot") || sec.includes("chorus") || sec.includes("reprise");
  const isHorn = sec.includes("horn");
  const isBow = sec.includes("curtain") || sec.includes("finale") || sec.includes("bow");
  const isCaboose = idx >= 4;
  const base = computeWagonBaseMark(idx, count);
  const scale = isCaboose ? 0.98 : count <= 1 ? 1.18 : count <= 6 ? 1.12 : 0.84;
  // Sync boarding hops to actual vocal entrances (beats 4, 12, 20, 28) for main-wagon riders.
  const entranceBeat = 4 + idx * 8;
  const boardPop = !isCaboose && ctx.active && isSaddle && ctx.beat > 0.05 ? clamp01((ctx.beat - entranceBeat + 1.5) / 1.5) : 1;
  const boardHop = ctx.active && isSaddle && boardPop > 0 && boardPop < 1 ? Math.sin(boardPop * Math.PI) * 0.16 : 0;
  const waitBounce = ctx.active && isSaddle && boardPop <= 0 ? Math.abs(Math.sin(ctx.beat * Math.PI * 0.5 + idx)) * 0.04 : 0;
  const gallopBounce = ctx.active && isGallop ? Math.abs(Math.sin(ctx.beat * Math.PI + idx * 1.4)) * 0.12 : 0;
  const extraY = Math.max(0, gallopBounce + boardHop + waitBounce);
  const extraTilt = ctx.active && isHorn ? Math.sin(ctx.beat * Math.PI * 2 + idx) * 0.08 : ctx.active && isBow ? Math.sin(ctx.beat * Math.PI + idx * 0.6) * 0.06 : 0;
  return { x: base.x, z: base.z, extraY, scale, extraTilt };
}

function computeCameraCue(aspect: number, fovDeg: number, count: number, ctx: RideContext): CameraCue {
  const sec = ctx.sectionName.toLowerCase();
  const isHorn = ctx.active && sec.includes("horn");
  const actT = clamp01((ctx.beat - ctx.sectionStartBeat) / Math.max(4, ctx.sectionSpanBeats));
  const az = isHorn ? lerp(-0.14, 0.12, actT) : 0.0;
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  // Generous span keeps trailing caboose, full wagon, rocking horse, and dust puff inside frame.
  const hasCaboose = count >= 6;
  const halfSpan = hasCaboose ? 6.15 : count >= 5 ? 5.75 : 5.35;
  const lookX = hasCaboose ? -0.65 : -0.25;
  const fitDist = halfSpan / Math.max(0.28, vHalfTan * aspect);
  const dist = Math.max(hasCaboose ? 13.0 : count >= 5 ? 13.8 : 12.6, fitDist + (isHorn ? 0 : 0.45));
  const el = isHorn ? 0.24 : 0.28;
  return {
    posX: Math.sin(az) * Math.cos(el) * dist + lookX,
    posY: Math.sin(el) * dist + 1.34,
    posZ: Math.cos(az) * Math.cos(el) * dist,
    lookX,
    lookY: 1.36,
  };
}

export function createCardboardHorseBackdrop(
  loader: THREE.TextureLoader,
  grainTex: THREE.Texture,
): AnimatedBackdropHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => { disposables.push(item); return item; };
  const rig = buildCaravanRig(loader, grainTex, track);
  let idleTravel = 0;

  return {
    group: rig.group,
    riderMount: rig.riderMount,
    update(elapsedSec, rms, ctx) {
      rig.skyMat.uniforms["uTime"]!.value = elapsedSec;
      const sec = ctx.sectionName.toLowerCase();
      const isGallop = sec.includes("trot") || sec.includes("chorus") || sec.includes("reprise");
      const isHornBreak = sec.includes("horn");
      const isBow = sec.includes("curtain") || sec.includes("finale") || sec.includes("bow");
      const b = ctx.active ? ctx.beat : (idleTravel += clampDt(ctx.dt) * 0.45);
      const speedMul = ctx.active ? (isGallop ? 1.55 : isHornBreak ? 1.85 : 1.05) : 0.42;
      const travel = b * speedMul;
      const stepBounce = Math.abs(Math.sin(b * Math.PI * (isGallop ? 2 : 1))) * (ctx.active ? (isGallop ? 0.16 : 0.08 + rms * 0.06) : 0.025);
      const hornHop = ctx.active && isHornBreak ? Math.abs(Math.sin(b * Math.PI * 2)) * 0.26 : 0;
      rig.wagonGroup.position.y = stepBounce + hornHop;
      rig.wagonGroup.rotation.z =
        Math.sin(b * Math.PI * (isGallop ? 1 : 0.5)) * (ctx.active ? (isGallop ? 0.04 : 0.024) : 0.012) +
        (hornHop > 0.08 ? 0.055 : 0) + (ctx.active && isBow ? Math.sin(b * Math.PI) * 0.032 : 0);
      rig.horseGroup.position.y = stepBounce * 0.9 + hornHop * 0.75;
      rig.horseGroup.rotation.z = Math.sin(b * Math.PI * (isGallop ? 2 : 1)) * (ctx.active ? (isGallop ? 0.22 : 0.14) : 0.06);
      for (const w of rig.wheels) w.rotation.z = -travel * 1.45;
      rig.fenceGroup.position.x = -((travel * 1.45) % 2.4);
      rig.roadTex.offset.x = (travel * 0.12) % 1;
      rig.windmillSails.rotation.z = -(elapsedSec * 0.52 + travel * 0.25);
      rig.hillNearTex.offset.x = (travel * 0.032) % 1; rig.hillFarTex.offset.x = (travel * 0.014) % 1;
      for (const tuft of rig.grassTufts) tuft.rotation.z = windSway(elapsedSec, tuft.position.x, tuft.position.z, 1.8);
      rig.hornMat.emissive.set(isHornBreak ? "#ffcb47" : "#f5a538");
      rig.hornMat.emissiveIntensity = 0.5 + rms * 1.4 + (isHornBreak ? 1.85 : 0);
      rig.dustGroup.scale.setScalar(0.74 + Math.abs(Math.sin(b * Math.PI)) * 0.35 + (isGallop ? 0.28 : 0) + hornHop * 2.1);
    },
    getRiderPose: computeRiderPose,
    getCameraCue: computeCameraCue,
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
