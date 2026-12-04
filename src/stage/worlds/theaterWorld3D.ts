/**
 * World 1: Canonical Single-Room Studio 404 2.5D Comic-Cardstock Pop-Up Soundstage (`TheaterWorld3D`).
 *
 * Combines `Studio404PapercraftSet3D` (Zones 01–05: bare gaffer-spiked deck + `PullTabRailRig`,
 * Stage-Left `GateFoldRig` Control Booth + `ON AIR` + `D-140` 12-ch TRS/XLR patch bay, Upstage
 * Centered Bare Oak Drum Riser + 1990s CRT racks + Broadcast Mic, Stage-Right Caretaker Repair
 * Workbench + Rolling AV Cart, and `F` Fold-Flat Blueprint Map) with overhead steel Fresnel truss
 * and volumetric beams.
 */
import * as THREE from "three";
import { Studio404PapercraftSet3D } from "../papercraft/studio404PapercraftSet3D.ts";
import type { StageLightingMood } from "../stageDirectorStore.ts";
import {
  UNIT_BOX_GEO,
  UNIT_CIRCLE_GEO,
  UNIT_CONE_BEAM_GEO,
  UNIT_CYLINDER_GEO,
  UNIT_PLANE_GEO,
} from "../stageGeometries.ts";
import { resolveStudioMicPosition, STUDIO_RISER_CENTER_Z, STUDIO_RISER_TOP_Y } from "../stageSurface.ts";
import { createVolumetricBeamMaterial, type VolumetricBeamMaterial } from "../stageTextures.ts";
import { clamp, type WorldMoodLightingCurve } from "./worldLightingAndMaterials.ts";

function buildOverheadTruss(
  steelMat: THREE.MeshStandardMaterial,
  lampMat: THREE.MeshStandardMaterial,
  lensMat: THREE.MeshBasicMaterial,
): THREE.Group {
  const truss = new THREE.Group();
  for (const tz of [4.85, 5.15]) {
    const bar = new THREE.Mesh(UNIT_CYLINDER_GEO, steelMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, tz, -0.75);
    bar.scale.set(0.036, 12.6, 0.036);
    truss.add(bar);
  }
  for (const fx of [-3.4, -1.75, 0, 1.75, 3.4]) {
    const fixture = new THREE.Group();
    fixture.position.set(fx, 4.62, -0.75);
    fixture.rotation.x = 0.62;
    fixture.rotation.z = -fx * 0.07;

    const can = new THREE.Mesh(UNIT_CYLINDER_GEO, lampMat);
    can.rotation.x = Math.PI / 2;
    can.scale.set(0.145, 0.34, 0.145);
    fixture.add(can);

    const lens = new THREE.Mesh(UNIT_CIRCLE_GEO, lensMat);
    lens.position.set(0, 0, 0.175);
    lens.scale.set(0.135, 0.135, 1);
    fixture.add(lens);

    for (const [bx, by, bz, brot] of [
      [0, 0.15, 0.22, 0],
      [0, -0.15, 0.22, 0],
      [-0.15, 0, 0.22, Math.PI / 2],
      [0.15, 0, 0.22, Math.PI / 2],
    ] as const) {
      const flap = new THREE.Mesh(UNIT_BOX_GEO, lampMat);
      flap.position.set(bx, by, bz);
      flap.rotation.z = brot;
      flap.scale.set(0.24, 0.09, 0.014);
      fixture.add(flap);
    }
    truss.add(fixture);
  }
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

  constructor(_brassMat: THREE.MeshStandardMaterial, spotPoolTex: THREE.CanvasTexture | null) {
    this.papercraftSet = new Studio404PapercraftSet3D(STUDIO_RISER_CENTER_Z);
    this.group.add(this.papercraftSet.group);

    this.steelMat = new THREE.MeshStandardMaterial({ color: "#2d323b", metalness: 0.78, roughness: 0.34 });
    this.lampMat = new THREE.MeshStandardMaterial({ color: "#16181e", metalness: 0.65, roughness: 0.38 });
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

  update(params: {
    broadcastMic?: { x: number; z: number; scale: number };
    showRiser: boolean;
    riserWidth: number;
    riserTopY?: number;
    downstageCount?: number;
    leftmostActorX?: number;
    timeSec: number;
    voiceEnergy: number;
    lightingMood: Exclude<StageLightingMood, "auto">;
    lightingEnabled: boolean;
    beatPulse: number;
    actorX: number;
    actorZ: number;
    mood: WorldMoodLightingCurve;
    foldFlat?: boolean;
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
      foldFlat,
      timeSec: params.timeSec,
      voiceEnergy,
      beatPulse,
    });

    this.trussGroup.visible = !foldFlat;
    this.fresnelLeft.visible = lightingEnabled && !foldFlat;
    this.fresnelLeft.scale.set(1.65 * beatPulse, 5.4, 1.65 * beatPulse);
    (this.fresnelLeftMat.uniforms.uColor.value as THREE.Color).set(mood.spotHex);
    this.fresnelLeftMat.uniforms.uOpacity.value = mood.beam;

    this.fresnelRight.visible = lightingEnabled && !foldFlat;
    this.fresnelRight.scale.set(1.55 * beatPulse, 5.2, 1.55 * beatPulse);
    (this.fresnelRightMat.uniforms.uColor.value as THREE.Color).set(mood.spotHex);
    this.fresnelRightMat.uniforms.uOpacity.value = mood.beam * 0.85;

    if (this.spotPool) {
      this.spotPool.visible = lightingEnabled && !foldFlat;
      this.spotPool.position.set(actorX * 0.92, 0.014, actorZ);
      this.spotPool.scale.set(3.4 * beatPulse * mood.spotScale, 2.0 * beatPulse * mood.spotScale, 1);
      const sm = this.spotPool.material as THREE.MeshBasicMaterial;
      sm.color.set(mood.spotHex);
      sm.opacity = (0.38 + voiceEnergy * 0.14) * clamp(mood.spot, 0.6, 1.35);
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
