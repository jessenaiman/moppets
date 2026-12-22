import * as THREE from "three";
import { resolveCastAssets, type CastManifestEntry } from "./castAssetManifest.ts";
import { getMotionProfile, sampleProfileSway } from "./motionProfiles.ts";
import { clampDt, expLerp, stepSubSpring } from "./paperCraft.ts";
import { makePlaceholderCardTex, type StageTextureRegistry } from "./stageTextures.ts";

import type { RiderPose } from "./cardboardHorseBg.ts";

export interface PerformerHandle {
  readonly id: string;
  readonly group: THREE.Group;
  readonly baseZ: number;
  readonly baseX: number;
  readonly step: (timeSec: number, dt: number, rms: number, singing: boolean, ride?: RiderPose) => void;
  readonly setShadowTint: (hex: string) => void;
  readonly setRiding: (riding: boolean) => void;
  readonly dispose: () => void;
}

export interface StandeeSharedTextures {
  readonly contactShadow: THREE.Texture;
  readonly floorSpotlight: THREE.Texture;
  readonly lightBeam: THREE.Texture;
}

const STAND_HEIGHT = 1.6;
const BASE_WIDTH = 1.02;

function addEaselBase(group: THREE.Group, reg: StageTextureRegistry): THREE.Group {
  const easel = new THREE.Group();
  const base = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.58, 0.042, 0.24)),
    reg.track(new THREE.MeshStandardMaterial({ color: "#805e3e", roughness: 0.97, metalness: 0 })),
  );
  base.position.set(0, 0.021, -0.02); base.receiveShadow = true;
  const lip = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.52, 0.026, 0.055)),
    reg.track(new THREE.MeshStandardMaterial({ color: "#4a331f", roughness: 0.98, metalness: 0 })),
  );
  lip.position.set(0, 0.046, -0.015); lip.receiveShadow = true;
  easel.add(base, lip); group.add(easel);
  return easel;
}

function addFloorIndicators(
  group: THREE.Group,
  reg: StageTextureRegistry,
  shared: StandeeSharedTextures,
  accent: string,
): { shadow: THREE.Mesh; spot: THREE.Mesh; beam: THREE.Mesh; shadowMat: THREE.MeshBasicMaterial; spotMat: THREE.MeshBasicMaterial; beamMat: THREE.MeshBasicMaterial } {
  const shadowMat = reg.track(new THREE.MeshBasicMaterial({ map: shared.contactShadow, color: "#28150b", transparent: true, opacity: 0.68, depthWrite: false }));
  const shadow = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.06, 0.6)), shadowMat);
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(-0.08, 0.006, -0.05);

  const spotMat = reg.track(new THREE.MeshBasicMaterial({
    map: shared.floorSpotlight, color: accent, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const spot = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.36, 0.94)), spotMat);
  spot.rotation.x = -Math.PI / 2; spot.position.set(0, 0.011, 0.02);

  const beamMat = reg.track(new THREE.MeshBasicMaterial({
    map: shared.lightBeam, color: accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const beam = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.18, 0.72, 3.6, 24, 1, true)), beamMat);
  beam.position.set(0, 1.82, -0.06);
  group.add(shadow, spot, beam);
  return { shadow, spot, beam, shadowMat, spotMat, beamMat };
}

function setAtlasFrame(tex: THREE.Texture, frameIdx: number, cols: number, rows: number): void {
  const col = frameIdx % cols;
  const row = Math.floor(frameIdx / cols);
  tex.repeat.set(1 / cols, 1 / rows);
  tex.offset.set(col / cols, 1 - (row + 1) / rows);
}

interface CardRig {
  readonly bodyMesh: THREE.Mesh;
  readonly backMesh: THREE.Mesh;
  readonly bodyMat: THREE.MeshStandardMaterial;
  readonly backMat: THREE.MeshStandardMaterial;
  readonly idleTex: THREE.Texture;
  readonly singTex: THREE.Texture | null;
  readonly entry?: CastManifestEntry;
}

function applyStandeeAspect(bodyMesh: THREE.Mesh, backMesh: THREE.Mesh, ratio: number): void {
  const sx = Math.min(1.55, Math.max(0.58, ratio * (STAND_HEIGHT / BASE_WIDTH)));
  bodyMesh.scale.x = sx;
  backMesh.scale.x = sx;
}

function buildCardRig(
  id: string,
  accent: string,
  reg: StageTextureRegistry,
  manifestMap: ReadonlyMap<string, CastManifestEntry>,
): { pivot: THREE.Group; rig: CardRig } {
  const assets = resolveCastAssets(id, manifestMap);
  const entry = assets.manifest;
  const animated = entry?.status === "animated" && Boolean(entry.idleSheet && entry.singSheet);
  const bodyMesh = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(BASE_WIDTH, STAND_HEIGHT)));
  const backMesh = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(BASE_WIDTH, STAND_HEIGHT)));
  let idleTex: THREE.Texture, singTex: THREE.Texture | null = null;
  if (animated && entry?.idleSheet && entry.singSheet) {
    idleTex = reg.loadSpriteSheet(entry.idleSheet); singTex = reg.loadSpriteSheet(entry.singSheet);
    setAtlasFrame(idleTex, 0, entry.cols, entry.rows);
    setAtlasFrame(singTex, 0, entry.singCols ?? entry.cols, entry.singRows ?? entry.rows);
    applyStandeeAspect(bodyMesh, backMesh, entry.aspect ?? 1);
  } else {
    idleTex = assets.cutout
      ? reg.loadColor(assets.cutout, (t) => {
        const img = t.image as { width?: number; height?: number } | undefined;
        if (img?.width && img?.height) applyStandeeAspect(bodyMesh, backMesh, img.width / img.height);
      })
      : reg.track(makePlaceholderCardTex(id, accent));
  }
  const footDrop = animated && entry ? (1 - entry.anchorY) * STAND_HEIGHT : 0;
  const yCenter = STAND_HEIGHT / 2 - footDrop + 0.025;
  const bodyMat = reg.track(new THREE.MeshStandardMaterial({
    map: idleTex, color: "#cfc6b8", roughness: 0.98, metalness: 0, alphaTest: 0.36, transparent: false, side: THREE.DoubleSide,
  }));
  const backMat = reg.track(new THREE.MeshStandardMaterial({
    map: idleTex, color: "#6d5239", roughness: 1, metalness: 0, alphaTest: 0.38, transparent: false, side: THREE.DoubleSide,
  }));
  bodyMesh.material = bodyMat; bodyMesh.position.y = yCenter; bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
  // Back kraft thickness aligned strictly straight behind front (no sideways ghost silhouette).
  backMesh.material = backMat; backMesh.position.set(0, yCenter, -0.02); backMesh.castShadow = false; backMesh.receiveShadow = false;
  const pivot = new THREE.Group(); pivot.add(backMesh, bodyMesh);
  return { pivot, rig: { bodyMesh, backMesh, bodyMat, backMat, idleTex, singTex, entry: animated ? entry : undefined } };
}

export function createPerformerStandee(
  id: string,
  accent: string,
  mark: { baseX: number; baseZ: number },
  reg: StageTextureRegistry,
  shared: StandeeSharedTextures,
  manifestMap: ReadonlyMap<string, CastManifestEntry>,
): PerformerHandle {
  const group = new THREE.Group(); group.position.set(mark.baseX, 0, mark.baseZ);
  const { pivot, rig } = buildCardRig(id, accent, reg, manifestMap);
  const easel = addEaselBase(group, reg); group.add(pivot);
  const { beam, spot, shadow, shadowMat, spotMat, beamMat } = addFloorIndicators(group, reg, shared, accent);
  const profile = getMotionProfile(id);
  let bobY = 0, bobVel = 0, stepZ = 0, tilt = 0, animTime = profile.phaseBias;

  return {
    id, group, baseX: mark.baseX, baseZ: mark.baseZ,
    step(timeSec, rawDt, rms, singing, ride) {
      const dt = clampDt(rawDt);
      animTime += dt;
      if (rig.entry && rig.singTex) {
        const e = rig.entry;
        const tex = singing ? rig.singTex : rig.idleTex;
        const cols = singing ? (e.singCols ?? e.cols) : e.cols;
        const rows = singing ? (e.singRows ?? e.rows) : e.rows;
        const frameCount = singing ? (e.singFrameCount ?? e.frameCount) : e.frameCount;
        const fps = singing ? (e.singFps ?? e.fps) : (e.idleFps ?? 6);
        const aspect = singing ? (e.singAspect ?? e.aspect ?? 1) : (e.aspect ?? 1);
        const frameIdx = Math.floor(animTime * Math.max(1, fps)) % Math.max(1, frameCount);
        setAtlasFrame(tex, frameIdx, cols, rows);
        if (rig.bodyMat.map !== tex) {
          rig.bodyMat.map = tex; rig.backMat.map = tex;
          applyStandeeAspect(rig.bodyMesh, rig.backMesh, aspect);
        }
      }
      const targetY = singing ? Math.min(0.085, profile.hopFloor + rms * profile.hopScale) : 0;
      [bobY, bobVel] = stepSubSpring(bobY, bobVel, targetY, profile.stiffness, profile.damping, dt);
      stepZ += ((singing ? profile.stepZ : 0) - stepZ) * expLerp(8.5, dt);
      const sway = sampleProfileSway(profile, timeSec, mark.baseX, singing);
      tilt += (sway - tilt) * expLerp(9, dt);
      if (ride) {
        group.position.set(ride.x, ride.extraY, ride.z + (singing ? 0.14 : 0));
        group.scale.setScalar(ride.scale);
        pivot.position.y = Math.max(-0.008, bobY);
        pivot.rotation.z = tilt + ride.extraTilt;
      } else {
        group.position.set(mark.baseX, 0, mark.baseZ + stepZ);
        group.scale.setScalar(1);
        pivot.position.y = Math.max(-0.008, bobY);
        pivot.rotation.z = tilt;
      }
      spotMat.opacity = singing ? 0.34 + Math.min(0.38, rms * 0.45) : 0.12;
      beamMat.opacity = singing ? 0.09 + Math.min(0.14, rms * 0.16) : 0;
      rig.bodyMat.color.set(singing ? "#f2eade" : "#c8bfb2");
    },
    setShadowTint(hex) { shadowMat.color.set(hex); },
    setRiding(riding) { easel.visible = !riding; beam.visible = !riding; spot.visible = !riding; shadow.visible = !riding; },
    dispose() { /* Registry disposes all resources on unmount. */ },
  };
}
