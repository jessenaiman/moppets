/**
 * S-48: Cardboard-First DU-Scaled Assembly of Studio 404 (`studio-404-du-map/v1`).
 *
 * Builds a 1:1 millimeter-accurate (`100 DU = 0.254 m`) Track B corrugated-cardboard maquette
 * of all 11 Studio 404 Zones (`LOC-01`..`LOC-11`) and 4 Moppet Action Spaces (`ACT-01`..`ACT-04`)
 * with:
 *  - Flush `Y = 0` (`1F`), `Y = +640 DU` (`2F` w/ support stanchions), and `Y = -75/-340 DU` (`B1`)
 *    support chains — zero floating parts, zero `THREE.ShaderMaterial`.
 *  - Crisp dark ink `EdgesGeometry` outlines, `#C89F70` kraft bevel rims, and circular `#C99A56`
 *    brass paper-brad pivot pins.
 *  - 2 wheeled `180×360 DU` A-frame flat wagons in `ACT-03` Scene Dock wired into `Move Set (G)`.
 *  - Toggleable `100 DU` (`0.254 m`) floor grid + `70/100/200 DU` cast scale bars (`setDuFitDebugVisible`).
 *  - Strictly isolated to `studio-404` show worlds (never renders in `Old MacDonald's Farm`).
 */
import * as THREE from "three";
import { getShowWorldForStage } from "../mapLocations.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import {
  duToMeters,
  STUDIO_404_CAST_SCALE_ANCHORS_DU,
  STUDIO_404_DU_ACTION_SPACES,
  STUDIO_404_DU_SCALE,
  STUDIO_404_DU_ZONES,
} from "./studio404DuMap.ts";

export interface Studio404DuMaquetteTelemetry {
  readonly visible: boolean;
  readonly duFitDebugVisible: boolean;
  readonly worldId: StageWorldId;
  readonly zoneCount: number;
  readonly actionSpaceCount: number;
  readonly movableWagonCount: number;
  readonly metersPer100Du: number;
}

export interface Studio404DuMaquetteController {
  isVisible(): boolean;
  setVisible(visible: boolean): void;
  isDuFitDebugVisible(): boolean;
  setDuFitDebugVisible(visible: boolean): void;
  getTelemetry(): Studio404DuMaquetteTelemetry;
}

export interface MovableWagonMount {
  readonly id: string;
  readonly label: string;
  readonly group: THREE.Group;
  readonly defaultX: number;
  readonly defaultZ: number;
  readonly defaultRotY: number;
  readonly width: number;
  readonly depth: number;
}

export class Studio404CardboardMaquette3D implements Studio404DuMaquetteController {
  readonly group = new THREE.Group();
  private readonly maquetteGroup = new THREE.Group();
  private readonly duFitGroup = new THREE.Group();
  private readonly wagonMounts: MovableWagonMount[] = [];
  private activeWorldId: StageWorldId = "theater";
  private maquetteVisible = false;
  private duFitDebugVisible = false;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly kraftMat: THREE.MeshStandardMaterial;
  private readonly cardstockMat: THREE.MeshStandardMaterial;
  private readonly slateDeckMat: THREE.MeshStandardMaterial;
  private readonly timberPlankMat: THREE.MeshStandardMaterial;
  private readonly crimsonDrapeMat: THREE.MeshStandardMaterial;
  private readonly brassPinMat: THREE.MeshStandardMaterial;
  private readonly steelMat: THREE.MeshStandardMaterial;
  private readonly crtGlowMat: THREE.MeshStandardMaterial;
  private readonly onAirGlowMat: THREE.MeshStandardMaterial;
  private readonly footlightGlowMat: THREE.MeshStandardMaterial;
  private readonly inkEdgeMat: THREE.LineBasicMaterial;

  constructor(parentRoot: THREE.Group) {
    this.group.name = "Studio404CardboardMaquette3D";
    parentRoot.add(this.group);

    this.maquetteGroup.name = "DuCardboardMaquette";
    this.maquetteGroup.visible = false;
    this.duFitGroup.name = "DuFitClearanceOverlay";
    this.duFitGroup.visible = false;
    this.group.add(this.maquetteGroup, this.duFitGroup);

    this.kraftMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#C89F70", roughness: 0.9, metalness: 0.02 }),
    );
    this.cardstockMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#DFC39B", roughness: 0.86, metalness: 0.02 }),
    );
    this.slateDeckMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#5D5750", roughness: 0.92, metalness: 0.04 }),
    );
    this.timberPlankMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#594332", roughness: 0.84, metalness: 0.04 }),
    );
    this.crimsonDrapeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#7B1E26", roughness: 0.88, metalness: 0.02 }),
    );
    this.brassPinMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#C99A56", roughness: 0.32, metalness: 0.78 }),
    );
    this.steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#4A525D", roughness: 0.45, metalness: 0.72 }),
    );
    this.crtGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#1B4332",
        emissive: "#34D399",
        emissiveIntensity: 1.35,
        roughness: 0.35,
      }),
    );
    this.onAirGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#7F1D1D",
        emissive: "#EF4444",
        emissiveIntensity: 1.5,
        roughness: 0.35,
      }),
    );
    this.footlightGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#92400E",
        emissive: "#FFCF7A",
        emissiveIntensity: 1.65,
        roughness: 0.25,
      }),
    );
    this.inkEdgeMat = this.trackMat(
      new THREE.LineBasicMaterial({ color: "#221712", transparent: true, opacity: 0.82 }),
    );

    this.buildZones();
    this.buildActionSpaces();
    this.buildDuFitOverlay();
    this.syncVisibility();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private addCardboardBox(
    parent: THREE.Object3D,
    wDU: number,
    hDU: number,
    dDU: number,
    xDU: number,
    yBaseDU: number,
    zDU: number,
    mat: THREE.Material,
    name: string,
  ): THREE.Mesh {
    const w = duToMeters(wDU);
    const h = duToMeters(hDU);
    const d = duToMeters(dDU);
    const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(duToMeters(xDU), duToMeters(yBaseDU) + h * 0.5, duToMeters(zDU));
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edges = this.trackGeo(new THREE.EdgesGeometry(geo));
    const outline = new THREE.LineSegments(edges, this.inkEdgeMat);
    mesh.add(outline);
    parent.add(mesh);
    return mesh;
  }

  private addBrassPin(parent: THREE.Object3D, xDU: number, yDU: number, zDU: number): void {
    const pinGeo = this.trackGeo(new THREE.CylinderGeometry(duToMeters(8), duToMeters(8), duToMeters(4), 12));
    const pin = new THREE.Mesh(pinGeo, this.brassPinMat);
    pin.position.set(duToMeters(xDU), duToMeters(yDU), duToMeters(zDU));
    parent.add(pin);
  }

  private buildZones(): void {
    // LOC-01 Open Soundstage Deck (1200 x 900 DU slab flush at top Y=0)
    this.addCardboardBox(this.maquetteGroup, 1200, 12, 900, 0, -12, 0, this.slateDeckMat, "LOC-01-deck");
    // Scarred timber plank inlay inside LOC-01
    this.addCardboardBox(this.maquetteGroup, 1020, 4, 720, 0, -4, -10, this.timberPlankMat, "LOC-01-planks");

    // LOC-02 Stage-Left Control Booth (-760, 0, -80)
    const booth = new THREE.Group();
    booth.name = "LOC-02-ControlBooth";
    this.addCardboardBox(booth, 320, 560, 520, -760, 0, -80, this.kraftMat, "LOC-02-shell");
    this.addCardboardBox(booth, 180, 55, 28, -620, 420, -80, this.onAirGlowMat, "LOC-02-ON-AIR");
    this.addCardboardBox(booth, 64, 160, 180, -615, 0, -210, this.steelMat, "LOC-02-D140-patch");
    this.maquetteGroup.add(booth);

    // LOC-03 Centered Wooden Drum Riser & 4-Bay 1990s CRT Wall (0, 0, -340)
    const crtBay = new THREE.Group();
    crtBay.name = "LOC-03-RiserAndCRTs";
    this.addCardboardBox(crtBay, 260, 24, 150, 0, 0, -250, this.timberPlankMat, "LOC-03-riser");
    this.addCardboardBox(crtBay, 620, 420, 140, 0, 0, -390, this.kraftMat, "LOC-03-crt-wall");
    for (let i = 0; i < 4; i++) {
      const cx = -210 + i * 140;
      this.addCardboardBox(crtBay, 105, 85, 24, cx, 180, -315, this.crtGlowMat, `LOC-03-crt-${i}`);
    }
    this.maquetteGroup.add(crtBay);

    // LOC-04 Stage-Right Caretaker Workbench & AV Cart Wing (760, 0, -100)
    const bench = new THREE.Group();
    bench.name = "LOC-04-Workbench";
    this.addCardboardBox(bench, 300, 300, 110, 760, 0, -100, this.kraftMat, "LOC-04-bench");
    this.addCardboardBox(bench, 120, 160, 90, 680, 0, 60, this.steelMat, "LOC-04-av-cart");
    this.maquetteGroup.add(bench);

    // LOC-05 Auditorium Seating (404-Seat Fan) & Twin Stairwell Doors (0, 0, 1150)
    this.addCardboardBox(this.maquetteGroup, 1600, 12, 1200, 0, -12, 1150, this.cardstockMat, "LOC-05-auditorium");
    this.addCardboardBox(this.maquetteGroup, 420, 640, 40, 0, 0, 1740, this.kraftMat, "LOC-05-doors");

    // LOC-06 Outer 1920s Art-Deco Grand Theatre Lobby (0, 0, 2050)
    this.addCardboardBox(this.maquetteGroup, 1200, 14, 600, 0, -14, 2050, this.cardstockMat, "LOC-06-lobby");

    // LOC-07 Club 404 Road-Case Sanctuary (2F: Y=+640 DU) + support stanchions to Y=0
    const club = new THREE.Group();
    club.name = "LOC-07-Club404";
    this.addCardboardBox(club, 520, 24, 360, 620, 640, -480, this.kraftMat, "LOC-07-deck");
    this.addCardboardBox(club, 28, 640, 28, 380, 0, -640, this.steelMat, "LOC-07-post-l");
    this.addCardboardBox(club, 28, 640, 28, 860, 0, -640, this.steelMat, "LOC-07-post-r");
    this.maquetteGroup.add(club);

    // LOC-08 The Spark Pit (B1: Y=-340 DU)
    this.addCardboardBox(this.maquetteGroup, 680, 24, 480, 520, -340, -80, this.slateDeckMat, "LOC-08-spark-pit");

    // LOC-09 The Quiet Box (1F Rear-Left: -780, 0, -460)
    this.addCardboardBox(this.maquetteGroup, 280, 360, 260, -780, 0, -460, this.cardstockMat, "LOC-09-quiet-box");

    // LOC-10 2F Riveted Steel Catwalk Ring (Y=+640 DU) + corner support stanchions
    const catwalk = new THREE.Group();
    catwalk.name = "LOC-10-Catwalk";
    this.addCardboardBox(catwalk, 1520, 24, 160, 0, 640, -580, this.steelMat, "LOC-10-rear-bridge");
    this.addCardboardBox(catwalk, 160, 24, 960, -680, 640, -180, this.steelMat, "LOC-10-left-arm");
    this.addCardboardBox(catwalk, 160, 24, 960, 680, 640, -180, this.steelMat, "LOC-10-right-arm");
    this.addCardboardBox(catwalk, 28, 640, 28, -740, 0, -640, this.steelMat, "LOC-10-col-l");
    this.addCardboardBox(catwalk, 28, 640, 28, 740, 0, -640, this.steelMat, "LOC-10-col-r");
    this.maquetteGroup.add(catwalk);

    // LOC-11 The Deep Stacks & Twin Brass Pneumatic Tubes (B1 Rear: -140, -340, -680)
    this.addCardboardBox(this.maquetteGroup, 960, 24, 360, -140, -340, -680, this.slateDeckMat, "LOC-11-deep-stacks");
    this.addCardboardBox(this.maquetteGroup, 36, 340, 36, -320, -340, -560, this.brassPinMat, "LOC-11-tube-l");
    this.addCardboardBox(this.maquetteGroup, 36, 340, 36, 40, -340, -560, this.brassPinMat, "LOC-11-tube-r");
  }

  private buildActionSpaces(): void {
    // ACT-01 Curtain Wings & Launchpad Alley (-560, 0, 240)
    const act01 = new THREE.Group();
    act01.name = "ACT-01-LaunchpadAlley";
    this.addCardboardBox(act01, 40, 480, 300, -650, 0, 240, this.crimsonDrapeMat, "ACT-01-drape");
    this.addCardboardBox(act01, 140, 55, 22, -560, 0, 120, this.onAirGlowMat, "ACT-01-standby-go");
    this.addBrassPin(act01, -560, 57, 120);
    this.maquetteGroup.add(act01);

    // ACT-02 Front Apron, 45 DU Footlights, 52 DU Wedge Monitors & Camera-1 Dolly Track (0, 0, 430)
    const act02 = new THREE.Group();
    act02.name = "ACT-02-FrontApron";
    for (const fx of [-360, -180, 0, 180, 360]) {
      this.addCardboardBox(act02, 42, 45, 36, fx, 0, 415, this.footlightGlowMat, `ACT-02-footlight-${fx}`);
    }
    for (const wx of [-240, 240]) {
      this.addCardboardBox(act02, 72, 52, 48, wx, 0, 365, this.kraftMat, `ACT-02-wedge-${wx}`);
    }
    // Steel Camera-1 dolly track (X: -540..+540 DU, Z: +460 DU)
    this.addCardboardBox(act02, 1080, 14, 16, 0, 0, 450, this.steelMat, "ACT-02-dolly-rail-a");
    this.addCardboardBox(act02, 1080, 14, 16, 0, 0, 475, this.steelMat, "ACT-02-dolly-rail-b");
    // Spark Pit front trapdoor (90 x 90 DU at X: +220, Z: +360)
    this.addCardboardBox(act02, 90, 6, 90, 220, 0, 360, this.brassPinMat, "ACT-02-trapdoor");
    this.maquetteGroup.add(act02);

    // ACT-03 Scene Dock & 2 Wheeled A-Frame Flat Wagons (820, 0, 240)
    const act03 = new THREE.Group();
    act03.name = "ACT-03-SceneDock";
    this.addCardboardBox(act03, 90, 560, 360, 930, 0, 240, this.timberPlankMat, "ACT-03-flat-rack");

    for (const [idx, wId, label, wx, wz] of [
      [0, "du-flat-wagon-a", "Scene Dock Flat Wagon A", 770, 150],
      [1, "du-flat-wagon-b", "Scene Dock Flat Wagon B", 770, 330],
    ] as const) {
      const wagon = new THREE.Group();
      wagon.name = wId;
      const mx = duToMeters(wx);
      const mz = duToMeters(wz);
      wagon.position.set(mx, 0, mz);
      // 180 x 360 DU wheeled A-frame flat wagon built around local origin
      this.addCardboardBox(wagon, 160, 22, 180, 0, 14, 0, this.timberPlankMat, `${wId}-base`);
      this.addCardboardBox(wagon, 18, 360, 160, 0, 36, 0, this.cardstockMat, `${wId}-flat`);
      this.addBrassPin(wagon, 0, 398, 0);
      this.maquetteGroup.add(wagon);

      this.wagonMounts.push({
        id: wId,
        label,
        group: wagon,
        defaultX: mx,
        defaultZ: mz,
        defaultRotY: idx === 0 ? 0.08 : -0.06,
        width: duToMeters(180),
        depth: duToMeters(200),
      });
    }
    this.maquetteGroup.add(act03);

    // ACT-04 Floor-Pocket Cable Subway (0, -75, 110) + 3 Hinged Brass Lids (56x56 DU)
    const act04 = new THREE.Group();
    act04.name = "ACT-04-CableSubway";
    this.addCardboardBox(act04, 1320, 75, 110, 0, -75, 110, this.slateDeckMat, "ACT-04-trench");
    for (const lx of [-340, 0, 340]) {
      this.addCardboardBox(act04, 56, 4, 56, lx, 0, 110, this.brassPinMat, `ACT-04-lid-${lx}`);
      this.addBrassPin(act04, lx - 22, 5, 110);
    }
    this.maquetteGroup.add(act04);
  }

  private buildDuFitOverlay(): void {
    // 100 DU (0.254 m) floor grid ticks across X: [-1200..1200 DU], Z: [-800..1200 DU]
    const stepM = duToMeters(100);
    const minX = -12;
    const maxX = 12;
    const minZ = -8;
    const maxZ = 12;
    const pts: number[] = [];
    for (let ix = minX; ix <= maxX; ix++) {
      const x = ix * stepM;
      pts.push(x, 0.015, minZ * stepM, x, 0.015, maxZ * stepM);
    }
    for (let iz = minZ; iz <= maxZ; iz++) {
      const z = iz * stepM;
      pts.push(minX * stepM, 0.015, z, maxX * stepM, 0.015, z);
    }
    const gridGeo = this.trackGeo(new THREE.BufferGeometry());
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const gridMat = this.trackMat(
      new THREE.LineBasicMaterial({ color: "#62f7ff", transparent: true, opacity: 0.42 }),
    );
    this.duFitGroup.add(new THREE.LineSegments(gridGeo, gridMat));

    // Cast Scale Reference Bars: Moonbell (70 DU), Tabby (100 DU), Gruff (200 DU)
    const anchors = [
      { id: "moonbell-70du", du: STUDIO_404_CAST_SCALE_ANCHORS_DU.moonbell.du, xDU: -240, color: "#9ccfd1" },
      { id: "tabby-100du", du: STUDIO_404_CAST_SCALE_ANCHORS_DU.tabby.du, xDU: -160, color: "#f2c15a" },
      { id: "gruff-200du", du: STUDIO_404_CAST_SCALE_ANCHORS_DU.gruff.du, xDU: -80, color: "#e07a5f" },
    ] as const;

    for (const a of anchors) {
      const h = duToMeters(a.du);
      const geo = this.trackGeo(new THREE.BoxGeometry(duToMeters(18), h, duToMeters(18)));
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: a.color, transparent: true, opacity: 0.88 }),
      );
      const bar = new THREE.Mesh(geo, mat);
      bar.name = `DuScaleBar:${a.id}`;
      bar.position.set(duToMeters(a.xDU), h * 0.5, duToMeters(350));
      this.duFitGroup.add(bar);
    }

    // Zone footprint wireframe outlines for LOC-01..LOC-11 & ACT-01..ACT-04
    const zoneWireMat = this.trackMat(
      new THREE.LineBasicMaterial({ color: "#ffd27d", transparent: true, opacity: 0.65 }),
    );
    for (const z of [...STUDIO_404_DU_ZONES, ...STUDIO_404_DU_ACTION_SPACES]) {
      const geo = this.trackGeo(
        new THREE.EdgesGeometry(
          new THREE.BoxGeometry(duToMeters(z.sizeDU[0]), duToMeters(z.sizeDU[1]), duToMeters(z.sizeDU[2])),
        ),
      );
      const wire = new THREE.LineSegments(geo, zoneWireMat);
      wire.position.set(
        duToMeters(z.centerDU[0]),
        duToMeters(z.centerDU[1]) + duToMeters(z.sizeDU[1]) * 0.5,
        duToMeters(z.centerDU[2]),
      );
      this.duFitGroup.add(wire);
    }
  }

  getMovableWagonMounts(): readonly MovableWagonMount[] {
    return this.wagonMounts;
  }

  setActiveWorld(worldId: StageWorldId): void {
    if (this.activeWorldId !== worldId) {
      this.activeWorldId = worldId;
      this.syncVisibility();
    }
  }

  private syncVisibility(): void {
    const isStudio404 = getShowWorldForStage(this.activeWorldId) === "studio-404";
    this.group.visible = isStudio404;
    this.maquetteGroup.visible = isStudio404 && this.maquetteVisible;
    this.duFitGroup.visible = isStudio404 && this.duFitDebugVisible;
  }

  isVisible(): boolean {
    return this.maquetteVisible;
  }

  setVisible(visible: boolean): void {
    this.maquetteVisible = Boolean(visible);
    this.syncVisibility();
  }

  isDuFitDebugVisible(): boolean {
    return this.duFitDebugVisible;
  }

  setDuFitDebugVisible(visible: boolean): void {
    this.duFitDebugVisible = Boolean(visible);
    this.syncVisibility();
  }

  getTelemetry(): Studio404DuMaquetteTelemetry {
    return {
      visible: this.maquetteVisible,
      duFitDebugVisible: this.duFitDebugVisible,
      worldId: this.activeWorldId,
      zoneCount: STUDIO_404_DU_ZONES.length,
      actionSpaceCount: STUDIO_404_DU_ACTION_SPACES.length,
      movableWagonCount: this.wagonMounts.length,
      metersPer100Du: STUDIO_404_DU_SCALE.metersPer100DU,
    };
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
