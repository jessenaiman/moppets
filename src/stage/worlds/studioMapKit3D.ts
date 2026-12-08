/**
 * Modular 3D Studio Map Kit (`S-25` / `D-14` / `D-15`).
 *
 * Follows `threejs-procedural-architecture`, `threejs-atmosphere-aerial-perspective`,
 * and modern Three.js `r186`–`r188` WebGPU architecture:
 *  - Separates declarative architectural planning (`planMapLocationKit`) from triangle emission.
 *  - Groups static soundstage perimeter curbing, doorway threshold arches, and gaffer lane bollards
 *    into a GPU-resident `BundleGroup` + `BatchedMesh` + `InstancedMesh` (ready for `MeshletDrawingPipeline`).
 *  - Mounts WebGPU `LightProbeGrid` local irradiance volume (zero deprecated `THREE.LightProbe`)
 *    and supports optional native 3D Gaussian Splatting (`GaussianSplat` / `SPZLoader`).
 *  - Renders interactive 3D corridor/map-beacon portals and open stage-zone floor guides during `?play` scouting.
 */
import * as THREE from "three";
import { BundleGroup, type WebGPURenderer } from "three/webgpu";
import {
  getMapLocation,
  type MapLocationSpec,
  type MapOpenStageZone,
  type MapPortalBeacon,
} from "../mapLocations.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import {
  createMapPortalCardboardLandmark,
  type MountedMapLandmark,
} from "../papercraft/cardboardWorldMapSet3D.ts";
import type { PopupHinge } from "../papercraft/popupMechanisms.ts";
import { disposeObject3DHierarchy } from "../webgpu/gpuTelemetry.ts";
import { createContactGroundingDecal } from "./cinemaLightingRig3D.ts";

export interface PlannedArchPortal {
  readonly portal: MapPortalBeacon;
  readonly yaw: number;
  readonly isCorridor: boolean;
}

export interface PlannedMapLocationKit {
  readonly location: MapLocationSpec;
  readonly perimeterSegments: readonly {
    readonly x: number;
    readonly z: number;
    readonly length: number;
    readonly yaw: number;
  }[];
  readonly bollardPositions: readonly { readonly x: number; readonly z: number }[];
  readonly portals: readonly PlannedArchPortal[];
  readonly stageZones: readonly MapOpenStageZone[];
}

/**
 * Pure architectural planner (`threejs-procedural-architecture`): produces an inspectable
 * layout plan of perimeter curbs, doorway gaps, safety bollards, and stage pads before
 * emitting any Three.js meshes.
 */
export function planMapLocationKit(worldId: StageWorldId): PlannedMapLocationKit {
  const loc = getMapLocation(worldId);
  const { minX, maxX, minZ, maxZ } = loc.walkBounds;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const perimeterSegments = [
    { x: cx, z: minZ - 0.12, length: w + 0.24, yaw: 0 },
    { x: cx, z: maxZ + 0.12, length: w + 0.24, yaw: 0 },
    { x: minX - 0.12, z: cz, length: d + 0.24, yaw: Math.PI * 0.5 },
    { x: maxX + 0.12, z: cz, length: d + 0.24, yaw: Math.PI * 0.5 },
  ];

  const bollardPositions: { x: number; z: number }[] =
    worldId === "theater"
      ? []
      : [
          { x: minX + 0.18, z: minZ + 0.18 },
          { x: maxX - 0.18, z: minZ + 0.18 },
          { x: minX + 0.18, z: maxZ - 0.18 },
          { x: maxX - 0.18, z: maxZ - 0.18 },
        ];

  const portals: PlannedArchPortal[] = loc.portals.map((portal) => {
    const dx = portal.x - cx;
    const dz = portal.z - cz;
    const yaw = Math.abs(dx) > Math.abs(dz) ? Math.PI * 0.5 : 0;
    if (portal.kind === "corridor" && worldId !== "theater") {
      const ox = yaw === 0 ? 0.86 : 0;
      const oz = yaw === 0 ? 0 : 0.86;
      bollardPositions.push(
        { x: portal.x - ox, z: portal.z - oz },
        { x: portal.x + ox, z: portal.z + oz },
      );
    }
    return {
      portal,
      yaw,
      isCorridor: portal.kind === "corridor",
    };
  });

  return {
    location: loc,
    perimeterSegments,
    bollardPositions,
    portals,
    stageZones: loc.stageZones,
  };
}

interface DynamicBeaconVisual {
  readonly ringMesh: THREE.Mesh;
  readonly ringMat: THREE.MeshBasicMaterial;
  readonly stemMesh: THREE.Mesh;
  readonly baseY: number;
}

interface CachedLocationKit {
  readonly root: THREE.Group;
  readonly dynamicGroup: THREE.Group;
  readonly beaconVisuals: readonly DynamicBeaconVisual[];
  readonly landmarkHinges: readonly PopupHinge[];
}

export class StudioMapKit3D {
  readonly group = new THREE.Group();
  private activeWorldId: StageWorldId | null = null;
  private scoutingVisible = false;
  private foldedState = false;
  private readonly cache = new Map<StageWorldId, CachedLocationKit>();
  private splatObject: THREE.Object3D | null = null;
  private readonly sunDirection = new THREE.Vector3(-0.38, 0.52, 0.76).normalize();

  constructor() {
    this.group.name = "StudioMapKit3D";
    this.group.visible = false;
  }

  isFolded(): boolean {
    return this.foldedState;
  }

  setFolded(folded: boolean, immediate = false): void {
    this.foldedState = Boolean(folded);
    const activeKit = this.activeWorldId ? this.cache.get(this.activeWorldId) : null;
    if (activeKit) {
      for (const h of activeKit.landmarkHinges) {
        h.setState(!this.foldedState, this.foldedState, immediate);
        if (!this.foldedState && !immediate) h.impulse(1.0);
      }
    }
  }

  triggerPopUpFold(): boolean {
    this.setFolded(!this.foldedState, false);
    return this.foldedState;
  }

  setSunDirection(x: number, y: number, z: number): void {
    this.sunDirection.set(x, y, z).normalize();
  }

  private disposeAllCachedLocations(): void {
    for (const entry of this.cache.values()) {
      for (const h of entry.landmarkHinges) h.dispose();
      this.group.remove(entry.root);
      disposeObject3DHierarchy(entry.root);
    }
    this.cache.clear();
    if (this.splatObject) {
      this.group.remove(this.splatObject);
      disposeObject3DHierarchy(this.splatObject);
      this.splatObject = null;
    }
    this.activeWorldId = null;
  }

  private getOrBuildWorldKit(worldId: StageWorldId): CachedLocationKit {
    const existing = this.cache.get(worldId);
    if (existing) return existing;

    const locRoot = new THREE.Group();
    locRoot.name = `MapLocationRoot:${worldId}`;
    const plan = planMapLocationKit(worldId);
    const { location } = plan;
    const beaconVisuals: DynamicBeaconVisual[] = [];
    const landmarkHinges: PopupHinge[] = [];

    // 1. GPU-resident static architecture in a `BundleGroup` (`BatchedMesh` + `InstancedMesh`)
    const bundle = new BundleGroup();
    bundle.name = `MapStaticBundle:${worldId}`;

    const curbMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2a2520"),
      roughness: 1.0,
      metalness: 0.0,
      aoMapIntensity: 0.85,
    });
    const archMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(location.world.lighting.accentColorHex),
      roughness: 1.0,
      metalness: 0.0,
      aoMapIntensity: 0.85,
    });

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const uvAttr = unitBox.getAttribute("uv");
    if (uvAttr) {
      // Compact Float16Array-backed secondary UV attribute (`r188`-ready Float16BufferAttribute)
      const halfData = new Float16Array(uvAttr.count * 2);
      for (let i = 0; i < uvAttr.count; i++) {
        halfData[i * 2] = uvAttr.getX(i);
        halfData[i * 2 + 1] = uvAttr.getY(i);
      }
      unitBox.setAttribute("uv1", new THREE.Float16BufferAttribute(halfData, 2));
    }

    const corridorCount = plan.portals.filter((p) => p.isCorridor).length;
    const maxBatchInstances = plan.perimeterSegments.length + corridorCount * 3 + 4;
    const curbBatch = new THREE.BatchedMesh(
      maxBatchInstances,
      unitBox.attributes.position.count * 4,
      (unitBox.index ? unitBox.index.count : 36) * 4,
      curbMat,
    );
    curbBatch.castShadow = false;
    curbBatch.receiveShadow = true;
    const boxGeoId = curbBatch.addGeometry(unitBox);

    const dummy = new THREE.Object3D();
    for (const seg of plan.perimeterSegments) {
      const instId = curbBatch.addInstance(boxGeoId);
      dummy.position.set(seg.x, 0.025, seg.z);
      dummy.rotation.set(0, seg.yaw, 0);
      dummy.scale.set(seg.length, 0.05, 0.14);
      dummy.updateMatrix();
      curbBatch.setMatrixAt(instId, dummy.matrix);
    }
    bundle.add(curbBatch);

    if (corridorCount > 0 && worldId !== "theater") {
      {
        const archBatch = new THREE.BatchedMesh(
          corridorCount * 3,
          unitBox.attributes.position.count * 3,
          (unitBox.index ? unitBox.index.count : 36) * 3,
          archMat,
        );
        archBatch.castShadow = true;
        archBatch.receiveShadow = true;
        const archGeoId = archBatch.addGeometry(unitBox);

        for (const p of plan.portals) {
          if (!p.isCorridor) continue;
          const ox = p.yaw === 0 ? 0.78 : 0;
          const oz = p.yaw === 0 ? 0 : 0.78;
          // Left & right jamb posts
          for (const sign of [-1, 1] as const) {
            const postInst = archBatch.addInstance(archGeoId);
            dummy.position.set(p.portal.x + ox * sign, 1.05, p.portal.z + oz * sign);
            dummy.rotation.set(0, p.yaw, 0);
            dummy.scale.set(0.14, 2.1, 0.18);
            dummy.updateMatrix();
            archBatch.setMatrixAt(postInst, dummy.matrix);
          }
          // Top threshold lintel
          const lintelInst = archBatch.addInstance(archGeoId);
          dummy.position.set(p.portal.x, 2.14, p.portal.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.scale.set(1.74, 0.14, 0.22);
          dummy.updateMatrix();
          archBatch.setMatrixAt(lintelInst, dummy.matrix);
        }
        bundle.add(archBatch);
      }
    }
    unitBox.dispose();

    // Instanced safety/gaffer lane bollards
    if (plan.bollardPositions.length > 0) {
      const bollardGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.36, 10);
      const bollardMat = new THREE.MeshStandardMaterial({
        color: "#d9a75c",
        roughness: 0.45,
        metalness: 0.42,
      });
      const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, plan.bollardPositions.length);
      bollards.castShadow = true;
      bollards.receiveShadow = true;
      plan.bollardPositions.forEach((pos, idx) => {
        dummy.position.set(pos.x, 0.18, pos.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bollards.setMatrixAt(idx, dummy.matrix);
      });
      bollards.instanceMatrix.needsUpdate = true;
      bundle.add(bollards);

      // Contact-grounding AO decals under each bollard base (`S-45`)
      plan.bollardPositions.forEach((pos, idx) => {
        locRoot.add(
          createContactGroundingDecal({
            id: `${worldId}-bollard-ao-${idx}`,
            x: pos.x,
            z: pos.z,
            width: 0.34,
            depth: 0.34,
            strength: 0.36,
          }),
        );
      });
    }

    locRoot.add(bundle);

    // 2. Dynamic portal gaffer-tape spike marks & subtle stage-zone corner gaffer marks (`S-44`)
    const dyn = new THREE.Group();
    dyn.name = `MapDynamicGuides:${worldId}`;
    if (plan.portals.length > 0) {
      const tapeCrossGeo = new THREE.PlaneGeometry(0.36, 0.052);
      tapeCrossGeo.rotateX(-Math.PI * 0.5);
      const tackGeo = new THREE.CircleGeometry(0.058, 16);
      tackGeo.rotateX(-Math.PI * 0.5);

      for (const p of plan.portals) {
        const gafferTint = new THREE.Color(p.portal.colorHex).lerp(new THREE.Color("#d9c58e"), 0.55);
        const ringMat = new THREE.MeshBasicMaterial({
          color: gafferTint,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(tapeCrossGeo, ringMat);
        ringMesh.position.set(p.portal.x, 0.012, p.portal.z);
        ringMesh.rotation.y = Math.PI * 0.25;
        ringMesh.userData.mapPortalId = p.portal.id;
        ringMesh.userData.mapPortalTarget = p.portal.targetWorldId;

        const crossBar = new THREE.Mesh(tapeCrossGeo, ringMat);
        crossBar.rotation.y = Math.PI * 0.5;
        crossBar.userData.mapPortalId = p.portal.id;
        crossBar.userData.mapPortalTarget = p.portal.targetWorldId;
        ringMesh.add(crossBar);
        dyn.add(ringMesh);

        const stemMat = new THREE.MeshBasicMaterial({
          color: gafferTint,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const stemMesh = new THREE.Mesh(tackGeo, stemMat);
        stemMesh.position.set(p.portal.x, 0.015, p.portal.z);
        dyn.add(stemMesh);

        beaconVisuals.push({ ringMesh, ringMat, stemMesh, baseY: 0.015 });

        // Mount standing 2.5D Cardboard Pop-Up Architectural Miniature on overworld map hubs (`S-37`)!
        if (location.family === "map-hub") {
          const lm: MountedMapLandmark | null = createMapPortalCardboardLandmark({
            portalId: p.portal.id,
            targetWorldId: p.portal.targetWorldId,
            label: p.portal.label,
            colorHex: p.portal.colorHex,
            x: p.portal.x,
            z: p.portal.z,
            foldLayer: landmarkHinges.length,
          });
          if (lm) {
            if (this.foldedState) {
              lm.hinge.setState(false, true, true);
            }
            landmarkHinges.push(lm.hinge);
            // Subtle contact-grounding floor AO under each 2.5D cardboard cutout landmark (`S-45`)
            lm.group.add(
              createContactGroundingDecal({
                id: `${worldId}-landmark-ao-${p.portal.id}`,
                x: 0,
                z: 0,
                width: 1.18,
                depth: 0.42,
                strength: 0.45,
              }),
            );
            dyn.add(lm.group);
          }
        }
      }
    }

    if (plan.stageZones.length > 0) {
      const cornerArmGeo = new THREE.PlaneGeometry(0.34, 0.044);
      cornerArmGeo.rotateX(-Math.PI * 0.5);
      const gafferMat = new THREE.MeshBasicMaterial({
        color: "#d4bc6a",
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      for (const sz of plan.stageZones) {
        const zoneGroup = new THREE.Group();
        zoneGroup.position.set(sz.centerX, 0.01, sz.centerZ);
        const offset = Math.max(0.55, sz.maxRadius * 0.68);
        for (const [sx, szSign] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ] as const) {
          const armX = new THREE.Mesh(cornerArmGeo, gafferMat);
          armX.position.set(sx * (offset - 0.15), 0, szSign * offset);
          const armZ = new THREE.Mesh(cornerArmGeo, gafferMat);
          armZ.rotation.y = Math.PI * 0.5;
          armZ.position.set(sx * offset, 0, szSign * (offset - 0.15));
          zoneGroup.add(armX, armZ);
        }
        dyn.add(zoneGroup);
      }
    }

    locRoot.add(dyn);

    if (location.splatBackdropUrl) {
      void this.loadGaussianSplatBackdrop(location.splatBackdropUrl);
    }

    this.group.add(locRoot);
    const built: CachedLocationKit = { root: locRoot, dynamicGroup: dyn, beaconVisuals, landmarkHinges };
    this.cache.set(worldId, built);
    return built;
  }

  /**
   * Optional native 3D Gaussian Splatting loader (`r186+` `SPZLoader` / `SPLATLoader`).
   */
  async loadGaussianSplatBackdrop(url: string): Promise<void> {
    const loadedForWorld = this.activeWorldId;
    try {
      const [{ GaussianSplat }, geom] = await Promise.all([
        import("three/addons/objects/GaussianSplat.js"),
        url.toLowerCase().endsWith(".spz")
          ? import("three/addons/loaders/SPZLoader.js").then(({ SPZLoader }) => new SPZLoader().loadAsync(url))
          : import("three/addons/loaders/SPLATLoader.js").then(({ SPLATLoader }) => new SPLATLoader().loadAsync(url)),
      ]);
      if (this.activeWorldId !== loadedForWorld) {
        geom.dispose();
        return;
      }
      const splatMesh = new GaussianSplat(geom);
      this.splatObject = splatMesh;
      this.group.add(splatMesh);
    } catch (err) {
      console.warn("Optional GaussianSplat backdrop failed to load:", url, err);
    }
  }

  /**
   * Optional bounded WebGPU `LightProbeGrid` bake helper (`r187+`, zero deprecated `THREE.LightProbe`).
   */
  async bakeLocalIrradianceGrid(renderer: WebGPURenderer, scene: THREE.Scene): Promise<THREE.Light> {
    const mod = (await import("three/addons/lighting/LightProbeGrid.js")) as unknown as {
      LightProbeGrid: new (
        w: number,
        h: number,
        d: number,
        wp?: number,
        hp?: number,
        dp?: number,
      ) => THREE.Light & { bake?: (r: WebGPURenderer, s: THREE.Scene) => void };
    };
    const loc = getMapLocation(this.activeWorldId ?? "theater");
    const spanX = Math.max(4, loc.walkBounds.maxX - loc.walkBounds.minX);
    const spanZ = Math.max(4, loc.walkBounds.maxZ - loc.walkBounds.minZ);
    const grid = new mod.LightProbeGrid(spanX, 4.5, spanZ, 2, 2, 2);
    grid.position.set(0, 2.0, 0);
    grid.bake?.(renderer, scene);
    return grid;
  }

  update(worldId: StageWorldId, scoutingVisible: boolean, timeSec: number, hideDynamicGuides = false): void {
    this.scoutingVisible = scoutingVisible;
    this.group.visible = scoutingVisible;
    if (!scoutingVisible) return;

    const activeKit = this.getOrBuildWorldKit(worldId);
    if (this.activeWorldId !== worldId) {
      this.activeWorldId = worldId;
      for (const [id, entry] of this.cache) {
        entry.root.visible = id === worldId;
      }
    } else {
      activeKit.root.visible = true;
    }

    activeKit.dynamicGroup.visible = !hideDynamicGuides;
    if (hideDynamicGuides) return;

    for (let i = 0; i < activeKit.beaconVisuals.length; i++) {
      const b = activeKit.beaconVisuals[i]!;
      const pulse = 0.48 + 0.14 * Math.sin(timeSec * 2.4 + i * 0.9);
      b.ringMat.opacity = pulse;
      b.stemMesh.position.y = b.baseY;
      const tackScale = 1 + 0.08 * Math.sin(timeSec * 2.4 + i * 0.7);
      b.stemMesh.scale.set(tackScale, 1, tackScale);
    }
  }

  dispose(): void {
    this.disposeAllCachedLocations();
  }
}
