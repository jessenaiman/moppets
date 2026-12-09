/**
 * Lean Studio 404 Papercraft Stage Assembler (`<160 LOC`, zero custom `BoxGeometry`).
 * Imports `.agents/skills/papercraft/assets/lib/paperkit-3d.js` + `paperkit-2d.js`
 * and `.agents/skills/papercraft-scrollytelling/lib/popup-mechanisms.js`.
 */
import * as THREE from "three";
import { shape as P2shape } from "../../../.agents/skills/papercraft/assets/lib/paperkit-2d.js";
import {
  boxFold, hinge, layeredCard, makeCard, paperMaterial, paperTextures, platform, prismFold,
  type HingeHandle, type PaperTextureSet,
} from "../../../.agents/skills/papercraft/assets/lib/paperkit-3d.js";
import { GateFold, WaveHinge } from "../../../.agents/skills/papercraft-scrollytelling/lib/popup-mechanisms.js";
import type { StageWorldId } from "../stageWorlds.ts";
import { centeredRect, paintCardboardWall, paintCurtainWing, paintMainStageFloor, paintWoodPlanks } from "./studio404PaperPrints.ts";
import { S404_PLATFORMS, S404_PRISMS, S404_WALLS, S404_WING_FLOORS } from "./studio404CardboardRoomData.ts";

export class Studio404CardboardBoxFrames3D {
  readonly group = new THREE.Group();
  private readonly paper: PaperTextureSet;
  private readonly paperHinges: HingeHandle[] = [];
  private readonly waveHinges: InstanceType<typeof WaveHinge>[] = [];
  private readonly gateFolds: InstanceType<typeof GateFold>[] = [];
  private readonly cutawayNodes: THREE.Object3D[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private folded = false;
  private lastCutaway = false;

  constructor(parent: THREE.Group) {
    this.group.name = "Studio404CardboardBoxFrames3D";
    this.paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 4 } }, {
      color: "#f2e8d4", seed: 404, size: 512, unitsPerTile: 3.2, normalStrength: 2.2, fibres: 0.9, mottle: 0.05,
    });
    this.buildFloors();
    this.buildArchitecturalCards();
    this.buildPropsAndCurtains();
    parent.add(this.group);
  }

  private addHinge(
    node: THREE.Object3D,
    o: { x: number; y?: number; z: number; yaw?: number; delay?: number; size?: number; layer?: number; wave?: boolean; cutaway?: boolean },
  ): void {
    const h = hinge(node, { at: new THREE.Vector3(o.x, o.y ?? 0, o.z), yaw: o.yaw ?? 0, open: 1, size: o.size ?? 0.45, flat: -Math.PI * 0.499, delay: o.delay ?? 0 });
    h.group.rotation.order = "YXZ";
    h.pivot.rotation.order = "YXZ";
    if (o.cutaway) this.cutawayNodes.push(h.group);
    if (o.wave) {
      const wave = new WaveHinge(h.pivot, { zPos: o.z, baseY: o.y ?? 0, foldLayer: o.layer ?? 1, openDist: 10.8, closeBehindDist: 28, delay: o.delay ?? 0, restAngle: 0, flatAngle: -Math.PI * 0.499, windAmp: 0 });
      h.pivot.rotation.x = 0;
      wave.angle = 0;
      wave.isUp = true;
      this.waveHinges.push(wave);
    } else {
      this.paperHinges.push(h);
    }
    this.group.add(h.group);
  }

  private buildFloors(): void {
    const mat = paperMaterial({ color: "#cfc5b2", map: this.paper.map, normalMap: this.paper.normalMap, normalScale: 0.25 });
    const geo = new THREE.PlaneGeometry(96, 96);
    this.ownedMats.push(mat); this.ownedGeos.push(geo);
    const ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI * 0.5; ground.position.set(0, -0.82, 4); ground.receiveShadow = true;
    this.group.add(ground);

    const floorList = [{ w: 11.1, d: 11.15, x: 0, y: -0.02, z: -0.525, seed: 101, paint: paintMainStageFloor() }, ...S404_WING_FLOORS];
    for (const s of floorList) {
      const card = makeCard(centeredRect(s.w, s.d), {
        paper: this.paper, paint: s.paint, thickness: 0.036, edgeWidth: 0,
        contact: { amount: 0, height: 0 }, folds: ["bottom", "top", "left", "right"], back: false, pxPerUnit: s.seed === 101 ? 44 : 28, seed: s.seed,
      });
      card.rotation.x = -Math.PI * 0.5; card.position.set(s.x, s.y, s.z);
      card.castShadow = false; card.receiveShadow = true;
      this.group.add(card);
    }
  }

  private buildArchitecturalCards(): void {
    for (const p of S404_PLATFORMS) {
      const node = platform({ w: p.w, d: p.d, h: p.h, thickness: 0.048, edgeWidth: 0.025, paper: this.paper, seed: p.seed, support: p.support, paints: p.paints, print: { pxPerUnit: 40 } });
      this.addHinge(node, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, delay: p.delay, layer: 1 });
    }
    for (const w of S404_WALLS) {
      const card = makeCard(w.pts, { paper: this.paper, paint: paintCardboardWall(w.base, w.accent), thickness: 0.14, edgeWidth: 0.045, back: "kraft", holes: w.holes ?? null, folds: ["bottom"], pxPerUnit: 24, seed: w.seed });
      this.addHinge(card, { x: w.x, y: w.y, z: w.z, yaw: w.yaw, delay: w.delay, layer: w.layer, size: 0.55, cutaway: w.cutaway });
    }
    for (const pr of S404_PRISMS) {
      const node = prismFold(pr.fp, { h: pr.h, roof: "flat", center: true, paper: this.paper, seed: pr.seed, thickness: 0.055, edgeWidth: 0.03, paints: { wall: pr.wallPaint, roof: pr.roofPaint }, print: { pxPerUnit: 28 } });
      this.addHinge(node, { x: pr.x, z: pr.z, delay: pr.delay, layer: 2, wave: pr.useWave });
    }
  }

  private buildPropsAndCurtains(): void {
    const wingL = new THREE.Group();
    const wingR = new THREE.Group();
    wingL.rotation.order = "YXZ"; wingR.rotation.order = "YXZ";
    const cL = makeCard(P2shape.rect(1.45, 2.28), { paper: this.paper, paint: paintCurtainWing(), thickness: 0.045, edgeWidth: 0.03, back: "mirror", pxPerUnit: 32, seed: 401 });
    const cR = makeCard(P2shape.rect(1.45, 2.28), { paper: this.paper, paint: paintCurtainWing(), thickness: 0.045, edgeWidth: 0.03, back: "mirror", pxPerUnit: 32, seed: 402 });
    cL.position.x = 0.725; cR.position.x = -0.725;
    wingL.add(cL); wingR.add(cR);
    this.addHinge(wingL, { x: -5.25, z: -5.45, yaw: 0.18, delay: 0.16, layer: 1 });
    this.addHinge(wingR, { x: 5.25, z: -5.45, yaw: -0.18, delay: 0.16, layer: 1 });
    this.gateFolds.push(new GateFold(wingL, wingR, { zPos: -5.45, startOpenAhead: 24, fullOpenAhead: 12, closedAngle: 0.18, openAngle: 0.42 }));

    for (let i = 0; i < 4; i++) {
      const box = boxFold({
        w: 0.78, d: 0.72, wallH: 0.56, roofH: 0.12, overhang: 0.04, paper: this.paper, seed: 550 + i, thickness: 0.045, edgeWidth: 0.02,
        paints: { front: paintCardboardWall("#2f2b28", "#d4a85c"), gable: paintCardboardWall("#262220", "#8b9298"), roof: paintWoodPlanks("#3c3530", 3) }, print: { pxPerUnit: 32 },
      });
      this.addHinge(box, { x: 9.0, z: -4.2 + i * 0.96, yaw: -Math.PI * 0.5, delay: 0.14 + i * 0.03, layer: 1 });
    }
    const backPts = P2shape.roundedRect(0.64, 0.72, 0.12), seatPts = P2shape.rect(0.56, 0.36);
    for (let row = 0; row < 4; row++) {
      for (const sgn of [-1, 1]) {
        for (let s = 0; s < 4; s++) {
          const seat = layeredCard([
            { pts: backPts, z: 0, paint: (P: any) => { P.fill("#7b2625"); P.felt(0.75); } },
            { pts: seatPts, z: 0.16, paint: (P: any) => { P.fill("#983331"); P.felt(0.75); } },
          ], { paper: this.paper, thickness: 0.045, edgeWidth: 0.025, back: "mirror", pxPerUnit: 28, seed: 700 + row * 16 + s });
          this.addHinge(seat, { x: sgn * (1.85 + s * 0.88), y: -0.758, z: 8.6 + row * 1.45, yaw: Math.PI, delay: 0.05 + row * 0.03, layer: 1, cutaway: true });
        }
      }
    }
  }

  setFolded(folded: boolean, immediate = false): void {
    this.folded = folded;
    for (const h of this.paperHinges) immediate ? h.reset(folded ? 0 : 1) : h.set(folded ? 0 : 1, h.delay);
  }

  isFolded(): boolean { return this.folded; }

  update(_w: StageWorldId, cutaway: boolean, opts: { readonly dt?: number; readonly timeSec?: number; readonly foldFlat?: boolean } = {}): void {
    this.group.visible = true;
    const dt = Math.min(0.05, Math.max(0.001, opts.dt ?? 1 / 60)), t = opts.timeSec ?? 0;
    if (opts.foldFlat !== undefined && opts.foldFlat !== this.folded) this.setFolded(opts.foldFlat, false);
    if (cutaway !== this.lastCutaway) {
      this.lastCutaway = cutaway;
      for (const n of this.cutawayNodes) n.visible = !cutaway;
    }
    for (const h of this.paperHinges) h.update(dt);
    for (const w of this.waveHinges) w.update(dt, 0, t, this.folded);
    for (const g of this.gateFolds) g.update(dt, 0, this.folded);
  }

  dispose(): void {
    const geos = new Set(this.ownedGeos), mats = new Set(this.ownedMats), texs = new Set<THREE.Texture>([this.paper.map, this.paper.normalMap]);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) geos.add(m.geometry);
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) if (mat) {
        mats.add(mat);
        const r = mat as unknown as Record<string, THREE.Texture | undefined>;
        for (const k of ["map", "normalMap", "emissiveMap"]) if (r[k]) texs.add(r[k]!);
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const tx of texs) tx.dispose();
    this.paperHinges.length = 0; this.waveHinges.length = 0; this.gateFolds.length = 0;
    this.group.removeFromParent();
  }
}
