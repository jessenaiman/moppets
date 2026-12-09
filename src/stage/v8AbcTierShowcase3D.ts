/**
 * Studio 404 A/B/C 3-Tier Side-by-Side Pedestal Showcase (`moppet-choir` Wave 1A).
 * Renders active director cast simultaneously as 2D Papercraft, 3D Code [img2threejs], and 3D Blender GLB.
 */
import * as THREE from "three";
import type { PerformerUpdateInput, RigPreference } from "./actors/actorShared.ts";
import { StageActorsManager } from "./actors/stageActorsManager.ts";
import { hasProceduralCharacter } from "./proceduralRegistry.ts";
import { disposeObjectResources } from "./worlds/v8RoomMaterialAndInk.ts";

interface TierPedestalSlot {
  readonly offsetX: number;
  readonly label: string;
  readonly accentHex: string;
  readonly rigPreference: RigPreference;
  readonly manager: StageActorsManager;
  heightScale: number;
  calibratedKey: string;
}

const SLOTS: readonly { offsetX: number; label: string; accentHex: string; rigPreference: RigPreference }[] = [
  { offsetX: -1.35, label: "1 · 2D PAPERCRAFT", accentHex: "#FFE099", rigPreference: "papercraft" },
  { offsetX: 0, label: "2 · 3D CODE [IMG2THREEJS]", accentHex: "#62F7FF", rigPreference: "procedural-3d" },
  { offsetX: 1.35, label: "3 · 3D BLENDER GLB", accentHex: "#7EF0B1", rigPreference: "blender-glb" },
];

const PEDESTAL_TOP_Y = 0.04;
const measureBox = new THREE.Box3();
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function createDymoPlateTexture(text: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#171410";
    ctx.fillRect(0, 0, 512, 112);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 502, 102);
    ctx.fillStyle = accentHex;
    ctx.font = "bold 30px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 58);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class V8AbcTierShowcase3D {
  readonly group = new THREE.Group();
  private readonly slots: TierPedestalSlot[] = [];
  private built = false;
  private active = false;

  constructor(private readonly scene: THREE.Scene) {
    this.group.name = "V8AbcTierShowcase3D";
    this.group.visible = false;
    scene.add(this.group);
  }

  private ensureBuilt(): void {
    if (this.built) return;
    this.built = true;
    const baseGeo = new THREE.CylinderGeometry(0.46, 0.5, PEDESTAL_TOP_Y, 24);
    const rimGeo = new THREE.TorusGeometry(0.47, 0.012, 8, 32);
    const plateGeo = new THREE.PlaneGeometry(0.98, 0.22);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e1a16, roughness: 0.92, metalness: 0.06 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd9a75c, roughness: 0.45, metalness: 0.72 });

    for (const spec of SLOTS) {
      const bay = new THREE.Group();
      bay.position.set(spec.offsetX, 0, 0);
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = PEDESTAL_TOP_Y * 0.5;
      base.receiveShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.x = Math.PI * 0.5;
      rim.position.y = PEDESTAL_TOP_Y;
      const plateMat = new THREE.MeshBasicMaterial({ map: createDymoPlateTexture(spec.label, spec.accentHex), toneMapped: false });
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.rotation.x = -Math.PI * 0.5;
      plate.position.set(0, 0.008, 0.62);
      bay.add(base, rim, plate);
      this.group.add(bay);
      this.slots.push({ ...spec, manager: new StageActorsManager(this.scene), heightScale: 1, calibratedKey: "" });
    }
  }

  private calibrateProceduralHeight(slot: TierPedestalSlot, baseInput: PerformerUpdateInput, surfaceY: number): void {
    const calKey = `${baseInput.castId}:${baseInput.worldHeight.toFixed(3)}`;
    if (slot.rigPreference !== "procedural-3d" || slot.calibratedKey === calKey) return;
    slot.manager.syncAll([{ ...baseInput, timeSec: 0, actionClip: "idle", singing: false, mouthOpen: false }]);
    slot.manager.root.updateMatrixWorld(true);
    measureBox.setFromObject(slot.manager.root);
    const measuredH = measureBox.max.y - surfaceY;
    if (measuredH > 0.08) {
      slot.heightScale = clamp(baseInput.worldHeight / measuredH, 0.55, 1.45);
      slot.calibratedKey = calKey;
    }
  }

  private teardown(): void {
    if (!this.built) return;
    for (const slot of this.slots) slot.manager.dispose();
    this.slots.length = 0;
    disposeObjectResources(this.group);
    this.group.clear();
    this.group.visible = false;
    this.built = false;
    this.active = false;
  }

  update(enabled: boolean, anchorX: number, floorY: number, anchorZ: number, leaderInput: PerformerUpdateInput): void {
    if (!enabled) {
      if (this.active || this.built) this.teardown();
      return;
    }
    this.ensureBuilt();
    this.active = true;
    this.group.visible = true;
    this.group.position.set(anchorX, floorY, anchorZ);

    const surfaceY = floorY + PEDESTAL_TOP_Y;
    for (const slot of this.slots) {
      if (slot.rigPreference === "procedural-3d" && !hasProceduralCharacter(leaderInput.castId)) {
        slot.manager.syncAll([]);
        continue;
      }
      if (slot.rigPreference === "blender-glb" && !leaderInput.manifest?.model3d) {
        slot.manager.syncAll([]);
        continue;
      }
      const slotInput: PerformerUpdateInput = {
        ...leaderInput,
        key: `abc-${slot.rigPreference}-${leaderInput.castId}`,
        x: anchorX + slot.offsetX,
        y: surfaceY,
        z: anchorZ,
        floorY: surfaceY,
        facing: 0,
        rotY: 0,
        headYaw: 0,
        rigPreference: slot.rigPreference,
        staticCutout: false,
        popupActive: true,
      };
      this.calibrateProceduralHeight(slot, slotInput, surfaceY);
      slot.manager.syncAll([{ ...slotInput, worldHeight: leaderInput.worldHeight * slot.heightScale }]);
    }
  }

  dispose(): void {
    this.teardown();
    this.group.removeFromParent();
  }
}
