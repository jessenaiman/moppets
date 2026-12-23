import * as THREE from "three";
import { buildCaravanCaboose } from "./caravanCaboose.ts";
import { buildCaravanScenery, type CaravanScenery } from "./caravanScenery.ts";

export interface CaravanRig extends CaravanScenery {
  readonly group: THREE.Group;
  readonly wagonGroup: THREE.Group;
  readonly horseGroup: THREE.Group;
  readonly riderMount: THREE.Group;
  readonly wheels: readonly THREE.Group[];
  readonly hornMat: THREE.MeshStandardMaterial;
  readonly dustGroup: THREE.Group;
}

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

function buildWheel(radius: number, woodMat: THREE.Material, brassMat: THREE.Material, track: TrackFn): THREE.Group {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(radius, radius * 0.12, 8, 22)), woodMat);
  rim.name = "WheelRim"; rim.castShadow = true;
  const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, 0.14, 12)), brassMat);
  hub.name = "WheelHub"; hub.rotation.x = Math.PI / 2;
  g.add(rim, hub);
  const spokeGeo = track(new THREE.BoxGeometry(radius * 1.85, radius * 0.09, 0.05));
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(spokeGeo, woodMat);
    spoke.name = `WheelSpoke_${i}`; spoke.rotation.z = (i * Math.PI) / 4; spoke.castShadow = true; g.add(spoke);
  }
  return g;
}

function addHorseDetails(g: THREE.Group, grainTex: THREE.Texture, track: TrackFn): void {
  const maneMat = track(new THREE.MeshStandardMaterial({ color: 0x8f3e2d, bumpMap: grainTex, bumpScale: 0.012, roughness: 0.86 }));
  const leatherMat = track(new THREE.MeshStandardMaterial({ color: 0x5c3621, roughness: 0.9 }));
  const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xe3b85d, metalness: 0.55, roughness: 0.35 }));
  const eyeMat = track(new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.7 }));
  const whiteMat = track(new THREE.MeshStandardMaterial({ color: 0xf4ead4, roughness: 0.9 }));
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xdfa745, roughness: 0.85 }));

  // Stepped 3-layer cut-paper mane segments for unmistakable handcrafted horse silhouette.
  for (const [mx, my, mh, mr] of [[0.46, 1.68, 0.22, -0.35], [0.36, 1.5, 0.24, -0.45], [0.24, 1.34, 0.2, -0.58]] as const) {
    const tuft = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, mh, 0.13)), maneMat);
    tuft.position.set(mx, my, 0); tuft.rotation.z = mr; tuft.castShadow = true; g.add(tuft);
  }
  const earGeo = track(new THREE.ConeGeometry(0.08, 0.22, 4));
  const earL = new THREE.Mesh(earGeo, maneMat); earL.position.set(0.68, 1.85, 0.09);
  const earR = earL.clone(); earR.position.z = -0.09;
  const tail = new THREE.Mesh(track(new THREE.ConeGeometry(0.12, 0.58, 5)), maneMat);
  tail.position.set(-0.76, 1.0, 0); tail.rotation.z = 0.74;

  // Painted eyes with cream backing + nostril dots + rope halter/bridle + brass nose ring.
  const eyeWGeo = track(new THREE.SphereGeometry(0.048, 8, 8));
  const pupilGeo = track(new THREE.SphereGeometry(0.026, 8, 8));
  const nosGeo = track(new THREE.SphereGeometry(0.018, 6, 6));
  for (const s of [-1, 1] as const) {
    const ew = new THREE.Mesh(eyeWGeo, whiteMat); ew.position.set(0.92, 1.67, s * 0.155);
    const ep = new THREE.Mesh(pupilGeo, eyeMat); ep.position.set(0.945, 1.67, s * 0.18);
    const ns = new THREE.Mesh(nosGeo, eyeMat); ns.position.set(1.12, 1.58, s * 0.1);
    const rein = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.036, 0.036)), leatherMat);
    rein.position.set(0.08, 1.52, s * 0.21); rein.rotation.z = 0.04;
    g.add(ew, ep, ns, rein);
  }
  const halter = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.36, 0.36)), leatherMat);
  halter.position.set(0.98, 1.59, 0); halter.rotation.z = -0.25;
  const noseRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.07, 0.016, 8, 14)), brassMat);
  noseRing.position.set(1.06, 1.46, 0); noseRing.rotation.y = Math.PI / 2;
  const trim = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.06, 0.6)), goldMat);
  trim.position.set(-0.04, 0.98, 0);
  g.add(earL, earR, tail, halter, noseRing, trim);
}

function buildCardstockHorse(grainTex: THREE.Texture, track: TrackFn): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = track(new THREE.MeshStandardMaterial({ color: 0xe6cfa8, bumpMap: grainTex, bumpScale: 0.014, roughness: 0.92 }));
  const saddleMat = track(new THREE.MeshStandardMaterial({ color: 0x2d7f76, bumpMap: grainTex, bumpScale: 0.012, roughness: 0.85 }));
  const rockerMat = track(new THREE.MeshStandardMaterial({ color: 0xb65c3e, roughness: 0.88 }));

  const rocker = new THREE.Mesh(track(new THREE.TorusGeometry(1.18, 0.06, 8, 24, Math.PI * 0.56)), rockerMat);
  rocker.name = "HorseRocker"; rocker.rotation.z = Math.PI * 1.22; rocker.position.set(0, 1.12, 0); rocker.castShadow = true;
  const legGeo = track(new THREE.BoxGeometry(0.16, 0.72, 0.14));
  for (const [lx, rot] of [[-0.42, 0.18], [0.42, -0.18]] as const) {
    const legL = new THREE.Mesh(legGeo, bodyMat); legL.position.set(lx, 0.55, 0.18); legL.rotation.z = rot; legL.castShadow = true;
    const legR = legL.clone(); legR.position.z = -0.18; g.add(legL, legR);
  }
  const torso = new THREE.Mesh(track(new THREE.BoxGeometry(1.22, 0.56, 0.52)), bodyMat);
  torso.name = "HorseTorso"; torso.position.set(0, 0.98, 0); torso.castShadow = true;
  const saddle = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.34, 0.58)), saddleMat);
  saddle.name = "HorseSaddle"; saddle.position.set(-0.04, 1.12, 0); saddle.castShadow = true;
  const neck = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.68, 0.34)), bodyMat);
  neck.name = "HorseNeck"; neck.position.set(0.56, 1.38, 0); neck.rotation.z = -0.45; neck.castShadow = true;
  const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.32, 0.32)), bodyMat);
  head.name = "HorseHead"; head.position.set(0.86, 1.62, 0); head.rotation.z = -0.25; head.castShadow = true;
  g.name = "CardboardHorse";
  g.add(rocker, torso, saddle, neck, head);
  addHorseDetails(g, grainTex, track);
  return g;
}

export function buildCaravanRig(loader: THREE.TextureLoader, grainTex: THREE.Texture, track: TrackFn): CaravanRig {
  const group = new THREE.Group(); group.name = "CaravanSet";
  const scenery = buildCaravanScenery(group, loader, grainTex, track);

  const wagonGroup = new THREE.Group(); wagonGroup.name = "WagonGroup";
  const woodMat = track(new THREE.MeshStandardMaterial({ name: "CaravanWoodMat", color: 0x9b5434, bumpMap: grainTex, bumpScale: 0.014, roughness: 0.9 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ name: "CaravanTrimMat", color: 0xf4e7cc, bumpMap: grainTex, bumpScale: 0.012, roughness: 0.92 }));
  const bannerMat = track(new THREE.MeshStandardMaterial({ name: "CaravanBannerMat", color: 0xb93c34, roughness: 0.88 }));
  const brassMat = track(new THREE.MeshStandardMaterial({ name: "CaravanBrassMat", color: 0xe3b85d, metalness: 0.55, roughness: 0.35 }));

  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.24, 1.85)), woodMat);
  deck.name = "WagonDeck"; deck.position.set(-1.05, 0.88, 0); deck.castShadow = true; deck.receiveShadow = true;
  const sideBack = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 0.72, 0.1)), woodMat);
  sideBack.name = "WagonSideBack"; sideBack.position.set(-1.05, 1.32, -0.88); sideBack.castShadow = true;
  const sideFront = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 0.36, 0.1)), trimMat);
  sideFront.name = "WagonSideFront"; sideFront.position.set(-1.05, 1.12, 0.88); sideFront.castShadow = true;
  const banner = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 0.16, 0.04)), bannerMat);
  banner.name = "WagonBanner"; banner.position.set(-1.05, 0.96, 0.94);

  const hitchGeo = track(new THREE.BoxGeometry(1.7, 0.08, 0.08));
  for (const [label, hz] of [["R", -0.36], ["L", 0.36]] as const) {
    const shaft = new THREE.Mesh(hitchGeo, woodMat);
    shaft.name = `HitchShaft_${label}`; shaft.position.set(2.45, 0.94, hz); shaft.castShadow = true; wagonGroup.add(shaft);
  }
  // Horn ring moved forward onto front hitch rail so Gruff is completely unobstructed.
  const hornMat = track(new THREE.MeshStandardMaterial({ name: "HitchHornMat", color: 0xf4cf71, emissive: 0xffc647, emissiveIntensity: 0.55, roughness: 0.3 }));
  const hornRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.055, 10, 20)), hornMat);
  hornRing.name = "HitchHorn"; hornRing.position.set(2.08, 1.24, 0.9);
  const hornPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.035, 0.28, 8)), brassMat);
  hornPost.name = "HitchHornPost"; hornPost.position.set(2.08, 1.0, 0.9);
  const hornBracket = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.05, 0.58)), brassMat);
  hornBracket.name = "HitchHornBracket"; hornBracket.position.set(2.08, 0.94, 0.63);
  wagonGroup.add(hornBracket);

  const wheels: THREE.Group[] = [];
  const wheelSpecs = [[-2.85, 0.98, 0.62, "Wheel_Wagon_Rear_L"], [0.65, 0.98, 0.56, "Wheel_Wagon_Front_L"], [-2.85, -0.98, 0.62, "Wheel_Wagon_Rear_R"], [0.65, -0.98, 0.56, "Wheel_Wagon_Front_R"]] as const;
  for (const [wx, wz, r, label] of wheelSpecs) {
    const w = buildWheel(r, woodMat, brassMat, track);
    w.name = label; w.position.set(wx, r, wz); wagonGroup.add(w); wheels.push(w);
  }

  const caboose = buildCaravanCaboose(woodMat, trimMat, bannerMat, brassMat, buildWheel, track);
  wagonGroup.add(caboose.group);
  wheels.push(...caboose.wheels);

  const riderMount = new THREE.Group(); riderMount.name = "RiderMount";
  riderMount.position.set(0, 1.0, 0);
  wagonGroup.add(deck, sideBack, sideFront, banner, hornRing, hornPost, riderMount);

  const dustGroup = new THREE.Group(); dustGroup.name = "DustGroup";
  const dustMat = track(new THREE.MeshStandardMaterial({ name: "DustPuffMat", color: 0xf7efe1, roughness: 0.96 }));
  for (const [i, [dx, dy, dr]] of ([[0, 0.25, 0.22], [-0.28, 0.36, 0.18], [-0.52, 0.22, 0.14]] as const).entries()) {
    const puff = new THREE.Mesh(track(new THREE.IcosahedronGeometry(dr, 1)), dustMat);
    puff.name = `DustPuff_${i}`; puff.position.set(dx, dy, 0.35); dustGroup.add(puff);
  }
  dustGroup.position.set(-5.95, 0.08, 0.25);

  const horseGroup = buildCardstockHorse(grainTex, track);
  horseGroup.position.set(3.45, 0.04, 0);
  group.add(wagonGroup, horseGroup, dustGroup);
  return { group, wagonGroup, horseGroup, riderMount, wheels, hornMat, dustGroup, ...scenery };
}
