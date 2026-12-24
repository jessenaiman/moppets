import * as THREE from "three";
import type { Piece } from "../choir/musicTypes.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { getLiveVocalTiming, vocalLevelAt, vocalPhraseActiveAt } from "../choir/vocalTiming.ts";
import type { RideContext } from "./cardboardHorseBg.ts";
import { readActiveDirective, type StagePerformerEntry } from "./stageActorMount.ts";
import { evaluateActorBlocking, separateCastBlocking } from "./stageBlocking.ts";
import type { StageCameraRig } from "./stageCameraRig.ts";
import { drawStageBalloonsOnCanvas, projectStageBalloons, type PlacedStageBalloon } from "./stageBubbleCanvas.ts";
import type { StageCaptureFrameResult, StageCaptureTarget } from "./stageVideoCapture.ts";
import type { TheatreStageHandle } from "./theatreSet.ts";
import { computeWagonRiderTarget, separateWagonRiders } from "./wagonBlocking.ts";

export interface StageHandlesRef {
  scene: THREE.Scene | null;
  stage: TheatreStageHandle | null;
  performers: (StagePerformerEntry | undefined)[];
  shadowTint: string;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const _camFwd = new THREE.Vector3();

export function readRideContext(piece: Piece, timeSec: number, active: boolean, dt: number, rms: number): RideContext {
  const beat = Math.max(0, (timeSec - LEAD_IN) / Math.max(0.1, beatSeconds(piece)));
  const sections = piece.sections ?? [];
  let secIdx = 0;
  for (let i = 0; i < sections.length; i++) if (sections[i]!.beat <= beat + 0.01) secIdx = i;
  const cur = sections[secIdx];
  const next = sections[secIdx + 1];
  return {
    beat,
    sectionName: cur?.name ?? "",
    sectionStartBeat: cur?.beat ?? 0,
    sectionSpanBeats: Math.max(4, (next?.beat ?? piece.beats) - (cur?.beat ?? 0)),
    active, dt, rms,
  };
}

export interface StepActorsOptions {
  readonly piece: Piece;
  readonly refs: StageHandlesRef;
  readonly castCount: number;
  readonly elapsed: number;
  readonly dt: number;
  readonly timeSec: number;
  readonly isPlaying: boolean;
  readonly ctx: RideContext;
  readonly overrides: Readonly<Record<string, string>>;
  readonly actorPos: Map<string, THREE.Vector3>;
  readonly actorHeights: Map<string, number>;
  readonly rmsByVoice?: Readonly<Record<string, number>>;
  readonly singingByVoice?: Readonly<Record<string, boolean>>;
}

export function stepStageActors(opts: StepActorsOptions): {
  peakRms: number;
  focusX?: number;
  actors: Record<string, { x: number; y: number; z: number; yaw: number; clip: string }>;
} {
  const { piece, refs, castCount, elapsed, dt, timeSec, isPlaying, ctx, overrides, actorPos, actorHeights } = opts;
  const timing = opts.rmsByVoice ? undefined : getLiveVocalTiming();
  const bg = refs.stage?.getActiveBg();
  let peakRms = 0, singerXSum = 0, singerCount = 0;
  actorHeights.clear();

  const rawRows = refs.performers.map((h, idx) => {
    if (!h) return null;
    const voiceId = h.id === "penny" ? "tally" : h.id;
    const rawRms = opts.rmsByVoice ? (opts.rmsByVoice[voiceId] ?? 0) : (isPlaying ? (vocalLevelAt(timing, voiceId, timeSec) ?? 0) : 0);
    const singing = opts.singingByVoice ? (ctx.active && Boolean(opts.singingByVoice[voiceId])) : (ctx.active && Boolean(vocalPhraseActiveAt(timing, voiceId, timeSec, 0.2)));
    const ride = bg?.getRiderPose?.(idx, castCount, ctx);
    const mark = { baseX: h.baseX, baseZ: h.baseZ };
    const blk = evaluateActorBlocking(piece, h.id, castCount, mark, ctx, singing);
    const wagon = ride ? computeWagonRiderTarget(ride, blk, mark, singing, idx, h.id, ctx) : undefined;
    if (singing) { singerXSum += wagon ? wagon.x : blk.x; singerCount += 1; }
    peakRms = Math.max(peakRms, rawRms);
    return { h, idx, voiceId, rawRms, singing, ride, wagon, blk };
  });
  const validRows = rawRows.filter((r): r is NonNullable<typeof r> => r !== null);
  let nonLeadChoirRms = 0;
  for (const r of validRows) {
    if (!r.singing && r.rawRms > nonLeadChoirRms) nonLeadChoirRms = r.rawRms;
  }
  const choirFallbackRms = nonLeadChoirRms > 0.015 ? nonLeadChoirRms : peakRms * 0.85;
  const isChorusSec = ctx.active && /chorus|curtain|finale/i.test(ctx.sectionName);
  const rows = validRows.map((r) => {
    const isCabooseDuo = Boolean(r.ride) && r.idx >= 4 && (r.h.id === "chip" || r.h.id === "tally");
    const rms = isCabooseDuo && isChorusSec && choirFallbackRms > 0.015 ? Math.max(r.rawRms, choirFallbackRms) : r.rawRms;
    const humming = ctx.active && !r.singing && (isCabooseDuo ? isChorusSec && rms > 0.015 : rms > 0.022);
    peakRms = Math.max(peakRms, rms);
    return { ...r, rms, humming };
  });
  if (ctx.active) {
    separateWagonRiders(rows);
    separateCastBlocking(rows);
  }
  const focusX = singerCount > 0 ? singerXSum / singerCount : undefined;
  const actors: Record<string, { x: number; y: number; z: number; yaw: number; clip: string }> = {};
  for (const row of rows) {
    const cueDir = ctx.active ? readActiveDirective(piece, row.voiceId, ctx.beat, row.singing) : undefined;
    const baseDir = row.h.id === "penny" ? (row.blk.directiveHint ?? cueDir) : (row.blk.moving || row.blk.action ? row.blk.directiveHint : cueDir);
    const directive = baseDir ?? (row.humming ? "sing" : undefined);
    const stepDt = !ctx.active || isPlaying ? dt : 0;
    const effRide = row.ride && row.wagon ? { ...row.ride, x: row.wagon.x, z: row.wagon.z, reachHorn: row.wagon.reachHorn, hornYaw: row.wagon.hornYaw } : row.ride;
    row.h.step(elapsed, stepDt, row.rms, row.singing || row.humming, ctx, directive, overrides[row.h.id], effRide, row.singing ? undefined : focusX, row.blk);
    const wp = actorPos.get(row.h.id) ?? new THREE.Vector3();
    row.h.group.updateMatrixWorld(true);
    row.h.group.getWorldPosition(wp);
    actorPos.set(row.h.id, wp);
    actorHeights.set(row.h.id, row.h.heightM * row.h.group.scale.y);
    const pose = row.h.getPoseState?.() ?? { yaw: 0, clip: "" };
    actors[row.h.id] = { x: r3(wp.x), y: r3(wp.y), z: r3(wp.z), yaw: r3(pose.yaw), clip: pose.clip };
  }
  return { peakRms, focusX, actors };
}

export interface CaptureTargetArgs {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly stage: TheatreStageHandle;
  readonly camRig: StageCameraRig;
  readonly refs: { current: StageHandlesRef };
  readonly actorPos: Map<string, THREE.Vector3>;
  readonly actorHeights: Map<string, number>;
  readonly castCount: number;
  readonly clipOverridesRef: { current: Readonly<Record<string, string>> };
  readonly resize: () => void;
  readonly setPaused: (paused: boolean) => void;
  readonly getPiece?: () => Piece;
}

function drawCompositeBlob(
  compRef: { current: HTMLCanvasElement | null },
  src: HTMLCanvasElement,
  balloons: readonly PlacedStageBalloon[],
  beat: number,
  mimeType: "image/png" | "image/jpeg",
  quality: number,
): Promise<Blob> {
  if (!compRef.current || compRef.current.width !== src.width || compRef.current.height !== src.height) {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    compRef.current = c;
  }
  const cctx = compRef.current.getContext("2d")!;
  cctx.clearRect(0, 0, src.width, src.height);
  cctx.drawImage(src, 0, 0);
  drawStageBalloonsOnCanvas(cctx, balloons, beat, src.height);
  return new Promise<Blob>((resolve, reject) => {
    compRef.current!.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Canvas toBlob returned null"))),
      mimeType,
      mimeType === "image/png" ? undefined : quality,
    );
  });
}

export function refreshActorWorldPositions(
  performers: readonly (StagePerformerEntry | undefined)[],
  actorPos: Map<string, THREE.Vector3>,
): void {
  for (const h of performers) {
    if (!h) continue;
    h.group.updateMatrixWorld(true);
    const wp = actorPos.get(h.id) ?? new THREE.Vector3();
    h.group.getWorldPosition(wp);
    actorPos.set(h.id, wp);
  }
}

export function buildStageCaptureTarget(args: CaptureTargetArgs): StageCaptureTarget {
  let lastBalloons: PlacedStageBalloon[] = [];
  let lastBeat = 0;
  const compRef = { current: null as HTMLCanvasElement | null };

  return {
    setPaused: args.setPaused,
    getPiece: args.getPiece,
    async waitReady() {
      const bg = args.refs.current.stage?.getActiveBg();
      if (bg?.ready) await bg.ready;
    },
    resetState() {
      args.camRig.reset();
      for (const p of args.refs.current.performers) p?.resetPose?.();
      lastBalloons = []; lastBeat = 0;
    },
    lockSize(width, height) {
      const prevPixelRatio = args.renderer.getPixelRatio();
      args.renderer.setPixelRatio(1);
      args.camera.aspect = width / height; args.camera.updateProjectionMatrix();
      args.renderer.setSize(width, height, false);
      return () => { args.renderer.setPixelRatio(prevPixelRatio); args.resize(); };
    },
    renderFrame(p): StageCaptureFrameResult {
      const ctx = readRideContext(p.piece, p.timeSec, true, p.dt, p.smoothRms);
      const stepRes = stepStageActors({
        piece: p.piece, refs: args.refs.current, castCount: args.castCount, elapsed: p.elapsedSec,
        dt: p.dt, timeSec: p.timeSec, isPlaying: p.isPlaying, ctx, overrides: args.clipOverridesRef.current,
        actorPos: args.actorPos, actorHeights: args.actorHeights, rmsByVoice: p.rmsByVoice, singingByVoice: p.singingByVoice,
      });
      const nextRms = p.smoothRms + (stepRes.peakRms - p.smoothRms) * Math.min(1, p.dt * 10);
      args.stage.tick(p.elapsedSec, nextRms, { ...ctx, rms: nextRms, focusX: stepRes.focusX });
      refreshActorWorldPositions(args.refs.current.performers, args.actorPos);
      const bg = args.stage.getActiveBg();
      const bgCue = bg?.getCameraCue?.(args.camera.aspect, args.camera.fov, args.castCount, ctx);
      args.camRig.update(args.camera, p.piece, args.actorPos, args.actorHeights, args.castCount, ctx, bgCue, p.isPlaying, Boolean(bg?.riderMount));
      args.renderer.render(args.scene, args.camera);
      lastBeat = ctx.beat;
      lastBalloons = projectStageBalloons({
        camera: args.camera, piece: p.piece, beat: ctx.beat, active: ctx.active,
        actorPos: args.actorPos, actorHeights: args.actorHeights,
        width: args.renderer.domElement.width, height: args.renderer.domElement.height,
      });
      _camFwd.set(0, 0, -1).applyQuaternion(args.camera.quaternion).multiplyScalar(6).add(args.camera.position);
      return {
        peakRms: stepRes.peakRms, actors: stepRes.actors,
        camera: { preset: args.camRig.getActivePreset(), pos: [r3(args.camera.position.x), r3(args.camera.position.y), r3(args.camera.position.z)], lookAt: [r3(_camFwd.x), r3(_camFwd.y), r3(_camFwd.z)], fov: Math.round(args.camera.fov * 100) / 100 },
      };
    },
    captureFrameBlob: (mimeType = "image/jpeg", quality = 0.92) =>
      drawCompositeBlob(compRef, args.renderer.domElement, lastBalloons, lastBeat, mimeType, quality),
    captureJpegBlob(quality = 0.92) {
      return this.captureFrameBlob("image/jpeg", quality);
    },
  };
}
