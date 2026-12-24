import * as THREE from "three";
import { buildPapercraftHorse } from "./caravanHorse.ts";
import { buildCaravanScenery, CAROUSEL_RADIUS, type CaravanScenery } from "./caravanScenery.ts";
import { buildCaravanTree, type CaravanTreeHandle } from "./caravanTree.ts";

export interface CaravanRig extends CaravanScenery {
  readonly group: THREE.Group;
  readonly orbitPivot: THREE.Group;
  readonly wagonGroup: THREE.Group;
  readonly horseGroup: THREE.Group;
  readonly horseReady: Promise<void>;
  readonly stepHorse: (beat: number, dt: number, active: boolean, isGallop: boolean) => void;
  readonly riderMount: THREE.Group;
  readonly wheels: readonly THREE.Group[];
  readonly hornMat: THREE.MeshStandardMaterial;
  readonly dustGroup: THREE.Group;
  readonly tree: CaravanTreeHandle;
}

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

function buildWheel(radius: number, woodMat: THREE.Material, brassMat: THREE.Material, track: TrackFn): THREE.Group {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(radius, radius * 0.12, 8, 22)), woodMat);
  rim.name = "WheelRim";
  rim.castShadow = true;
  const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, 0.14, 12)), brassMat);
  hub.name = "WheelHub";
  hub.rotation.x = Math.PI / 2;
  g.add(rim, hub);
  const spokeGeo = track(new THREE.BoxGeometry(radius * 1.85, radius * 0.09, 0.05));
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(spokeGeo, woodMat);
    spoke.name = `WheelSpoke_${i}`;
    spoke.rotation.z = (i * Math.PI) / 4;
    spoke.castShadow = true;
    g.add(spoke);
  }
  return g;
}

function buildWagonAssembly(grainTex: THREE.Texture, track: TrackFn) {
  const wagonGroup = new THREE.Group();
  wagonGroup.name = "WagonGroup";
  const woodMat = track(new THREE.MeshStandardMaterial({ name: "CaravanWoodMat", color: 0x9b5434, bumpMap: grainTex, bumpScale: 0.014, roughness: 0.9 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ name: "CaravanTrimMat", color: 0xf4e7cc, bumpMap: grainTex, bumpScale: 0.012, roughness: 0.92 }));
  const bannerMat = track(new THREE.MeshStandardMaterial({ name: "CaravanBannerMat", color: 0xb93c34, roughness: 0.88 }));
  const brassMat = track(new THREE.MeshStandardMaterial({ name: "CaravanBrassMat", color: 0xe3b85d, metalness: 0.55, roughness: 0.35 }));

  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 0.22, 1.56)), woodMat);
  deck.name = "WagonDeck"; deck.position.set(-0.35, 0.88, 0); deck.castShadow = true; deck.receiveShadow = true;
  const sideBack = new THREE.Mesh(track(new THREE.BoxGeometry(4.32, 0.66, 0.1)), woodMat);
  sideBack.name = "WagonSideBack"; sideBack.position.set(-0.35, 1.29, -0.74); sideBack.castShadow = true;
  const sideFront = new THREE.Mesh(track(new THREE.BoxGeometry(4.32, 0.32, 0.1)), trimMat);
  sideFront.name = "WagonSideFront"; sideFront.position.set(-0.35, 1.1, 0.74); sideFront.castShadow = true;
  const banner = new THREE.Mesh(track(new THREE.BoxGeometry(4.06, 0.15, 0.04)), bannerMat);
  banner.name = "WagonBanner"; banner.position.set(-0.35, 0.95, 0.8);

  const hitchGeo = track(new THREE.BoxGeometry(1.15, 0.08, 0.08));
  for (const [label, hz] of [["R", -0.32], ["L", 0.32]] as const) {
    const shaft = new THREE.Mesh(hitchGeo, woodMat);
    shaft.name = `HitchShaft_${label}`; shaft.position.set(2.12, 0.92, hz); shaft.castShadow = true; wagonGroup.add(shaft);
  }
  const hornMat = track(new THREE.MeshStandardMaterial({ name: "HitchHornMat", color: 0xf4cf71, emissive: 0xffc647, emissiveIntensity: 0.55, roughness: 0.3 }));
  const hornRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.22, 0.05, 10, 20)), hornMat);
  hornRing.name = "HitchHorn"; hornRing.position.set(1.98, 1.24, 0.76);
  const hornPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.035, 0.28, 8)), brassMat);
  hornPost.name = "HitchHornPost"; hornPost.position.set(1.98, 1.0, 0.76);
  wagonGroup.add(hornRing, hornPost);

  const wheels: THREE.Group[] = [];
  const wheelSpecs = [[-1.78, 0.84, 0.56, "Wheel_Wagon_Rear_L"], [0.98, 0.84, 0.52, "Wheel_Wagon_Front_L"], [-1.78, -0.84, 0.56, "Wheel_Wagon_Rear_R"], [0.98, -0.84, 0.52, "Wheel_Wagon_Front_R"]] as const;
  for (const [wx, wz, r, label] of wheelSpecs) {
    const w = buildWheel(r, woodMat, brassMat, track);
    w.name = label; w.position.set(wx, r, wz); wagonGroup.add(w); wheels.push(w);
  }
  const riderMount = new THREE.Group();
  riderMount.name = "RiderMount"; riderMount.position.set(0, 0.99, 0);
  wagonGroup.add(deck, sideBack, sideFront, banner, riderMount);
  return { wagonGroup, riderMount, wheels, hornMat };
}

export function buildCaravanRig(loader: THREE.TextureLoader, grainTex: THREE.Texture, track: TrackFn): CaravanRig {
  const group = new THREE.Group();
  group.name = "CaravanSet";
  const scenery = buildCaravanScenery(group, loader, grainTex, track);
  const tree = buildCaravanTree(group, grainTex, track);
  const orbitPivot = new THREE.Group(); orbitPivot.name = "OrbitPivot";
  const orbitCarrier = new THREE.Group(); orbitCarrier.name = "OrbitCarrier";
  orbitCarrier.position.set(0, 0, CAROUSEL_RADIUS);
  orbitPivot.add(orbitCarrier);

  const { wagonGroup, riderMount, wheels, hornMat } = buildWagonAssembly(grainTex, track);
  const dustGroup = new THREE.Group(); dustGroup.name = "DustGroup";
  const dustMat = track(new THREE.MeshStandardMaterial({ name: "DustPuffMat", color: 0xf7efe1, roughness: 0.96 }));
  for (const [i, [dx, dy, dr]] of ([[0, 0.24, 0.2], [-0.26, 0.34, 0.16], [-0.48, 0.2, 0.12]] as const).entries()) {
    const puff = new THREE.Mesh(track(new THREE.IcosahedronGeometry(dr, 1)), dustMat);
    puff.name = `DustPuff_${i}`; puff.position.set(dx, dy, 0.15); dustGroup.add(puff);
  }
  dustGroup.position.set(-2.95, 0.08, 0);

  const horse = buildPapercraftHorse(Math.max(4, grainTex.anisotropy || 4), track);
  const horseGroup = horse.group;
  horseGroup.scale.setScalar(0.95);
  horseGroup.position.set(2.92, 0.04, -0.22);
  horseGroup.rotation.y = 0.28;
  orbitCarrier.add(wagonGroup, horseGroup, dustGroup);
  group.add(orbitPivot);
  return {
    group, orbitPivot, wagonGroup, horseGroup,
    horseReady: horse.ready, stepHorse: horse.step,
    riderMount, wheels, hornMat, dustGroup, tree, ...scenery,
  };
}
