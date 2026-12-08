/**
 * World 1: Canonical Single-Room Studio 404 2.5D Comic-Cardstock Pop-Up Soundstage (`TheaterWorld3D`).
 *
 * Combines `Studio404PapercraftSet3D` (Zones 01–05: bare gaffer-spiked deck, Law 9 walk-in boxFold
 * Stage-Left Control Booth + `ON AIR` + `D-140` 12-ch TRS/XLR patch bay, Upstage Centered Bare Oak
 * Drum Riser + 1990s CRT racks + Broadcast Mic, Stage-Right Caretaker Repair Workbench + Rolling AV
 * Cart, and synchronized `setFolded` / `F` Fold-Flat Blueprint Map) with overhead steel Fresnel truss
 * and volumetric beams.
 */
import * as THREE from "three";
import {
  Studio404PapercraftSet3D,
  type Studio404Occupancy,
  type Studio404RoomFoldMap,
} from "../papercraft/studio404PapercraftSet3D.ts";
import type { StageLightingMood } from "../stageDirectorStore.ts";
import {
  UNIT_CIRCLE_GEO,
  UNIT_CONE_BEAM_GEO,
  UNIT_CYLINDER_GEO,
  UNIT_PLANE_GEO,
} from "../stageGeometries.ts";
import { resolveStudioMicPosition, STUDIO_RISER_CENTER_Z, STUDIO_RISER_TOP_Y } from "../stageSurface.ts";
import { createVolumetricBeamMaterial, type VolumetricBeamMaterial } from "../stageTextures.ts";
import type { CinemaLightingPresetId } from "./cinemaLightingRig3D.ts";
import { clamp, type WorldMoodLightingCurve } from "./worldLightingAndMaterials.ts";

function buildOverheadTruss(
  steelMat: THREE.MeshStandardMaterial,
  lampMat: THREE.MeshStandardMaterial,
  lensMat: THREE.MeshBasicMaterial,
): THREE.Group {
  const truss = new THREE.Group();
  const dummy = new THREE.Object3D();

  // Instanced overhead steel bars (1 draw call instead of 2)
  const barsInst = new THREE.InstancedMesh(UNIT_CYLINDER_GEO, steelMat, 2);
  barsInst.name = "TheaterTrussBarsInstanced";
  [4.85, 5.15].forEach((ty, i) => {
    dummy.position.set(0, ty, -0.75);
    dummy.rotation.set(0, 0, Math.PI / 2);
    dummy.scale.set(0.036, 12.6, 0.036);
    dummy.updateMatrix();
    barsInst.setMatrixAt(i, dummy.matrix);
  });
  barsInst.instanceMatrix.needsUpdate = true;
  truss.add(barsInst);

  // Instanced Fresnel lamp cans + glowing lenses (2 draw calls instead of 30!)
  const fixtureXs = [-3.4, -1.75, 0, 1.75, 3.4];
  const cansInst = new THREE.InstancedMesh(UNIT_CYLINDER_GEO, lampMat, fixtureXs.length);
  const lensesInst = new THREE.InstancedMesh(UNIT_CIRCLE_GEO, lensMat, fixtureXs.length);
  cansInst.name = "TheaterTrussCansInstanced";
  lensesInst.name = "TheaterTrussLensesInstanced";
  const parentMat = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const finalMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();

  fixtureXs.forEach((fx, i) => {
    pos.set(fx, 4.62, -0.75);
    quat.setFromEuler(new THREE.Euler(0.62, 0, -fx * 0.07));
    scl.set(1, 1, 1);
    parentMat.compose(pos, quat, scl);

    localMat.compose(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
      new THREE.Vector3(0.145, 0.34, 0.145),
    );
    finalMat.multiplyMatrices(parentMat, localMat);
    cansInst.setMatrixAt(i, finalMat);

    localMat.compose(
      new THREE.Vector3(0, 0, 0.175),
      new THREE.Quaternion(),
      new THREE.Vector3(0.135, 0.135, 1),
    );
    finalMat.multiplyMatrices(parentMat, localMat);
    lensesInst.setMatrixAt(i, finalMat);
  });
  cansInst.instanceMatrix.needsUpdate = true;
  lensesInst.instanceMatrix.needsUpdate = true;
  truss.add(cansInst, lensesInst);
  return truss;
}

export class TheaterWorld3D {
  readonly group = new THREE.Group();
  readonly papercraftSet: Studio404PapercraftSet3D;
  private readonly trussGroup: THREE.Group;
  private readonly fresnelLeft: THREE.Mesh;
  private readonly fresnelRight: THREE.Mesh;
  private readonly fresnelLeftMat: VolumetricBeamMaterial;
  private readonly fresnelRightMat: VolumetricBeamMaterial;
  private readonly spotPool: THREE.Mesh | null = null;
  private readonly steelMat: THREE.MeshStandardMaterial;
  private readonly lampMat: THREE.MeshStandardMaterial;
  private readonly lensMat: THREE.MeshBasicMaterial;
  private folded = false;
  private occupancy: Studio404Occupancy = { x: 0, y: 0, z: 1.4 };

  constructor(_brassMat: THREE.MeshStandardMaterial, spotPoolTex: THREE.CanvasTexture | null) {
    this.papercraftSet = new Studio404PapercraftSet3D(STUDIO_RISER_CENTER_Z);
    // Keep the foreground auditorium aisle 100% clean (never mount PullTabRailRig)
    this.papercraftSet.pullTabRail.group.visible = false;
    this.group.add(this.papercraftSet.group);

    this.steelMat = new THREE.MeshStandardMaterial({ color: "#2d323b", metalness: 0.0, roughness: 1.0 });
    this.lampMat = new THREE.MeshStandardMaterial({ color: "#1c1f26", metalness: 0.0, roughness: 1.0 });
    this.lensMat = new THREE.MeshBasicMaterial({ color: "#ffe7b5", toneMapped: false });
    this.trussGroup = buildOverheadTruss(this.steelMat, this.lampMat, this.lensMat);
    this.group.add(this.trussGroup);

    this.fresnelLeftMat = createVolumetricBeamMaterial("#ffda96", 0.2);
    this.fresnelLeft = new THREE.Mesh(UNIT_CONE_BEAM_GEO, this.fresnelLeftMat);
    this.fresnelLeft.position.set(-2.05, 2.25, -0.75);
    this.fresnelLeft.rotation.set(0.18, 0, -0.34);
    this.fresnelLeft.scale.set(1.65, 5.4, 1.65);
    this.fresnelLeft.renderOrder = 32;
    this.group.add(this.fresnelLeft);

    this.fresnelRightMat = createVolumetricBeamMaterial("#ffd590", 0.17);
    this.fresnelRight = new THREE.Mesh(UNIT_CONE_BEAM_GEO, this.fresnelRightMat);
    this.fresnelRight.position.set(2.15, 2.22, -0.75);
    this.fresnelRight.rotation.set(0.18, 0, 0.34);
    this.fresnelRight.scale.set(1.55, 5.2, 1.55);
    this.fresnelRight.renderOrder = 32;
    this.group.add(this.fresnelRight);

    if (spotPoolTex) {
      this.spotPool = new THREE.Mesh(
        UNIT_PLANE_GEO,
        new THREE.MeshBasicMaterial({
          map: spotPoolTex,
          color: "#ffd28c",
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      this.spotPool.rotation.x = -Math.PI / 2;
      this.spotPool.position.set(0, 0.014, 0.2);
      this.spotPool.scale.set(3.6, 2.1, 1);
      this.spotPool.renderOrder = 42;
      this.group.add(this.spotPool);
    }
  }

  /** Synchronized Pop-Up Fold coordination with `Studio404FullMap3D`. */
  isFolded(): boolean {
    return this.folded || this.papercraftSet.isFolded();
  }

  setFolded(folded: boolean, immediate = false): void {
    this.folded = Boolean(folded);
    this.papercraftSet.setFolded(this.folded, immediate);
    this.trussGroup.visible = !this.folded;
    if (this.folded) {
      this.fresnelLeft.visible = false;
      this.fresnelRight.visible = false;
      if (this.spotPool) this.spotPool.visible = false;
    }
  }

  /** Hybrid indoor rooms (`true` = folded flat), driven by `Studio404FullMap3D` every frame. */
  setRoomsFolded(rooms: Studio404RoomFoldMap, immediate = false): void {
    this.papercraftSet.setRoomsFolded(rooms, immediate);
  }

  /** Leader position: hides the overhead truss on 2F and opens the B1 dollhouse cutaway. */
  setOccupancy(o: Studio404Occupancy): void {
    this.occupancy = o;
    this.papercraftSet.setOccupancy(o);
  }

  triggerPopUpFold(): boolean {
    this.setFolded(!this.isFolded());
    return this.isFolded();
  }

  update(params: {
    broadcastMic?: { x: number; z: number; scale: number };
    showRiser: boolean;
    riserWidth: number;
    riserTopY?: number;
    downstageCount?: number;
    leftmostActorX?: number;
    timeSec: number;
    beat?: number;
    voiceEnergy: number;
    lightingMood: Exclude<StageLightingMood, "auto">;
    lightingEnabled: boolean;
    beatPulse: number;
    actorX: number;
    actorY?: number;
    actorZ: number;
    mood: WorldMoodLightingCurve;
    songTitle?: string;
    sectionName?: string;
    foldFlat?: boolean;
    cinemaPreset?: CinemaLightingPresetId;
    showHootCinemaBackdrop?: boolean;
  }): void {
    const {
      showRiser,
      riserWidth,
      riserTopY,
      downstageCount,
      leftmostActorX,
      voiceEnergy,
      lightingEnabled,
      beatPulse,
      actorX,
      actorZ,
      mood,
      foldFlat = false,
    } = params;

    const effectiveFold = Boolean(foldFlat) || this.folded;

    const wideEnsemble = (downstageCount ?? 1) >= 4 || (showRiser && riserWidth >= 4.4);
    const micPos =
      params.broadcastMic ??
      resolveStudioMicPosition({
        showRiser,
        riserWidth,
        downstageCount: downstageCount ?? 1,
        leftmostActorX: leftmostActorX ?? (wideEnsemble ? -1.9 : -1.4),
      });

    this.papercraftSet.update({
      showRiser,
      riserWidth,
      riserTopY: riserTopY ?? STUDIO_RISER_TOP_Y,
      micX: micPos.x,
      micZ: micPos.z,
      micScale: params.broadcastMic?.scale ?? 1,
      leadActorX: actorX,
      actorY: params.actorY,
      foldFlat: effectiveFold,
      timeSec: params.timeSec,
      beat: params.beat,
      voiceEnergy,
      beatPulse,
      songTitle: params.songTitle,
      sectionName: params.sectionName,
      showHootCinemaBackdrop: params.showHootCinemaBackdrop,
    });

    const isBlackoutHold = params.cinemaPreset === "blackout-hold";
    const isNightStage = params.cinemaPreset === "night-stage";
    const beamScale = isBlackoutHold ? 0 : isNightStage ? 0.35 : 1;

    // Overhead truss bars (`y ~ 4.85 / 5.15`) never slice across the actor's face on the 2F Club 404 / Catwalk
    const on2F = this.occupancy.y > 1.4;
    this.trussGroup.visible = !effectiveFold && !on2F;
    this.fresnelLeft.visible = lightingEnabled && !effectiveFold && !isBlackoutHold;
    this.fresnelLeft.scale.set(1.65 * beatPulse, 5.4, 1.65 * beatPulse);
    (this.fresnelLeftMat.uniforms.uColor.value as THREE.Color).set(mood.spotHex);
    this.fresnelLeftMat.uniforms.uOpacity.value = mood.beam * beamScale;

    this.fresnelRight.visible = lightingEnabled && !effectiveFold && !isBlackoutHold;
    this.fresnelRight.scale.set(1.55 * beatPulse, 5.2, 1.55 * beatPulse);
    (this.fresnelRightMat.uniforms.uColor.value as THREE.Color).set(mood.spotHex);
    this.fresnelRightMat.uniforms.uOpacity.value = mood.beam * 0.85 * beamScale;

    if (this.spotPool) {
      this.spotPool.visible = lightingEnabled && !effectiveFold && !isBlackoutHold;
      this.spotPool.position.set(actorX * 0.92, 0.014, actorZ);
      this.spotPool.scale.set(3.4 * beatPulse * mood.spotScale, 2.0 * beatPulse * mood.spotScale, 1);
      const sm = this.spotPool.material as THREE.MeshBasicMaterial;
      sm.color.set(mood.spotHex);
      sm.opacity = (0.38 + voiceEnergy * 0.14) * clamp(mood.spot, 0.6, 1.35) * beamScale;
    }
  }

  dispose(): void {
    this.papercraftSet.dispose();
    this.steelMat.dispose();
    this.lampMat.dispose();
    this.lensMat.dispose();
    this.fresnelLeftMat.dispose();
    this.fresnelRightMat.dispose();
    if (this.spotPool) (this.spotPool.material as THREE.Material).dispose();
  }
}
