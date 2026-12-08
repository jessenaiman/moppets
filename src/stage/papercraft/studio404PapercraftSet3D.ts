/**
 * Real-Asset Track B Studio 404 2.5D Die-Cut Cardboard Soundstage (`Studio404PapercraftSet3D`).
 *
 * === `/papercraft` PAPER SPEC (Section 3) ===
 * BRIEF      1979–1999 TV Broadcast Soundstage Retrofit (Diagram 03 v2 + 4 Action Spaces); target `Paper_01_PopUpStage_HeroView.jpg`
 * SUBJECT    Studio 404 cutaway corrugated cardboard soundstage with Law 9 walk-in boxFold Control Booth, 4-bay CRT wall, Workbench & 2F Catwalk
 * STOCK      Corrugated kraft outer shell (`#C89F70` / `#95603E`), cream printed cardstock (`#F5EAD6`), scarred walnut deck (`#5B4431`)
 * PALETTE    `#C89F70` kraft, `#95603E` warm flute, `#5B351E` deep umber shadow, `#7B1E26` velvet crimson, `#2563EB` milk-crate blue,
 *            `#34D399` CRT phosphor, `#EF4444` ON AIR crimson, `#EAB308` gaffer yellow, `#221712` sepia ink
 * LIGHT      Warm sunlit key (`#FFF3DC` at -48 deg az / 48 deg el, 3.35x), warm amber-umber ground bounce (`#9E4D20`), zero specular/fog
 * LENS       Director follow ~38 deg FOV (40-50 deg pitch) + 27 deg 50mm Moppet-eye (6 in off planks), ground & shell past every edge
 * GROUND     Continuous warm studio tabletop oak (`34m x 30m`) + scarred walnut stage deck (`14.2m x 7.6m`) + recessed B1 Spark Pit & Deep Stacks
 * TYPES      `boxFold` outer shell & walk-in `LOC-02` Control Booth, multiplane `ExtrudedCardGroup` cutouts (`loc02`, `loc03`, `loc04`), `InstancedMesh` seats
 * MOTION     Crease-hinge pop-up (`PopupHinge` + `GateFoldRig`), synced `setFolded` / `isFolded` with `Studio404FullMap3D`
 * BANNED     GGX plastic IBL sheen, grey/black fog, floating cylinder nubs, stray PullTabRail, bare void around frame edges
 */
import * as THREE from "three";
import { makeMatteCraftMaterial } from "../worlds/craftSurfaceTextures.ts";
import { STUDIO_404_GEOM } from "../worlds/studio404WalkField.ts";
import { CutoutExtruder, type ExtrudedCardGroup } from "./cutoutExtruder.ts";
import { GateFoldRig, PopupHinge, PullTabRailRig } from "./popupMechanisms.ts";
import { HootCinemaFlat3D } from "../lineArtBackdrop/HootCinemaFlat3D.ts";

/**
 * Indoor rooms that fold flat onto the `Ref_02` floorplan when the player is elsewhere and spring
 * upright when entered. `home` (LOC-01 / LOC-03 / LOC-04 / ACT) only folds with the global Pop-Up Fold.
 */
export type Studio404RoomId = "home" | "booth" | "quiet" | "club" | "b1" | "audience";

export const STUDIO_404_ROOM_IDS: readonly Studio404RoomId[] = [
  "home",
  "booth",
  "quiet",
  "club",
  "b1",
  "audience",
];

export type Studio404RoomFoldMap = Readonly<Partial<Record<Studio404RoomId, boolean>>>;

interface PaperFoldPart {
  readonly room: Studio404RoomId;
  readonly kind: "hinge" | "flat";
  readonly node: THREE.Object3D;
  readonly axis: "x" | "z";
  readonly sign: 1 | -1;
  readonly delay: number;
  readonly layerY: number;
  readonly baseY: number;
  p: number;
  v: number;
  target: number;
  wait: number;
}

/**
 * Damped paper-hinge spring bank (`/papercraft` law 10): standing cards rotate about their base crease
 * (~88 deg) with a springy 10-15 % overshoot + quiver when rising and a soft settle when folding;
 * volumes (decks, seats, stairs, elevated assemblies) collapse flat onto the floor layer stack.
 */
export class PaperFoldRig {
  private readonly parts: PaperFoldPart[] = [];
  private layerCounter = 0;

  addHinge(
    room: Studio404RoomId,
    pivot: THREE.Object3D,
    opts: { readonly axis?: "x" | "z"; readonly sign?: 1 | -1; readonly delay?: number } = {},
  ): void {
    pivot.rotation.order = "YXZ";
    this.parts.push(this.makePart(room, "hinge", pivot, opts));
  }

  addFlat(room: Studio404RoomId, node: THREE.Object3D, opts: { readonly delay?: number } = {}): void {
    this.parts.push(this.makePart(room, "flat", node, opts));
  }

  private makePart(
    room: Studio404RoomId,
    kind: "hinge" | "flat",
    node: THREE.Object3D,
    opts: { readonly axis?: "x" | "z"; readonly sign?: 1 | -1; readonly delay?: number },
  ): PaperFoldPart {
    const idx = this.layerCounter++;
    return {
      room,
      kind,
      node,
      axis: opts.axis ?? "x",
      sign: opts.sign ?? -1,
      delay: opts.delay ?? (idx % 9) * 0.022,
      layerY: 0.03 + (idx % 14) * 0.0055,
      baseY: node.position.y,
      p: 0,
      v: 0,
      target: 0,
      wait: 0,
    };
  }

  get count(): number {
    return this.parts.length;
  }

  /** Current fold progress (0 upright .. 1 flat) of the first part in `room` (for tests / telemetry). */
  getRoomProgress(room: Studio404RoomId): number {
    const part = this.parts.find((p) => p.room === room);
    return part ? part.p : 0;
  }

  snap(isFolded: (room: Studio404RoomId) => boolean): void {
    for (const part of this.parts) {
      part.target = isFolded(part.room) ? 1 : 0;
      part.p = part.target;
      part.v = 0;
      part.wait = 0;
      this.apply(part);
    }
  }

  update(dtRaw: number, isFolded: (room: Studio404RoomId) => boolean): void {
    const dt = Math.min(0.05, Math.max(0, Number.isFinite(dtRaw) ? dtRaw : 0));
    for (const part of this.parts) {
      const desired = isFolded(part.room) ? 1 : 0;
      if (desired !== part.target) {
        part.target = desired;
        part.wait = part.delay;
      }
      if (part.wait > 0) {
        part.wait -= dt;
        continue;
      }
      const rising = part.target === 0;
      const k = rising ? 172 : 118;
      const c = rising ? 13 : 22;
      const steps = 3;
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const accel = -k * (part.p - part.target) - c * part.v;
        part.v += accel * h;
        part.p += part.v * h;
      }
      if (Math.abs(part.p - part.target) < 0.0008 && Math.abs(part.v) < 0.004) {
        part.p = part.target;
        part.v = 0;
      }
      this.apply(part);
    }
  }

  private apply(part: PaperFoldPart): void {
    const p01 = Math.min(1, Math.max(0, part.p));
    const lift = part.baseY + p01 * p01 * (3 - 2 * p01) * part.layerY;
    if (part.kind === "hinge") {
      const ang = part.sign * Math.min(1, Math.max(-0.12, part.p)) * Math.PI * 0.4944;
      if (part.axis === "x") part.node.rotation.x = ang;
      else part.node.rotation.z = ang;
      part.node.position.y = lift;
    } else {
      part.node.scale.y = part.p >= 0 ? Math.max(0.012, 1 - p01 * 0.988) : Math.min(1.05, 1 - part.p * 0.35);
      part.node.position.y = lift;
    }
  }
}

const SPRITE_TEX_CACHE = new Map<string, THREE.Texture>();
let sharedFallbackTex: THREE.DataTexture | null = null;

export function loadStudio404CutoutTexture(
  url: string,
  repeat?: readonly [number, number],
): THREE.Texture {
  const key = repeat ? `${url}@${repeat[0]}x${repeat[1]}` : url;
  const cached = SPRITE_TEX_CACHE.get(key);
  if (cached) return cached;

  if (typeof window === "undefined" || typeof document === "undefined") {
    if (!sharedFallbackTex) {
      sharedFallbackTex = new THREE.DataTexture(new Uint8Array([200, 160, 112, 255]), 1, 1);
      sharedFallbackTex.needsUpdate = true;
    }
    return sharedFallbackTex;
  }

  const loader = new THREE.TextureLoader();
  const tex = loader.load(url, (loaded) => {
    loaded.colorSpace = THREE.SRGBColorSpace;
    loaded.anisotropy = 4;
    if (repeat) {
      loaded.wrapS = THREE.RepeatWrapping;
      loaded.wrapT = THREE.RepeatWrapping;
      loaded.repeat.set(repeat[0], repeat[1]);
    }
    loaded.needsUpdate = true;
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  SPRITE_TEX_CACHE.set(key, tex);
  return tex;
}

function createBroadcastMicSvgTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 320;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 160, 320);
  ctx.fillStyle = "#F5EAD6";
  ctx.strokeStyle = "#221712";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(80, 296, 42, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(72, 108, 16, 186);
  ctx.strokeRect(74, 110, 12, 182);
  ctx.beginPath();
  ctx.roundRect(50, 24, 60, 88, 28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#B89B72";
  ctx.beginPath();
  ctx.roundRect(58, 32, 44, 72, 20);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#3A2B1F";
  ctx.lineWidth = 2.5;
  for (let y = 44; y <= 92; y += 8) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(96, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#D4A459";
  ctx.fillRect(66, 82, 28, 12);
  ctx.fillStyle = "#221712";
  ctx.font = "bold 9px monospace";
  ctx.textAlign = "center";
  ctx.fillText("404", 80, 91);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Footprint polygon `(x, z)` of the B1 sub-stage chamber (Spark Pit + corridor + Deep Stacks) cut into the stage deck. */
export function studio404VaultPolygonXZ(): readonly (readonly [number, number])[] {
  const v = STUDIO_404_GEOM.vaultB1;
  const front = v.sparkPit.maxZ + 0.1;
  return [
    [v.deepStacks.minX, v.deepStacks.minZ],
    [v.deepStacks.maxX, v.deepStacks.minZ],
    [v.deepStacks.maxX, v.corridor.minZ],
    [v.corridor.maxX, v.corridor.minZ],
    [v.corridor.maxX, v.sparkPit.minZ],
    [v.sparkPit.maxX, v.sparkPit.minZ],
    [v.sparkPit.maxX, front],
    [v.sparkPit.minX, front],
    [v.sparkPit.minX, v.corridor.maxZ],
    [v.corridor.minX, v.corridor.maxZ],
    [v.corridor.minX, v.deepStacks.maxZ],
    [v.deepStacks.minX, v.deepStacks.maxZ],
  ];
}

const STAGE_DECK_X = 6.9;
const STAGE_DECK_Z0 = -4.45;
const STAGE_DECK_Z1 = 2.45;

/** Stage deck / hatch-cover geometry in the XZ plane (shape y = -z so `rotation.x = -PI/2` lays it flat, normal up). */
function buildDeckGeometry(withVaultHole: boolean): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-STAGE_DECK_X, -STAGE_DECK_Z0);
  shape.lineTo(STAGE_DECK_X, -STAGE_DECK_Z0);
  shape.lineTo(STAGE_DECK_X, -STAGE_DECK_Z1);
  shape.lineTo(-STAGE_DECK_X, -STAGE_DECK_Z1);
  shape.closePath();
  if (withVaultHole) {
    const poly = studio404VaultPolygonXZ();
    shape.holes.push(new THREE.Path(poly.map(([x, z]) => new THREE.Vector2(x, -z))));
  }
  const geo = new THREE.ShapeGeometry(shape);
  normalizeDeckUv(geo);
  return geo;
}

function buildVaultCoverGeometry(): THREE.ShapeGeometry {
  const poly = studio404VaultPolygonXZ();
  const geo = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z))));
  normalizeDeckUv(geo);
  return geo;
}

function normalizeDeckUv(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  if (!pos || !uv) return;
  const w = STAGE_DECK_X * 2;
  const d = STAGE_DECK_Z1 - STAGE_DECK_Z0;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + STAGE_DECK_X) / w, (pos.getY(i) + STAGE_DECK_Z1) / d);
  }
  uv.needsUpdate = true;
}

export interface Studio404Occupancy {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export class Studio404PapercraftSet3D {
  readonly group = new THREE.Group();
  readonly micPivot = new THREE.Group();
  /** Shared paper-hinge spring bank (rooms fold flat / spring upright). */
  readonly foldRig = new PaperFoldRig();

  private readonly extruder = new CutoutExtruder({ thickness: 0.052 });
  private readonly cards: ExtrudedCardGroup[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly extraGeos: THREE.BufferGeometry[] = [];
  private readonly extraMats: THREE.Material[] = [];

  private readonly deckMesh: THREE.Mesh;
  private readonly deckMat: THREE.MeshStandardMaterial;
  private readonly deckCover: THREE.Mesh;
  private readonly blueprintMesh: THREE.Mesh;
  private readonly blueprintMat: THREE.MeshBasicMaterial;
  private readonly riserGroup = new THREE.Group();

  private readonly boothWingPivot = new THREE.Group();
  private readonly benchWingPivot = new THREE.Group();
  private readonly boothRoomPivot = new THREE.Group();
  private readonly shellPivot = new THREE.Group();
  private readonly boothGate: GateFoldRig;
  private readonly benchGate: GateFoldRig;
  private readonly backRackHinge: PopupHinge;
  private readonly curtainLeftHinge: PopupHinge;
  private readonly curtainRightHinge: PopupHinge;
  private readonly curtainLeftCard: ExtrudedCardGroup;
  private readonly curtainRightCard: ExtrudedCardGroup;
  private readonly flyLoftGroup = new THREE.Group();
  private readonly micHinge: PopupHinge;
  readonly pullTabRail: PullTabRailRig;
  private readonly hootCinemaFlat = new HootCinemaFlat3D(-1.95);

  private folded = false;
  private roomsFolded: Studio404RoomFoldMap = {};
  private roomsDriven = false;
  private roomsSnapPending = true;
  private lastTimeSec = Number.NaN;
  private occupancy: Studio404Occupancy = { x: 0, y: 0, z: 1.4 };
  private leftCurtainOpen = false;
  private rightCurtainOpen = false;
  private leftCurtainOpenProgress = 0;
  private rightCurtainOpenProgress = 0;
  private deckCutawayProgress = 0;
  private onAirFrontMat: THREE.MeshStandardMaterial | null = null;
  private crtScopeFrontMat: THREE.MeshStandardMaterial | null = null;

  constructor(riserCenterZ: number) {
    const flatMat = (hex: string): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 1.0, metalness: 0.0 });
      this.extraMats.push(m);
      return m;
    };
    const craftMat = (
      id: Parameters<typeof makeMatteCraftMaterial>[0],
      opts?: Parameters<typeof makeMatteCraftMaterial>[1],
    ): THREE.MeshStandardMaterial => {
      const m = makeMatteCraftMaterial(id, opts);
      this.extraMats.push(m);
      return m;
    };

    // 0. Studio desk (tabletop base = house/orchestra level `Y = -0.86m`) + corrugated kraft outer shell
    const deskMat = flatMat("#B88C62");
    const shellRearMat = craftMat("corrugated-kraft", { repeatX: 6, repeatY: 3 });
    const shellSideMat = craftMat("corrugated-kraft", { repeatX: 4, repeatY: 3, tintHex: "#e0c9a6" });
    const acousticWoodMat = craftMat("honey-cedar-wood", { repeatX: 5, repeatY: 2, tintHex: "#9b7252" });
    const flySteelMat = flatMat("#252930");
    const flyRiggingMat = flatMat("#1a1d22");
    const plinthMat = flatMat("#3F3C3A");
    const boothWoodMat = craftMat("honey-cedar-wood", { repeatX: 2, repeatY: 3, tintHex: "#a88468" });
    const boothRoofMat = craftMat("scarred-stage-timber", { repeatX: 3, repeatY: 2 });
    const boothFloorMat = craftMat("scarred-stage-timber", { repeatX: 2, repeatY: 2 });
    const boothBeamMat = flatMat("#3A4048");
    const consoleMat = flatMat("#3D4249");
    const inkLineMat = new THREE.LineBasicMaterial({ color: "#221712", transparent: true, opacity: 0.72 });
    this.extraMats.push(inkLineMat);

    const deskGeo = new THREE.PlaneGeometry(34, 30);
    this.extraGeos.push(deskGeo);
    const deskPlane = new THREE.Mesh(deskGeo, deskMat);
    deskPlane.rotation.x = -Math.PI / 2;
    deskPlane.position.set(0, -0.9, 2.2);
    deskPlane.receiveShadow = true;
    this.group.add(deskPlane);

    // Perimeter shell: rear + side walls extend above 2F catwalk (`Y = 7.8m`) and fold flat OUTWARD on base creases
    this.shellPivot.name = "studio404-outer-shell";
    const shellHeight = 7.8;
    const shellRearGeo = new THREE.BoxGeometry(14.6, shellHeight, 0.08);
    const shellSideGeo = new THREE.BoxGeometry(0.08, shellHeight, 8.6);
    this.extraGeos.push(shellRearGeo, shellSideGeo);
    const addShellWall = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      z: number,
      axis: "x" | "z",
      sign: 1 | -1,
      name: string,
    ): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.name = `${name}-pivot`;
      pivot.position.set(x, 0, z);
      const wall = new THREE.Mesh(geo, mat);
      wall.name = name;
      wall.position.set(0, shellHeight * 0.5, 0);
      wall.receiveShadow = true;
      pivot.add(wall);
      this.shellPivot.add(pivot);
      this.foldRig.addHinge("home", pivot, { axis, sign });
      return pivot;
    };
    const rearShellPivot = addShellWall(shellRearGeo, shellRearMat, 0, -4.48, "x", -1, "studio404-shell-rear");
    addShellWall(shellSideGeo, shellSideMat, -6.95, -0.25, "z", 1, "studio404-shell-left");
    addShellWall(shellSideGeo, shellSideMat, 6.95, -0.25, "z", -1, "studio404-shell-right");

    // Warm acoustic-wood ribbed upper back wall above 2F catwalk (`Y = 3.55..7.55m`), parented to rear pivot so it folds flat
    const acousticPanelGeo = new THREE.BoxGeometry(13.6, 3.8, 0.04);
    const acousticBattenGeo = new THREE.BoxGeometry(13.4, 0.075, 0.055);
    this.extraGeos.push(acousticPanelGeo, acousticBattenGeo);
    const acousticPanel = new THREE.Mesh(acousticPanelGeo, acousticWoodMat);
    acousticPanel.name = "studio404-upper-acoustic-panel";
    acousticPanel.position.set(0, 5.65, 0.055);
    acousticPanel.receiveShadow = true;
    rearShellPivot.add(acousticPanel);
    const battenYs = [4.05, 4.55, 5.05, 5.55, 6.05, 6.55, 7.05];
    const battenInst = new THREE.InstancedMesh(acousticBattenGeo, plinthMat, battenYs.length);
    battenInst.name = "studio404-upper-acoustic-battens";
    const battenDummy = new THREE.Object3D();
    battenYs.forEach((by, i) => {
      battenDummy.position.set(0, by, 0.085);
      battenDummy.updateMatrix();
      battenInst.setMatrixAt(i, battenDummy.matrix);
    });
    battenInst.instanceMatrix.needsUpdate = true;
    rearShellPivot.add(battenInst);
    this.group.add(this.shellPivot);

    // 1979 theatre fly-loft steel girder grid + hanging stage rigging bars (`Y = 5.95..7.45m`, hidden on Pop-Up Fold)
    this.flyLoftGroup.name = "studio404-fly-loft";
    const crossGirderGeo = new THREE.BoxGeometry(13.7, 0.16, 0.12);
    const depthGirderGeo = new THREE.BoxGeometry(0.12, 0.14, 4.1);
    const battenBarGeo = new THREE.CylinderGeometry(0.028, 0.028, 12.4, 8);
    const dropCableGeo = new THREE.CylinderGeometry(0.01, 0.01, 1.15, 6);
    const soffitGeo = new THREE.PlaneGeometry(14.0, 4.2);
    this.extraGeos.push(crossGirderGeo, depthGirderGeo, battenBarGeo, dropCableGeo, soffitGeo);

    const soffit = new THREE.Mesh(soffitGeo, flyRiggingMat);
    soffit.name = "studio404-fly-loft-soffit";
    soffit.rotation.x = Math.PI / 2;
    soffit.position.set(0, 7.52, -2.4);
    this.flyLoftGroup.add(soffit);

    for (const gz of [-4.05, -2.75, -1.45] as const) {
      const girder = new THREE.Mesh(crossGirderGeo, flySteelMat);
      girder.position.set(0, 7.08, gz);
      this.flyLoftGroup.add(girder);
    }
    for (const gx of [-4.6, -1.55, 1.55, 4.6] as const) {
      const depthGirder = new THREE.Mesh(depthGirderGeo, flySteelMat);
      depthGirder.position.set(gx, 7.16, -2.45);
      this.flyLoftGroup.add(depthGirder);
    }
    const riggingSpecs: readonly (readonly [number, number])[] = [
      [6.35, -3.75],
      [6.02, -2.55],
      [6.28, -1.55],
    ];
    for (const [ry, rz] of riggingSpecs) {
      const bar = new THREE.Mesh(battenBarGeo, flyRiggingMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, ry, rz);
      this.flyLoftGroup.add(bar);
      for (const cx of [-4.8, 0, 4.8] as const) {
        const drop = new THREE.Mesh(dropCableGeo, flySteelMat);
        drop.position.set(cx, (ry + 7.08) * 0.5, rz);
        drop.scale.y = (7.08 - ry) / 1.15;
        this.flyLoftGroup.add(drop);
      }
    }
    this.group.add(this.flyLoftGroup);

    // 0b. Raised proscenium stage plinth (`Y = -0.86 .. 0.00m`): side walls + front fascia with two recessed bays
    const plinthGroup = new THREE.Group();
    plinthGroup.name = "studio404-stage-plinth";
    const addPlinthBox = (w: number, d: number, x: number, z: number, name: string, mat: THREE.Material = plinthMat): void => {
      const g = new THREE.BoxGeometry(w, 0.86, d);
      this.extraGeos.push(g);
      const m = new THREE.Mesh(g, mat);
      m.name = name;
      m.position.set(x, -0.43, z);
      m.castShadow = true;
      m.receiveShadow = true;
      plinthGroup.add(m);
    };
    const sideDepth = STAGE_DECK_Z1 - STAGE_DECK_Z0;
    const sideCz = (STAGE_DECK_Z1 + STAGE_DECK_Z0) * 0.5;
    addPlinthBox(0.08, sideDepth, -STAGE_DECK_X, sideCz, "plinth-side-left");
    addPlinthBox(0.08, sideDepth, STAGE_DECK_X, sideCz, "plinth-side-right");
    // Fascia segments around the Cable-Subway alcove (x -2.5..1.3) and the Spark Pit bay (x 1.8..4.2)
    addPlinthBox(STAGE_DECK_X - 2.5, 0.08, (-STAGE_DECK_X - 2.5) * 0.5, 2.41, "plinth-fascia-left");
    addPlinthBox(0.5, 0.08, 1.55, 2.41, "plinth-fascia-mid");
    addPlinthBox(STAGE_DECK_X - 4.2, 0.08, (STAGE_DECK_X + 4.2) * 0.5, 2.41, "plinth-fascia-right");
    // Recess back panels (dark inset) so both bays read as cutaway alcoves in the plinth face
    addPlinthBox(3.8, 0.06, -0.6, 2.2, "plinth-alcove-back", flatMat("#241F1C"));
    addPlinthBox(2.4, 0.06, 3.0, 2.2, "plinth-spark-bay-back", flatMat("#1E3B3C"));
    this.group.add(plinthGroup);
    this.foldRig.addFlat("home", plinthGroup);

    // 1. Raised timber stage deck with a hole over the B1 chamber + flush hatch cover (hidden while B1 is open)
    this.deckMat = craftMat("scarred-stage-timber", { repeatX: 6, repeatY: 3, side: THREE.DoubleSide });
    const deckGeo = buildDeckGeometry(true);
    const coverGeo = buildVaultCoverGeometry();
    this.extraGeos.push(deckGeo, coverGeo);
    this.deckMesh = new THREE.Mesh(deckGeo, this.deckMat);
    this.deckMesh.rotation.x = -Math.PI / 2;
    this.deckMesh.position.set(0, 0, 0);
    this.deckMesh.receiveShadow = true;
    this.deckMesh.name = "studio404-stage-floor";
    this.group.add(this.deckMesh);
    this.deckCover = new THREE.Mesh(coverGeo, this.deckMat);
    this.deckCover.rotation.x = -Math.PI / 2;
    this.deckCover.position.set(0, 0, 0);
    this.deckCover.receiveShadow = true;
    this.deckCover.name = "studio404-b1-hatch-cover";
    this.group.add(this.deckCover);

    // 2. Real `Ref_02_Floorplan_Scaled_DU` Blueprint Overlay (`F` Fold-Flat mode)
    const bpTex = loadStudio404CutoutTexture("/worlds/studio-404/ref02-floorplan.webp");
    this.blueprintMat = new THREE.MeshBasicMaterial({
      map: bpTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    this.blueprintMesh = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 7.8), this.blueprintMat);
    this.blueprintMesh.rotation.x = -Math.PI / 2;
    this.blueprintMesh.position.set(0, 0.012, -0.85);
    this.blueprintMesh.visible = false;
    this.group.add(this.blueprintMesh);

    // Legacy Pull-Tab Rail handle kept permanently invisible & detached from scene graph (zero white rail clutter!)
    this.pullTabRail = new PullTabRailRig(5.6, 0.62);
    this.pullTabRail.group.visible = false;

    // 3. LOC-03: Bare Oak Drum Riser (exactly 2 BoxGeometry children for `MovableStudioSet3D`!)
    const riserPlinthMat = craftMat("honey-cedar-wood", { repeatX: 1, repeatY: 1, tintHex: "#8a6244" });
    const riserTopTex = loadStudio404CutoutTexture("/worlds/studio-404/loc03-drum-riser.webp");
    const riserTopMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: riserTopTex,
      roughness: 1.0,
      metalness: 0.0,
    });
    this.extraMats.push(riserTopMat);

    const riserPlinthGeo = new THREE.BoxGeometry(1, 0.24, 1.38);
    const riserTopGeo = new THREE.BoxGeometry(1.04, 0.05, 1.44);
    this.extraGeos.push(riserPlinthGeo, riserTopGeo);

    const riserPlinth = new THREE.Mesh(riserPlinthGeo, riserPlinthMat);
    riserPlinth.position.set(0, 0.12, riserCenterZ);
    riserPlinth.receiveShadow = true;

    const riserTop = new THREE.Mesh(riserTopGeo, riserTopMat);
    riserTop.position.set(0, 0.255, riserCenterZ);
    riserTop.castShadow = true;
    riserTop.receiveShadow = true;

    this.riserGroup.add(riserPlinth, riserTop);
    this.group.add(this.riserGroup);

    // 4. LOC-03 Upstage 4-Bay 1990s CRT Rack Wall (preserves `sockets.json` CRT coordinates to the pixel!)
    const backRackPivot = new THREE.Group();
    backRackPivot.position.set(0, 0, -3.35);
    this.group.add(backRackPivot);

    const crtWallCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc03-crt-wall.webp"),
      aspect: 773 / 674,
      height: 3.48,
      thickness: 0.06,
      castShadow: true,
    });
    this.cards.push(crtWallCard);
    backRackPivot.add(crtWallCard);

    const crtScopeCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc03-crt-scope.webp"),
      aspect: 127 / 113,
      height: 0.62,
      thickness: 0.03,
      emissiveColor: "#4ade80",
      emissiveIntensity: 0.45,
      castShadow: false,
    });
    crtScopeCard.position.set(-0.52, 1.62, -0.18);
    this.crtScopeFrontMat = crtScopeCard.userData.frontMat;
    this.cards.push(crtScopeCard);
    backRackPivot.add(crtScopeCard);

    const pillarTex = loadStudio404CutoutTexture("/worlds/studio-404/loc03-steel-pillar.webp");
    for (const px of [-2.22, 2.22] as const) {
      const pillarCard = this.extruder.createCard({
        texture: pillarTex,
        aspect: 142 / 679,
        height: 3.62,
        thickness: 0.05,
        castShadow: false,
      });
      pillarCard.position.set(px, 0, 0.04);
      this.cards.push(pillarCard);
      backRackPivot.add(pillarCard);
    }
    this.backRackHinge = new PopupHinge(backRackPivot, { foldLayer: 1, initiallyUp: true });
    this.group.add(this.hootCinemaFlat.group);

    // 5. LOC-02 Law 9 3D `boxFold` Walk-In Control Booth (`X: -6.1..-3.7, Z: -2.6..-0.5`).
    // Walls hinge on their own base creases (`booth` room); roof deck / girder / header / console collapse flat.
    this.boothRoomPivot.name = "LOC-02-BoxFoldWalkInBooth";
    this.boothRoomPivot.position.set(-4.95, 0, -2.58);
    this.group.add(this.boothRoomPivot);

    const boothFlat = new THREE.Group();
    boothFlat.name = "LOC-02-booth-flat-volumes";
    this.boothRoomPivot.add(boothFlat);
    this.foldRig.addFlat("booth", boothFlat);

    const addBoothBox = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      lx: number,
      lyBase: number,
      lz: number,
      mat: THREE.Material,
      name: string,
    ): THREE.Mesh => {
      const g = new THREE.BoxGeometry(w, h, d);
      const edges = new THREE.EdgesGeometry(g, 30);
      this.extraGeos.push(g, edges);
      const m = new THREE.Mesh(g, mat);
      m.name = name;
      m.position.set(lx, lyBase + h * 0.5, lz);
      m.castShadow = true;
      m.receiveShadow = true;
      m.add(new THREE.LineSegments(edges, inkLineMat));
      parent.add(m);
      return m;
    };

    // Interior timber booth floor stays as printed ground
    addBoothBox(this.boothRoomPivot, 2.38, 0.032, 2.1, 0, 0.002, 1.05, boothFloorMat, "LOC-02-interior-floor");
    // Rear wall + outer west wall hinge on their own base creases
    const rearPivot = new THREE.Group();
    rearPivot.position.set(0, 0, 0);
    this.boothRoomPivot.add(rearPivot);
    addBoothBox(rearPivot, 2.38, 3.38, 0.07, 0, 0, 0, boothWoodMat, "LOC-02-rear-wall");
    this.foldRig.addHinge("booth", rearPivot, { axis: "x", sign: -1 });
    const westPivot = new THREE.Group();
    westPivot.position.set(-1.17, 0, 1.05);
    this.boothRoomPivot.add(westPivot);
    addBoothBox(westPivot, 0.07, 3.38, 2.12, 0, 0, 0, boothWoodMat, "LOC-02-west-wall");
    this.foldRig.addHinge("booth", westPivot, { axis: "z", sign: 1 });
    // Roof deck trimmed to the booth footprint (never overhangs `ON AIR` or the Quiet Box sightline) + girder + header
    addBoothBox(boothFlat, 2.1, 0.09, 2.1, -0.15, 3.38, 1.06, boothRoofMat, "LOC-02-roof-deck");
    addBoothBox(boothFlat, 0.14, 0.2, 2.1, 0.86, 3.2, 1.06, boothBeamMat, "LOC-02-catwalk-girder");
    addBoothBox(boothFlat, 0.07, 0.42, 1.1, 0.88, 2.96, 1.5, boothWoodMat, "LOC-02-door-header");
    addBoothBox(boothFlat, 1.65, 0.78, 0.46, -0.18, 0.03, 0.34, consoleMat, "LOC-02-interior-console");

    const interiorReel = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc02-reel-to-reel.webp"),
      aspect: 219 / 217,
      height: 1.08,
      thickness: 0.035,
      castShadow: false,
    });
    interiorReel.name = "LOC-02-interior-reel";
    interiorReel.position.set(-0.22, 0.86, 0.14);
    this.cards.push(interiorReel);
    boothFlat.add(interiorReel);

    // 5b. LOC-02 Control Booth Facade & LOC-04 Workbench Wing gate folds.
    // Exact pivots `(-4.35, 0, -1.95)` & `(4.35, 0, -1.95)` keep `sockets.json` & `MovableStudioSet3D` aligned!
    this.boothWingPivot.position.set(-4.35, 0, -1.95);
    this.benchWingPivot.position.set(4.35, 0, -1.95);
    this.group.add(this.boothWingPivot, this.benchWingPivot);

    const boothCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc02-control-booth.webp"),
      aspect: 440 / 412,
      height: 3.25,
      thickness: 0.06,
      castShadow: true,
    });
    this.cards.push(boothCard);
    this.boothWingPivot.add(boothCard);

    const reelCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc02-reel-to-reel.webp"),
      aspect: 219 / 217,
      height: 1.26,
      thickness: 0.04,
      castShadow: false,
    });
    reelCard.position.set(0.35, 1.24, -0.24);
    this.cards.push(reelCard);
    this.boothWingPivot.add(reelCard);

    const onAirCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc02-on-air.webp"),
      aspect: 176 / 71,
      height: 0.34,
      thickness: 0.04,
      emissiveColor: "#ef4444",
      emissiveIntensity: 0.55,
      castShadow: false,
    });
    onAirCard.position.set(0.35, 2.58, 0.08);
    this.onAirFrontMat = onAirCard.userData.frontMat;
    this.cards.push(onAirCard);
    this.boothWingPivot.add(onAirCard);

    const patchbayCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc02-patchbay.webp"),
      aspect: 304 / 141,
      height: 0.62,
      thickness: 0.045,
      castShadow: false,
    });
    patchbayCard.position.set(0.35, 0.42, 0.08);
    this.cards.push(patchbayCard);
    this.boothWingPivot.add(patchbayCard);

    const benchCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc04-workbench.webp"),
      aspect: 513 / 515,
      height: 2.85,
      thickness: 0.06,
      emissiveColor: "#fbbf24",
      emissiveIntensity: 0.16,
      castShadow: true,
    });
    this.cards.push(benchCard);
    this.benchWingPivot.add(benchCard);

    const avCartCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/loc04-av-cart.webp"),
      aspect: 354 / 339,
      height: 1.52,
      thickness: 0.048,
      castShadow: true,
    });
    avCartCard.position.set(-1.35, 0, 0.28);
    this.cards.push(avCartCard);
    this.benchWingPivot.add(avCartCard);

    // Independent gate folds so the booth facade follows its room while the bench stays the permanent home anchor
    const dummyA = new THREE.Group();
    const dummyB = new THREE.Group();
    this.boothGate = new GateFoldRig(this.boothWingPivot, dummyA, { openLeftYaw: 0.42, openRightYaw: -0.42, foldLayer: 2 });
    this.benchGate = new GateFoldRig(dummyB, this.benchWingPivot, { openLeftYaw: 0.42, openRightYaw: -0.42, foldLayer: 3 });

    // 6. Proscenium Burgundy Velvet Curtain Wings (`Paper_03`) — placed at downstage proscenium lip clear of LOC-02 Control Booth
    const curtainLeftPivot = new THREE.Group();
    curtainLeftPivot.position.set(-5.85, 0, 1.85);
    curtainLeftPivot.rotation.y = 0.18;
    const curtainRightPivot = new THREE.Group();
    curtainRightPivot.position.set(5.85, 0, 1.85);
    curtainRightPivot.rotation.y = -0.18;
    this.group.add(curtainLeftPivot, curtainRightPivot);

    const cLeftCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/act01-curtain-left.webp"),
      aspect: 231 / 420,
      height: 4.15,
      thickness: 0.052,
      castShadow: true,
    });
    const cRightCard = this.extruder.createCard({
      texture: loadStudio404CutoutTexture("/worlds/studio-404/act01-curtain-right.webp"),
      aspect: 232 / 421,
      height: 4.15,
      thickness: 0.052,
      castShadow: true,
    });
    this.curtainLeftCard = cLeftCard;
    this.curtainRightCard = cRightCard;
    this.cards.push(cLeftCard, cRightCard);
    curtainLeftPivot.add(cLeftCard);
    curtainRightPivot.add(cRightCard);

    this.curtainLeftHinge = new PopupHinge(curtainLeftPivot, { foldLayer: 3, initiallyUp: true });
    this.curtainRightHinge = new PopupHinge(curtainRightPivot, { foldLayer: 3, initiallyUp: true });

    // 7. Draggable Frontline Broadcast Ribbon Mic Card
    this.micPivot.position.set(-1.95, 0, 0.48);
    this.micPivot.userData.pickPropId = "broadcastMic";
    this.group.add(this.micPivot);
    const micHingeGroup = new THREE.Group();
    this.micPivot.add(micHingeGroup);

    const micTex = createBroadcastMicSvgTexture();
    if (micTex) {
      this.ownedTextures.push(micTex);
      const micCard = this.extruder.createCard({
        texture: micTex,
        aspect: 160 / 320,
        height: 1.52,
        thickness: 0.034,
        castShadow: true,
      });
      micCard.userData.frontMesh.userData.pickPropId = "broadcastMic";
      this.cards.push(micCard);
      micHingeGroup.add(micCard);
    }
    this.micHinge = new PopupHinge(micHingeGroup, { foldLayer: 4, initiallyUp: true });
  }

  /** Global Pop-Up Fold (`setFolded(true)` flattens EVERY standing piece onto the blueprint). */
  isFolded(): boolean {
    return this.folded;
  }

  setFolded(folded: boolean, immediate = false): void {
    this.folded = Boolean(folded);
    if (immediate) this.roomsSnapPending = true;
  }

  triggerPopUpFold(): boolean {
    this.setFolded(!this.folded);
    return this.folded;
  }

  /** Hybrid indoor rooms: `true` = folded flat. Driven every frame by `Studio404FullMap3D`. */
  setRoomsFolded(map: Studio404RoomFoldMap, immediate = false): void {
    this.roomsFolded = map;
    this.roomsDriven = true;
    if (immediate) this.roomsSnapPending = true;
  }

  setOccupancy(o: Studio404Occupancy): void {
    this.occupancy = o;
  }

  getRoomFoldProgress(room: Studio404RoomId): number {
    return this.foldRig.getRoomProgress(room);
  }

  /** True while the B1 chamber is open (stage hatch cover & Oak Riser cut away for the dollhouse view). */
  isB1Open(): boolean {
    return this.roomsDriven && this.roomsFolded.b1 === false && !this.folded;
  }

  private roomFolded(room: Studio404RoomId, globalFold: boolean): boolean {
    if (globalFold) return true;
    if (room === "home") return false;
    return this.roomsFolded[room] === true;
  }

  update(params: {
    readonly showRiser: boolean;
    readonly riserWidth: number;
    readonly riserTopY: number;
    readonly micX: number;
    readonly micZ: number;
    readonly micScale: number;
    readonly leadActorX: number;
    readonly actorY?: number;
    readonly foldFlat: boolean;
    readonly timeSec?: number;
    readonly beat?: number;
    readonly voiceEnergy?: number;
    readonly beatPulse?: number;
    readonly songTitle?: string;
    readonly sectionName?: string;
    readonly showHootCinemaBackdrop?: boolean;
  }): void {
    const {
      showRiser,
      riserWidth,
      riserTopY,
      micX,
      micZ,
      micScale,
      leadActorX,
      foldFlat,
      timeSec = 0,
      beat = timeSec * 1.85,
      voiceEnergy = 0,
      songTitle,
      sectionName,
    } = params;

    const globalFold = Boolean(foldFlat) || this.folded;
    const dt = Number.isFinite(this.lastTimeSec) ? Math.min(0.05, Math.max(0, timeSec - this.lastTimeSec)) : 0;
    this.lastTimeSec = timeSec;

    const beatFrac = ((beat % 1) + 1) % 1;
    const beatHit = Math.pow(Math.max(0, Math.cos(beatFrac * Math.PI * 2)), 3);

    if (this.onAirFrontMat) {
      this.onAirFrontMat.emissiveIntensity = 0.35 + beatHit * 0.65 + voiceEnergy * 0.4;
    }
    if (this.crtScopeFrontMat) {
      this.crtScopeFrontMat.emissiveIntensity = 0.36 + beatHit * 0.2 + voiceEnergy * 0.45;
    }

    const liveActorX = this.roomsDriven ? this.occupancy.x : leadActorX;
    const liveActorY = this.roomsDriven ? this.occupancy.y : (params.actorY ?? 0);
    const inB1 = liveActorY < -0.35 && !globalFold;

    // SET-BUG-5: Smoothly part stage-left/stage-right red wing curtains when the player walks into the wings
    if (liveActorX < -3.0) this.leftCurtainOpen = true;
    else if (liveActorX >= -2.8) this.leftCurtainOpen = false;
    if (liveActorX > 3.0) this.rightCurtainOpen = true;
    else if (liveActorX <= 2.8) this.rightCurtainOpen = false;

    const curtainAlpha = dt > 0 ? 1 - Math.exp(-7.5 * dt) : 1;
    this.leftCurtainOpenProgress += ((this.leftCurtainOpen ? 1 : 0) - this.leftCurtainOpenProgress) * curtainAlpha;
    this.rightCurtainOpenProgress += ((this.rightCurtainOpen ? 1 : 0) - this.rightCurtainOpenProgress) * curtainAlpha;
    this.curtainLeftCard.scale.x = 1 - 0.82 * this.leftCurtainOpenProgress;
    this.curtainLeftCard.position.x = -0.95 * this.leftCurtainOpenProgress;
    this.curtainRightCard.scale.x = 1 - 0.82 * this.rightCurtainOpenProgress;
    this.curtainRightCard.position.x = 0.95 * this.rightCurtainOpenProgress;

    // SET-BUG-6: Theatrical 1F stage deck cutaway when descending into B1 (`LOC-08` / `LOC-11`)
    const cutawayAlpha = dt > 0 ? 1 - Math.exp(-9.0 * dt) : 1;
    this.deckCutawayProgress += ((inB1 ? 1 : 0) - this.deckCutawayProgress) * cutawayAlpha;
    const deckOpacity = 1 - 0.84 * this.deckCutawayProgress;
    const isCutaway = deckOpacity < 0.995;
    this.deckMat.opacity = deckOpacity;
    this.deckMat.depthWrite = !isCutaway;
    if (this.deckMat.transparent !== isCutaway) {
      this.deckMat.transparent = isCutaway;
      this.deckMat.needsUpdate = true;
    }

    // SET-BUG-7: Keep overhead 1979 fly-loft grid hidden when Pop-Up Fold is active
    this.flyLoftGroup.visible = !globalFold;

    const b1Open = this.isB1Open() && !globalFold;
    this.riserGroup.visible = showRiser && !globalFold && !b1Open && !inB1;
    this.deckCover.visible = !b1Open;
    if (showRiser) {
      this.riserGroup.scale.set(riserWidth, riserTopY / 0.28, 1);
    }

    this.blueprintMesh.visible = globalFold || this.blueprintMat.opacity > 0.01;
    const targetBp = globalFold ? 0.92 : 0;
    this.blueprintMat.opacity += (targetBp - this.blueprintMat.opacity) * 0.18;

    const isFolded = (room: Studio404RoomId): boolean => this.roomFolded(room, globalFold);
    if (this.roomsSnapPending) {
      this.foldRig.snap(isFolded);
    } else {
      this.foldRig.update(dt, isFolded);
    }
    this.boothGate.sync(isFolded("booth"), this.roomsSnapPending);
    this.benchGate.sync(globalFold, this.roomsSnapPending);
    this.roomsSnapPending = false;
    this.backRackHinge.setState(true, globalFold);
    this.curtainLeftHinge.setState(true, globalFold);
    this.curtainRightHinge.setState(true, globalFold);
    this.micHinge.setState(true, globalFold);

    this.micPivot.position.set(micX, 0, micZ);
    this.micPivot.scale.setScalar(micScale);
    this.pullTabRail.group.visible = false;
    this.hootCinemaFlat.update({
      active: Boolean(params.showHootCinemaBackdrop),
      foldFlat: globalFold,
      timeSec,
      dt,
    });
  }

  dispose(): void {
    this.hootCinemaFlat.dispose();
    this.boothGate.dispose();
    this.benchGate.dispose();
    this.backRackHinge.dispose();
    this.curtainLeftHinge.dispose();
    this.curtainRightHinge.dispose();
    this.micHinge.dispose();
    this.pullTabRail.dispose();
    for (const c of this.cards) this.extruder.disposeCard(c);
    for (const t of this.ownedTextures) t.dispose();
    for (const g of this.extraGeos) g.dispose();
    for (const m of this.extraMats) m.dispose();
    this.blueprintMesh.geometry.dispose();
    this.blueprintMat.dispose();
  }
}
