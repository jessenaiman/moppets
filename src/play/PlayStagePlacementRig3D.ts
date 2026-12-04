/**
 * Diegetic 3D Portable Stage Placement Preview & Bookmarked Stage Rig (`S-28` / `D-17`).
 *
 * Renders on pure WebGPU + `three/tsl` (`MeshBasicNodeMaterial`):
 *  - Live gaffer-tape floor ring + audience/camera direction arrow (valid emerald vs blocked amber)
 *  - Diegetic camera lens tripod / frustum marker previewing Wide / Medium / Close framing
 *  - Computed collision-free actor blocking mark pucks during preview & active performances
 *  - Bookmarked stage perimeter rings on the current map location + warm tungsten stage key light
 *  - Clean `disposeObject3DHierarchy()` GPU cleanup whenever stages are struck or unmounted
 */
import * as THREE from "three";
import { color, float, mix, sin, uniform, uv } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import { disposeObject3DHierarchy } from "../stage/webgpu/gpuTelemetry.ts";
import { computeStageFormationMarks } from "./playFormationPlanner.ts";
import { resolveStageShotEnvelope } from "./playStagePresets.ts";
import type { PlayStudioState } from "./playStudioTypes.ts";

export class PlayStagePlacementRig3D {
  readonly group = new THREE.Group();
  private readonly previewGroup = new THREE.Group();
  private readonly previewRingMat: MeshBasicNodeMaterial;
  private readonly uValid = uniform(1.0);
  private readonly uPulse = uniform(0.84);
  private readonly previewArrowMesh: THREE.Mesh;
  private readonly cameraMarkerGroup = new THREE.Group();
  private readonly markMeshes: THREE.Mesh[] = [];
  private readonly activeRingGroup = new THREE.Group();
  private readonly activeRingMat: MeshBasicNodeMaterial;
  private readonly uActivePulse = uniform(0.72);
  private readonly stageKeyLight: THREE.PointLight;
  private readonly stageRimLight: THREE.PointLight;
  private readonly bookmarkRingsGroup = new THREE.Group();
  private readonly sharedBookmarkRingGeo: THREE.RingGeometry;
  private readonly sharedBookmarkMat: MeshBasicNodeMaterial;
  private lastBookmarkSig = "";

  constructor() {
    this.group.name = "PlayStagePlacementRig3D";

    // TSL dashed/pulsed gaffer ring material switching valid emerald (#6bff9c) vs blocked amber (#ff9b42)
    this.previewRingMat = new MeshBasicNodeMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const validCol = color(0x6bff9c);
    const invalidCol = color(0xff9b42);
    const gafferDash = sin(uv().x.mul(float(Math.PI * 24))).mul(0.14).add(0.86);
    this.previewRingMat.colorNode = mix(invalidCol, validCol, this.uValid);
    this.previewRingMat.opacityNode = this.uPulse.mul(gafferDash);

    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 56);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMesh = new THREE.Mesh(ringGeo, this.previewRingMat);
    ringMesh.name = "PreviewStageGafferRing";
    this.previewGroup.add(ringMesh);

    const innerGeo = new THREE.RingGeometry(0.46, 0.49, 40);
    innerGeo.rotateX(-Math.PI * 0.5);
    const innerMesh = new THREE.Mesh(innerGeo, this.previewRingMat);
    this.previewGroup.add(innerMesh);

    const arrowGeo = new THREE.ConeGeometry(0.18, 0.48, 14);
    arrowGeo.rotateX(Math.PI * 0.5);
    this.previewArrowMesh = new THREE.Mesh(arrowGeo, this.previewRingMat);
    this.previewGroup.add(this.previewArrowMesh);

    // Diegetic Camera Frustum / Lens Marker showing exact Wide/Medium/Close camera eye
    const camConeGeo = new THREE.ConeGeometry(0.22, 0.42, 4);
    camConeGeo.rotateY(Math.PI * 0.25);
    camConeGeo.rotateX(-Math.PI * 0.5);
    const camMat = new MeshBasicNodeMaterial({
      transparent: true,
      wireframe: true,
      depthWrite: false,
      toneMapped: false,
    });
    camMat.colorNode = color(0x62f7ff);
    camMat.opacityNode = float(0.82);
    const camCone = new THREE.Mesh(camConeGeo, camMat);
    this.cameraMarkerGroup.add(camCone);
    this.cameraMarkerGroup.visible = false;
    this.group.add(this.cameraMarkerGroup);

    const discGeo = new THREE.RingGeometry(0.14, 0.24, 24);
    discGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(discGeo, this.previewRingMat);
      m.visible = false;
      this.markMeshes.push(m);
      this.group.add(m);
    }

    this.previewGroup.visible = false;
    this.group.add(this.previewGroup);

    // Active confirmed stage gaffer ring + Studio 404 portable key/rim lighting
    this.activeRingMat = new MeshBasicNodeMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.activeRingMat.colorNode = color(0xffcf7d);
    this.activeRingMat.opacityNode = this.uActivePulse;

    const activeMesh = new THREE.Mesh(ringGeo.clone(), this.activeRingMat);
    this.activeRingGroup.add(activeMesh);

    this.stageKeyLight = new THREE.PointLight(0xffdca0, 2.2, 11.5, 1.6);
    this.stageKeyLight.position.set(0, 2.8, 1.4);
    this.activeRingGroup.add(this.stageKeyLight);

    this.stageRimLight = new THREE.PointLight(0x62f7ff, 0.95, 9.0, 1.8);
    this.stageRimLight.position.set(-1.2, 2.1, -1.3);
    this.activeRingGroup.add(this.stageRimLight);

    this.activeRingGroup.visible = false;
    this.group.add(this.activeRingGroup);

    this.bookmarkRingsGroup.name = "SavedStageBookmarksGroup";
    this.group.add(this.bookmarkRingsGroup);

    this.sharedBookmarkRingGeo = new THREE.RingGeometry(0.95, 1.0, 40);
    this.sharedBookmarkRingGeo.rotateX(-Math.PI * 0.5);
    this.sharedBookmarkMat = new MeshBasicNodeMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.sharedBookmarkMat.colorNode = color(0xd9a75c);
    this.sharedBookmarkMat.opacityNode = float(0.42);
  }

  private syncLocationBookmarks(state: PlayStudioState): void {
    const locStages = state.savedStages.filter((s) => s.locationId === state.locationId && s.id !== state.activeStageId);
    const sig = `${state.locationId}:${locStages.map((s) => `${s.id}@${s.centerX},${s.centerZ},${s.radius}`).join("|")}`;
    if (sig === this.lastBookmarkSig) return;
    this.lastBookmarkSig = sig;

    this.bookmarkRingsGroup.clear();
    if (locStages.length === 0) return;

    for (const stg of locStages) {
      const m = new THREE.Mesh(this.sharedBookmarkRingGeo, this.sharedBookmarkMat);
      m.position.set(stg.centerX, stg.centerY + 0.016, stg.centerZ);
      m.scale.set(stg.radius, 1, stg.radius);
      this.bookmarkRingsGroup.add(m);
    }
  }

  update(state: PlayStudioState, floorY: number, timeSec: number): void {
    this.syncLocationBookmarks(state);

    const draft = state.placementDraft;
    const active = state.activeStageId
      ? state.savedStages.find((s) => s.id === state.activeStageId && s.locationId === state.locationId) ?? null
      : null;

    if (state.phase === "PlacePerformanceArea" && draft) {
      const ground = resolveMapWalkPosition(state.locationId, draft.centerX, draft.centerZ);
      const y = ground.y;
      this.previewGroup.visible = true;
      this.previewGroup.position.set(draft.centerX, y + 0.024, draft.centerZ);
      this.previewGroup.scale.set(draft.radius, 1, draft.radius);
      this.uValid.value = draft.valid ? 1.0 : 0.0;
      this.uPulse.value = 0.72 + 0.18 * Math.sin(timeSec * 4.5);

      this.previewArrowMesh.position.set(
        Math.sin(draft.facingYaw) * 1.08,
        0.04,
        Math.cos(draft.facingYaw) * 1.08,
      );
      this.previewArrowMesh.rotation.set(0, draft.facingYaw, 0);
      this.previewArrowMesh.scale.setScalar(1 / Math.max(0.8, draft.radius));

      const env = resolveStageShotEnvelope(draft.shotPreset, draft.radius);
      this.cameraMarkerGroup.visible = draft.valid;
      this.cameraMarkerGroup.position.set(
        draft.centerX + Math.sin(draft.facingYaw) * env.dist * 0.72,
        y + env.eyeOffsetY * 0.72,
        draft.centerZ + Math.cos(draft.facingYaw) * env.dist * 0.72,
      );
      this.cameraMarkerGroup.lookAt(draft.centerX, y + env.lookOffsetY, draft.centerZ);

      const previewMarks = draft.valid
        ? computeStageFormationMarks({
            locationId: state.locationId,
            actorIds: state.actors.map((a) => a.castId),
            centerX: draft.centerX,
            centerZ: draft.centerZ,
            facingYaw: draft.facingYaw,
            radius: draft.radius,
            formationKind: draft.formationKind,
          })
        : [];

      for (let i = 0; i < this.markMeshes.length; i++) {
        const mesh = this.markMeshes[i]!;
        const mk = previewMarks[i];
        if (mk) {
          const mkGround = resolveMapWalkPosition(state.locationId, mk.x, mk.z);
          mesh.visible = true;
          mesh.position.set(mk.x, mkGround.y + 0.026, mk.z);
        } else {
          mesh.visible = false;
        }
      }
    } else {
      this.previewGroup.visible = false;
      this.cameraMarkerGroup.visible = false;
      if (active) {
        this.uValid.value = 1.0;
        this.uPulse.value = 0.56;
        for (let i = 0; i < this.markMeshes.length; i++) {
          const mesh = this.markMeshes[i]!;
          const mk = active.actorMarks[i];
          if (mk) {
            const mkGround = resolveMapWalkPosition(state.locationId, mk.x, mk.z);
            mesh.visible = true;
            mesh.position.set(mk.x, mkGround.y + 0.022, mk.z);
          } else {
            mesh.visible = false;
          }
        }
      } else {
        for (const m of this.markMeshes) m.visible = false;
      }
    }

    if (active) {
      const y = active.centerY || floorY;
      this.activeRingGroup.visible = true;
      this.activeRingGroup.position.set(active.centerX, y + 0.02, active.centerZ);
      this.activeRingGroup.scale.set(active.radius, 1, active.radius);
      this.uActivePulse.value = 0.58 + 0.14 * Math.sin(timeSec * 2.4);
      this.stageKeyLight.position.set(
        Math.sin(active.facingYaw) * 0.9,
        2.8 / Math.max(0.8, active.radius),
        Math.cos(active.facingYaw) * 0.9,
      );
    } else {
      this.activeRingGroup.visible = false;
    }
  }

  dispose(): void {
    this.bookmarkRingsGroup.clear();
    this.sharedBookmarkRingGeo.dispose();
    this.sharedBookmarkMat.dispose();
    disposeObject3DHierarchy(this.group);
  }
}
