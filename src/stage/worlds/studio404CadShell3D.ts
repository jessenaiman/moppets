/**
 * Studio 404 Datum-0 v7.1 CAD Stage Shell + 18 S101 PBR Textures + 23-Performer `CutoutExtruder` Bow Lineup.
 *
 * Coordinate Contract (`studio-404-du-map.json` v7.0.0):
 *  - `1 DU = 0.00254 m` (`2.54 mm`), origin `(0, 0, 0)` = Proscenium Centerline at L1 Soundstage Deck (`0 DU`).
 *  - `+X` = East upstage, `+Y` = Up, `+Z` = South stage-right.
 *  - `studio-404-3d-blueprint.glb` mounts directly at `[0, 0, 0]` with unit scale `[1, 1, 1]`.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { CutoutExtruder } from "../../../.agents/skills/papercraft-scrollytelling/lib/cutout-extruder.js";

export type PbrSetId =
  | "backstage_cinderblock"
  | "booth_walnut_wainscot"
  | "brushed_rack_steel"
  | "crimson_stage_velvet"
  | "scarred_hardwood_planks"
  | "stage_slate_concrete";

interface PbrTextureTriple {
  readonly albedo: THREE.Texture;
  readonly normal: THREE.Texture;
  readonly roughness: THREE.Texture;
}

interface PbrBindingRule {
  readonly set: PbrSetId;
  readonly tintHex: number;
  readonly roughnessMultiplier?: number;
  readonly metalness?: number;
}

const PBR_SET_IDS: readonly PbrSetId[] = [
  "backstage_cinderblock",
  "booth_walnut_wainscot",
  "brushed_rack_steel",
  "crimson_stage_velvet",
  "scarred_hardwood_planks",
  "stage_slate_concrete",
];

/** Exact mapping of the 18 S101 PBR maps (6 sets × albedo/normal/roughness) onto GLB architectural slots. */
const MATERIAL_PBR_MAP: Readonly<Record<string, PbrBindingRule>> = {
  Mat_stageWood: { set: "scarred_hardwood_planks", tintHex: 0xffffff, roughnessMultiplier: 0.92, metalness: 0.02 },
  Mat_wingTimber: { set: "scarred_hardwood_planks", tintHex: 0xe8cfb4, roughnessMultiplier: 0.95, metalness: 0.02 },
  Mat_lobbyFloor: { set: "scarred_hardwood_planks", tintHex: 0xf4e8d8, roughnessMultiplier: 0.9, metalness: 0.02 },

  Mat_stageSlate: { set: "stage_slate_concrete", tintHex: 0xd8d6d0, roughnessMultiplier: 0.96, metalness: 0.04 },
  Mat_stageSlate_roof: { set: "stage_slate_concrete", tintHex: 0xc2c0ba, roughnessMultiplier: 0.96, metalness: 0.04 },
  Mat_subMint: { set: "stage_slate_concrete", tintHex: 0x9cd8bd, roughnessMultiplier: 0.92, metalness: 0.06 },

  Mat_audWall: { set: "backstage_cinderblock", tintHex: 0xbac4d4, roughnessMultiplier: 0.95, metalness: 0.04 },
  Mat_audWall_roof: { set: "backstage_cinderblock", tintHex: 0xaab4c4, roughnessMultiplier: 0.95, metalness: 0.04 },
  Mat_lobbyWall: { set: "backstage_cinderblock", tintHex: 0xe6ddd0, roughnessMultiplier: 0.94, metalness: 0.03 },
  Mat_lobbyWall_roof: { set: "backstage_cinderblock", tintHex: 0xd6cdc0, roughnessMultiplier: 0.94, metalness: 0.03 },
  Mat_wingAmber: { set: "backstage_cinderblock", tintHex: 0xe8bc82, roughnessMultiplier: 0.92, metalness: 0.05 },
  Mat_wingAmber_roof: { set: "backstage_cinderblock", tintHex: 0xd8ac72, roughnessMultiplier: 0.92, metalness: 0.05 },

  Mat_goboNavy: { set: "booth_walnut_wainscot", tintHex: 0x7c92b8, roughnessMultiplier: 0.92, metalness: 0.02 },
  Mat_crateBlue: { set: "booth_walnut_wainscot", tintHex: 0x7e9ee0, roughnessMultiplier: 0.9, metalness: 0.04 },

  Mat_steelRack: { set: "brushed_rack_steel", tintHex: 0xd4dce6, roughnessMultiplier: 0.65, metalness: 0.58 },
  Mat_brass: { set: "brushed_rack_steel", tintHex: 0xf4c36d, roughnessMultiplier: 0.45, metalness: 0.72 },
  Mat_catCoral: { set: "brushed_rack_steel", tintHex: 0xe58778, roughnessMultiplier: 0.7, metalness: 0.25 },

  Mat_curtain: { set: "crimson_stage_velvet", tintHex: 0xffffff, roughnessMultiplier: 0.98, metalness: 0.0 },
  Mat_audSeat: { set: "crimson_stage_velvet", tintHex: 0xe8ced2, roughnessMultiplier: 0.96, metalness: 0.0 },
};

const DU_TO_METERS = 0.00254;
const MAX_BOW_RAD = 0.78; // ~45 deg forward theatrical bow around base feet hinge

interface CastBowSpec {
  readonly id: string;
  readonly row: "front" | "back";
  readonly heightDu: number;
  readonly aspect: number;
  readonly x: number;
  readonly z: number;
  readonly yawOffsetRad?: number;
}

/**
 * All 23 Studio 404 performers (`6 House Band` + `16 Canon Residents` + `Tracker`) arranged in a
 * clean, unobstructed 2-row theatrical bow semicircle on Z-01 (`Y = 0` Datum-0, facing `-X`),
 * placed cleanly upstage of the apron floor pockets, milk crate (`x=1.89`), and mic stands.
 */
const STUDIO404_BOW_LINEUP: readonly CastBowSpec[] = [
  // Front Row — House Band & Co-Leads (x ≈ 3.12..3.46 m, z ∈ [-1.85, +1.85])
  { id: "gruff", row: "front", heightDu: 200, aspect: 0.8542, x: 3.46, z: -1.85, yawOffsetRad: 0.24 },
  { id: "clacker", row: "front", heightDu: 98, aspect: 0.6944, x: 3.32, z: -1.36, yawOffsetRad: 0.18 },
  { id: "tabby", row: "front", heightDu: 100, aspect: 0.5347, x: 3.22, z: -0.94, yawOffsetRad: 0.12 },
  { id: "leadsinger", row: "front", heightDu: 102, aspect: 0.7557, x: 3.14, z: -0.48, yawOffsetRad: 0.05 },
  { id: "fuzz", row: "front", heightDu: 94, aspect: 0.5955, x: 3.12, z: 0.0, yawOffsetRad: 0.0 },
  { id: "thrum", row: "front", heightDu: 106, aspect: 0.7569, x: 3.14, z: 0.48, yawOffsetRad: -0.05 },
  { id: "click", row: "front", heightDu: 82, aspect: 0.5972, x: 3.22, z: 0.92, yawOffsetRad: -0.1 },
  { id: "moonbell", row: "front", heightDu: 70, aspect: 0.8264, x: 3.28, z: 1.28, yawOffsetRad: -0.14 },
  { id: "watt", row: "front", heightDu: 95, aspect: 0.559, x: 3.36, z: 1.62, yawOffsetRad: -0.18 },
  { id: "zap", row: "front", heightDu: 92, aspect: 0.875, x: 3.48, z: 1.98, yawOffsetRad: -0.24 },

  // Back Row — Ensemble Cast (x ≈ 3.86..4.26 m, z ∈ [-2.10, +2.10], staggered between front gaps)
  { id: "hertz", row: "back", heightDu: 150, aspect: 0.6944, x: 4.24, z: -2.08, yawOffsetRad: 0.24 },
  { id: "tracker", row: "back", heightDu: 75, aspect: 0.9097, x: 4.14, z: -1.7, yawOffsetRad: 0.2 },
  { id: "carbon", row: "back", heightDu: 124, aspect: 1.0069, x: 4.04, z: -1.32, yawOffsetRad: 0.16 },
  { id: "neon", row: "back", heightDu: 112, aspect: 0.6181, x: 3.96, z: -0.94, yawOffsetRad: 0.12 },
  { id: "tally", row: "back", heightDu: 112, aspect: 0.7422, x: 3.9, z: -0.58, yawOffsetRad: 0.08 },
  { id: "clank", row: "back", heightDu: 108, aspect: 0.6042, x: 3.86, z: -0.24, yawOffsetRad: 0.04 },
  { id: "ozzi", row: "back", heightDu: 108, aspect: 1.0069, x: 3.86, z: 0.14, yawOffsetRad: -0.02 },
  { id: "deck", row: "back", heightDu: 98, aspect: 0.7361, x: 3.9, z: 0.5, yawOffsetRad: -0.06 },
  { id: "cue", row: "back", heightDu: 96, aspect: 0.7431, x: 3.96, z: 0.86, yawOffsetRad: -0.1 },
  { id: "folio", row: "back", heightDu: 96, aspect: 0.7639, x: 4.02, z: 1.22, yawOffsetRad: -0.14 },
  { id: "splice", row: "back", heightDu: 88, aspect: 0.7667, x: 4.1, z: 1.56, yawOffsetRad: -0.18 },
  { id: "chip", row: "back", heightDu: 84, aspect: 0.6736, x: 4.18, z: 1.88, yawOffsetRad: -0.22 },
  { id: "latch", row: "back", heightDu: 84, aspect: 0.5709, x: 4.28, z: 2.18, yawOffsetRad: -0.26 },
];

interface BowPerformerHandle {
  readonly spec: CastBowSpec;
  readonly outerPivot: THREE.Group;
  readonly bowPivot: THREE.Group;
  readonly cardGroup: THREE.Group;
  readonly centerDistanceRatio: number;
}

export interface Studio404CadShellTelemetry {
  readonly visible: boolean;
  readonly glbLoaded: boolean;
  readonly glbLoadError: string | null;
  readonly pbrTextureCount: number;
  readonly boundMaterialCount: number;
  readonly boundMaterialNames: readonly string[];
  readonly castCount: number;
  readonly bowActive: boolean;
  readonly bowProgress: number;
}

export class Studio404CadShell3D {
  readonly group = new THREE.Group();
  private readonly glbMount = new THREE.Group();
  private readonly lineupMount = new THREE.Group();
  private readonly lightsMount = new THREE.Group();

  private readonly texLoader = new THREE.TextureLoader();
  private readonly gltfLoader = new GLTFLoader();
  private readonly extruder = new CutoutExtruder(null, { thickness: 0.01 });

  private readonly pbrSets = new Map<PbrSetId, PbrTextureTriple>();
  private readonly boundMaterialNames = new Set<string>();
  private readonly performers: BowPerformerHandle[] = [];
  private readonly disposableTextures: THREE.Texture[] = [];

  private glbLoaded = false;
  private glbLoadError: string | null = null;
  private bowElapsedSec = -1;
  private bowDurationSec = 2.6;
  private manualBowProgress: number | null = null;
  private currentBowProgress = 0;

  constructor(parentRoot: THREE.Group) {
    this.group.name = "Studio404CadShell3D";
    this.glbMount.name = "Studio404Datum0Glb";
    this.lineupMount.name = "Studio404BandAndCastBowLineup";
    this.lightsMount.name = "Studio404StageLights";
    this.group.add(this.lightsMount, this.glbMount, this.lineupMount);
    parentRoot.add(this.group);

    this.initInteriorStageLighting();
    this.loadPbrTextures();
    this.loadDatum0Glb();
    this.buildCastBowLineup();
  }

  private initInteriorStageLighting(): void {
    // Warm overhead 2900K stage wash + cool standby balcony fill inside the enclosed CAD shell
    const hemi = new THREE.HemisphereLight(0xf3efe4, 0x3b2c20, 0.95);
    hemi.position.set(2.0, 6.0, 0.0);
    this.lightsMount.add(hemi);

    const keyFresnel = new THREE.SpotLight(0xffe1b0, 38, 26, Math.PI * 0.38, 0.45, 1.3);
    keyFresnel.position.set(0.6, 3.8, 1.8);
    keyFresnel.target.position.set(3.5, 0.2, 0.0);
    keyFresnel.castShadow = true;
    keyFresnel.shadow.mapSize.set(1024, 1024);
    keyFresnel.shadow.bias = -0.0004;
    this.lightsMount.add(keyFresnel, keyFresnel.target);

    const rimFresnel = new THREE.SpotLight(0xffcf88, 24, 24, Math.PI * 0.42, 0.55, 1.3);
    rimFresnel.position.set(6.2, 3.6, -2.0);
    rimFresnel.target.position.set(3.5, 0.2, 0.0);
    this.lightsMount.add(rimFresnel, rimFresnel.target);

    const frontApronFill = new THREE.PointLight(0xfff1d6, 7.0, 12, 1.2);
    frontApronFill.position.set(1.8, 0.95, 0.0);
    this.lightsMount.add(frontApronFill);

    const houseWash = new THREE.PointLight(0xffcfa0, 12, 24, 1.2);
    houseWash.position.set(-5.0, 4.2, 0.0);
    this.lightsMount.add(houseWash);
  }

  private configurePbrTex(url: string, isAlbedo: boolean): THREE.Texture {
    const tex = this.texLoader.load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.colorSpace = isAlbedo ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 8;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    this.disposableTextures.push(tex);
    return tex;
  }

  private loadPbrTextures(): void {
    for (const setId of PBR_SET_IDS) {
      const base = `/worlds/studio-404/pbr/${setId}`;
      this.pbrSets.set(setId, {
        albedo: this.configurePbrTex(`${base}_albedo_512.png`, true),
        normal: this.configurePbrTex(`${base}_normal_512.png`, false),
        roughness: this.configurePbrTex(`${base}_roughness_512.png`, false),
      });
    }
  }

  private applyS101Materials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      // Hide raw CAD cast placeholder proxies so real cutouts/models own the stage
      if (
        obj.name.startsWith("Cast_") ||
        obj.name.startsWith("Mesh_Cast_") ||
        obj.name.startsWith("Pose_") ||
        obj.name.startsWith("Mesh_Pose_")
      ) {
        obj.visible = false;
        return;
      }

      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;

      mesh.castShadow = !obj.name.includes("_roof") && !obj.name.startsWith("Cutaway_");
      mesh.receiveShadow = true;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const name = mat.name || "";
        if (name.startsWith("Mat_sock_") || name === "Mat_glassCyan") {
          continue;
        }
        const rule = MATERIAL_PBR_MAP[name];
        if (!rule) continue;
        const pbr = this.pbrSets.get(rule.set);
        if (!pbr) continue;

        const std = mat as THREE.MeshStandardMaterial;
        if ("isMeshStandardMaterial" in std && std.isMeshStandardMaterial) {
          std.map = pbr.albedo;
          std.normalMap = pbr.normal;
          std.roughnessMap = pbr.roughness;
          std.color.setHex(rule.tintHex);
          if (rule.roughnessMultiplier !== undefined) {
            std.roughness = rule.roughnessMultiplier;
          }
          if (rule.metalness !== undefined) {
            std.metalness = rule.metalness;
          }
          std.needsUpdate = true;
          this.boundMaterialNames.add(name);
        }
      }
    });
  }

  private loadDatum0Glb(): void {
    this.gltfLoader.load(
      "/worlds/studio-404/cad/studio-404-3d-blueprint.glb",
      (gltf) => {
        const sceneRoot = gltf.scene;
        sceneRoot.name = "Studio404BlueprintRoot";
        sceneRoot.position.set(0, 0, 0);
        sceneRoot.scale.set(1, 1, 1);
        this.applyS101Materials(sceneRoot);
        this.glbMount.add(sceneRoot);
        this.glbLoaded = true;
        this.glbLoadError = null;
      },
      undefined,
      (err) => {
        this.glbLoadError = err instanceof Error ? err.message : String(err);
      },
    );
  }

  private buildCastBowLineup(): void {
    const maxAbsZ = Math.max(...STUDIO404_BOW_LINEUP.map((s) => Math.abs(s.z)));
    for (const spec of STUDIO404_BOW_LINEUP) {
      const heightMeters = spec.heightDu * DU_TO_METERS;
      const cardGroup = this.extruder.createCard({
        url: `/cast/${spec.id}/cardboard-cutout.webp`,
        aspect: spec.aspect,
        height: heightMeters,
        thickness: 0.01,
        anchor: "bottom",
        castShadow: true,
        receiveShadow: true,
      }) as THREE.Group;
      cardGroup.name = `Cutout_${spec.id}_${spec.heightDu}DU`;

      // Base-hinged bow pivot: local +X rotation tilts the performer forward toward audience (-X world)
      const bowPivot = new THREE.Group();
      bowPivot.name = `BowPivot_${spec.id}`;
      bowPivot.position.set(0, 0, 0);
      bowPivot.add(cardGroup);

      // Outer ground anchor at Datum-0 deck (Y = 0), facing -X (-Math.PI / 2)
      const outerPivot = new THREE.Group();
      outerPivot.name = `CastBowAnchor_${spec.id}`;
      outerPivot.position.set(spec.x, 0, spec.z);
      outerPivot.rotation.y = -Math.PI / 2 + (spec.yawOffsetRad ?? 0);
      outerPivot.add(bowPivot);

      this.lineupMount.add(outerPivot);
      this.performers.push({
        spec,
        outerPivot,
        bowPivot,
        cardGroup,
        centerDistanceRatio: Math.abs(spec.z) / Math.max(0.001, maxAbsZ),
      });
    }
  }

  isVisible(): boolean {
    return this.group.visible;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  triggerBow(durationSec = 2.6): void {
    this.manualBowProgress = null;
    this.bowDurationSec = Math.max(0.6, durationSec);
    this.bowElapsedSec = 0;
  }

  setBowProgress(progress01: number | null): void {
    if (progress01 === null) {
      this.manualBowProgress = null;
      this.applyBowAngle(0);
      return;
    }
    this.manualBowProgress = Math.max(0, Math.min(1, progress01));
    this.bowElapsedSec = -1;
    this.applyBowAngle(this.manualBowProgress);
  }

  private applyBowAngle(progress01: number): void {
    this.currentBowProgress = progress01;
    for (const p of this.performers) {
      // Stagger wave slightly outward from center stage so the bow ripples organically
      const waveOffset = p.centerDistanceRatio * 0.14;
      const localP = Math.max(0, Math.min(1, (progress01 - waveOffset) / (1 - waveOffset)));
      const eased = localP * localP * (3 - 2 * localP);
      p.bowPivot.rotation.x = eased * MAX_BOW_RAD;
    }
  }

  update(dt: number, _timeSec: number): void {
    if (!this.group.visible) return;
    if (this.manualBowProgress !== null) {
      this.applyBowAngle(this.manualBowProgress);
      return;
    }
    if (this.bowElapsedSec >= 0) {
      this.bowElapsedSec += dt;
      const u = Math.min(1, this.bowElapsedSec / this.bowDurationSec);
      const wave = Math.sin(u * Math.PI);
      this.applyBowAngle(wave);
      if (u >= 1) {
        this.bowElapsedSec = -1;
        this.applyBowAngle(0);
      }
    }
  }

  getTelemetry(): Studio404CadShellTelemetry {
    return {
      visible: this.group.visible,
      glbLoaded: this.glbLoaded,
      glbLoadError: this.glbLoadError,
      pbrTextureCount: this.pbrSets.size * 3,
      boundMaterialCount: this.boundMaterialNames.size,
      boundMaterialNames: [...this.boundMaterialNames].sort(),
      castCount: this.performers.length,
      bowActive: this.manualBowProgress !== null || this.bowElapsedSec >= 0,
      bowProgress: Number(this.currentBowProgress.toFixed(3)),
    };
  }

  dispose(): void {
    for (const tex of this.disposableTextures) {
      tex.dispose();
    }
    this.disposableTextures.length = 0;
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose?.();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          m?.dispose?.();
        }
      }
    });
    this.group.removeFromParent();
  }
}
