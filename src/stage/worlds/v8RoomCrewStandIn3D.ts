/**
 * Studio 404 v8-rooms non-Z01 crew stand-ins across `papercraft`, `procedural-3d`, and `blender-glb` (`<180 LOC`).
 * Respects `1x`/`2.5x` DU scaling, skips `-3d.glb` fetches when `hasGlb === false`, and hides `activeSongCastIds`.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { getCastCharacter } from "../../choir/castManifest.ts";
import type { PlayerRigMode } from "../../play/playStudioTypes.ts";
import { clamp } from "../actors/actorShared.ts";
import { PapercraftPerformer3D } from "../papercraft/papercraftPerformer3D.ts";
import { getProceduralCharacter } from "../proceduralRegistry.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { computeCanonDuScale } from "./v8HouseBandStandIn3D.ts";
import { V8_ROOM_CREW_STATIONS, type V8RoomCrewStationSpec } from "./v8RoomCrewStations.ts";
import { disposeObjectResources, loadShadowedGlb } from "./v8RoomMaterialAndInk.ts";
import { getStudio404V8RoomSpec } from "./v8RoomRegistry.ts";

interface CrewStandIn3D {
  readonly spec: V8RoomCrewStationSpec; readonly anchor: THREE.Group; readonly model: THREE.Group;
  readonly rawH: number; readonly rawMinY: number; readonly rawCx: number; readonly rawCz: number;
  readonly mixer?: THREE.AnimationMixer; readonly actions?: ReadonlyMap<string, THREE.AnimationAction>; baseOffsetY: number;
}

interface CrewStepCtx {
  readonly worldId: StageWorldId; readonly rigMode: PlayerRigMode; readonly scaleMode: "1x" | "2.5x";
  readonly modeChanged: boolean; readonly timeSec: number; readonly dt: number; readonly energy: number; readonly foldFlat: boolean;
}

type CrewTier = "none" | "proc" | "glb" | "paper";

function resolveCrewTier(visible: boolean, rigMode: PlayerRigMode, spec: V8RoomCrewStationSpec): CrewTier {
  if (!visible) return "none";
  const hasProc = Boolean(getProceduralCharacter(spec.id));
  if (rigMode === "procedural-3d" && hasProc) return "proc";
  if (rigMode === "blender-glb" && !spec.hasGlb && hasProc) return "proc";
  if (rigMode !== "papercraft" && spec.hasGlb) return "glb";
  return "paper";
}

export class V8RoomCrewStandIn3D {
  readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly glbItems = new Map<string, CrewStandIn3D>();
  private readonly procItems = new Map<string, CrewStandIn3D>();
  private readonly paperItems = new Map<string, PapercraftPerformer3D>();
  private readonly glbRequested = new Set<string>();
  private lastScaleMode: "1x" | "2.5x" = "2.5x";
  private lastTimeSec = -1;
  private disposed = false;

  constructor(parent: THREE.Group) {
    this.group.name = "V8RoomCrewStandIn3D";
    this.group.visible = false;
    parent.add(this.group);
  }

  private mount3d(target: Map<string, CrewStandIn3D>, spec: V8RoomCrewStationSpec, model: THREE.Group, box: THREE.Box3, withMixer: boolean): void {
    const anchor = Object.assign(new THREE.Group(), { name: `${withMixer ? "CrewProc" : "CrewGlb"}_${spec.id}` });
    anchor.rotation.y = spec.yaw;
    anchor.add(model);
    this.group.add(anchor);
    let mixer: THREE.AnimationMixer | undefined;
    let actions: Map<string, THREE.AnimationAction> | undefined;
    if (withMixer && model.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      actions = new Map();
      for (const clip of model.animations) {
        actions.set(clip.name.trim().toLowerCase(), mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity));
      }
      (actions.get("idle") ?? actions.values().next().value)?.play();
    }
    const entry: CrewStandIn3D = {
      spec, anchor, model, mixer, actions, baseOffsetY: 0,
      rawH: Math.max(0.01, box.max.y - box.min.y), rawMinY: box.min.y,
      rawCx: (box.min.x + box.max.x) * 0.5, rawCz: (box.min.z + box.max.z) * 0.5,
    };
    this.applyScale(entry, this.lastScaleMode);
    target.set(spec.id, entry);
  }

  private applyScale(entry: CrewStandIn3D, mode: "1x" | "2.5x"): void {
    const s = computeCanonDuScale(entry.spec.heightDu, entry.rawH, mode);
    const [px, py, pz] = entry.spec.pos;
    entry.anchor.position.set(px, py, pz);
    entry.model.scale.setScalar(s);
    entry.baseOffsetY = -entry.rawMinY * s;
    entry.model.position.set(-entry.rawCx * s, entry.baseOffsetY, -entry.rawCz * s);
  }

  private ensureTierAsset(spec: V8RoomCrewStationSpec, tier: CrewTier): void {
    if (tier === "proc" && !this.procItems.has(spec.id)) {
      const model = getProceduralCharacter(spec.id)?.createModel();
      if (model) {
        model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.receiveShadow = true; } });
        model.updateMatrixWorld(true);
        this.mount3d(this.procItems, spec, model, new THREE.Box3().setFromObject(model), true);
      }
    } else if (tier === "glb" && spec.hasGlb && !this.glbRequested.has(spec.id)) {
      this.glbRequested.add(spec.id);
      void loadShadowedGlb(`/cast/${spec.id}/${spec.id}-3d.glb`, this.loader, () => this.disposed, (m, box) => this.mount3d(this.glbItems, spec, m, box, false));
    } else if (tier === "paper" && !this.paperItems.has(spec.id)) {
      const manifest = getCastCharacter(spec.id);
      const perf = new PapercraftPerformer3D(
        spec.id, manifest?.displayName ?? spec.id, manifest?.color ?? "#d9a75c",
        this.paperItems.size, manifest?.bibleAudit?.bibleHeroUrl ?? `/cast/${spec.id}/cardboard-cutout.webp`,
      );
      this.paperItems.set(spec.id, perf);
      this.group.add(perf.group);
    }
  }

  private step3d(entry: CrewStandIn3D, visible: boolean, ctx: CrewStepCtx): void {
    if (ctx.modeChanged) this.applyScale(entry, ctx.scaleMode);
    entry.anchor.visible = visible;
    if (!visible) return;
    const bobAmp = (ctx.scaleMode === "1x" ? 0.006 : 0.013) * (0.5 + ctx.energy * 0.7);
    entry.anchor.rotation.z = Math.sin(ctx.timeSec * 1.9 + entry.spec.phase) * 0.02;
    entry.model.position.y = entry.baseOffsetY + Math.max(0, Math.sin(ctx.timeSec * 3.8 + entry.spec.phase)) * bobAmp;
    const singing = ctx.energy > 0.14;
    const clipName = singing ? "sing" : "idle";
    if (entry.mixer && entry.actions) {
      const next = entry.actions.get(clipName) ?? entry.actions.get("idle") ?? entry.actions.values().next().value;
      for (const a of entry.actions.values()) a.setEffectiveWeight(a === next ? 1 : 0);
      next?.play();
      entry.mixer.update(ctx.dt);
    }
    const onFrame = entry.model.userData.onProceduralFrame as ((inp: Record<string, unknown>) => void) | undefined;
    onFrame?.({ singing, performing: singing, level: ctx.energy, mouthOpen: singing && Math.sin(ctx.timeSec * 10 + entry.spec.phase) > 0, beat: ctx.timeSec * 1.9, timeSec: ctx.timeSec, actionClip: clipName });
  }

  private stepPaper(perf: PapercraftPerformer3D, spec: V8RoomCrewStationSpec, idx: number, ctx: CrewStepCtx): void {
    const manifest = getCastCharacter(spec.id);
    const unit100M = ctx.scaleMode === "1x" ? 0.254 : 0.635;
    const singing = ctx.energy > 0.14;
    const [x, y, z] = spec.pos;
    perf.update({
      key: `crew-${spec.id}`, castId: spec.id, manifest, accentColor: manifest?.color ?? "#d9a75c",
      cel: { atlasUrl: manifest?.portraitUrl ?? "", cols: 1, rows: 1, frame: 0, action: singing ? "sing" : "idle", source: "pin-atlas", anchorY: 1 },
      worldId: ctx.worldId, x, y, z, floorY: y, worldHeight: (spec.heightDu / 100) * unit100M,
      facing: 0, rotY: spec.yaw, allowFullYaw: true, squashX: 1, stretchY: 1, leanRad: 0,
      timeSec: ctx.timeSec, beat: ctx.timeSec * 1.9, performing: singing, singing, level: clamp(0.15 + ctx.energy * 0.85, 0, 1),
      mouthOpen: singing && Math.sin(ctx.timeSec * 10 + spec.phase) > 0, gagActive: false, phaseIndex: idx,
      actionClip: singing ? "sing" : "idle", rigPreference: "papercraft", popupActive: true, foldFlat: ctx.foldFlat, foldLayer: idx,
    });
  }

  private syncStation(spec: V8RoomCrewStationSpec, idx: number, visible: boolean, ctx: CrewStepCtx): void {
    const tier = resolveCrewTier(visible, ctx.rigMode, spec);
    if (tier !== "none") this.ensureTierAsset(spec, tier);
    const proc = this.procItems.get(spec.id);
    const glb = this.glbItems.get(spec.id);
    const paper = this.paperItems.get(spec.id);
    if (proc) this.step3d(proc, tier === "proc", ctx);
    if (glb) this.step3d(glb, tier === "glb", ctx);
    if (paper) {
      paper.group.visible = tier === "paper" || (tier === "glb" && !glb);
      if (paper.group.visible) this.stepPaper(paper, spec, idx, ctx);
    }
  }

  update(worldId: StageWorldId, scaleMode: "1x" | "2.5x", activeSongCastIds: readonly string[], timeSec: number, energy: number, rigMode: PlayerRigMode = "papercraft", foldFlat = false): void {
    if (this.disposed) return;
    const roomSpec = getStudio404V8RoomSpec(worldId);
    const activeGlbs = roomSpec ? new Set([roomSpec.primaryGlb, ...roomSpec.neighborGlbs]) : null;
    this.group.visible = Boolean(activeGlbs);
    if (!activeGlbs) return;
    const rawDt = this.lastTimeSec >= 0 ? timeSec - this.lastTimeSec : 1 / 60;
    const dt = rawDt <= 0 || rawDt > 0.5 ? 1 / 60 : rawDt;
    this.lastTimeSec = timeSec;
    const ctx: CrewStepCtx = { worldId, rigMode, scaleMode, modeChanged: this.lastScaleMode !== scaleMode, timeSec, dt, energy, foldFlat };
    this.lastScaleMode = scaleMode;
    const activeSet = new Set(activeSongCastIds.map((id) => id.toLowerCase()));
    for (let idx = 0; idx < V8_ROOM_CREW_STATIONS.length; idx++) {
      const spec = V8_ROOM_CREW_STATIONS[idx];
      const glb = getStudio404V8RoomSpec(spec.worldId)?.primaryGlb ?? "";
      this.syncStation(spec, idx, activeGlbs.has(glb) && !activeSet.has(spec.id), ctx);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of [...this.glbItems.values(), ...this.procItems.values()]) {
      entry.mixer?.stopAllAction();
      disposeObjectResources(entry.anchor);
    }
    for (const perf of this.paperItems.values()) {
      perf.dispose();
      perf.group.removeFromParent();
    }
    this.glbItems.clear();
    this.procItems.clear();
    this.paperItems.clear();
    this.group.removeFromParent();
  }
}
