import * as THREE from "three";

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;
type WheelBuilder = (radius: number, woodMat: THREE.Material, brassMat: THREE.Material, track: TrackFn) => THREE.Group;

export interface CabooseParts {
  readonly group: THREE.Group;
  readonly wheels: readonly THREE.Group[];
}

/**
 * Miniature 2-wheel trailing cardboard choir caboose hitched behind the main caravan tailgate.
 * Deck top sits at `y = 1.00` (matching `riderMount`), spanning `X [-5.76, -4.08]`, `Z [-0.68, +0.68]`.
 */
export function buildCaravanCaboose(
  woodMat: THREE.Material,
  trimMat: THREE.Material,
  bannerMat: THREE.Material,
  brassMat: THREE.Material,
  buildWheel: WheelBuilder,
  track: TrackFn,
): CabooseParts {
  const group = new THREE.Group();
  group.name = "CardboardCaboose";

  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 0.2, 1.36)), woodMat);
  deck.position.set(-4.92, 0.9, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;

  const sideBack = new THREE.Mesh(track(new THREE.BoxGeometry(1.64, 0.48, 0.08)), woodMat);
  sideBack.position.set(-4.92, 1.24, -0.64);
  sideBack.castShadow = true;

  const sideFront = new THREE.Mesh(track(new THREE.BoxGeometry(1.64, 0.22, 0.08)), trimMat);
  sideFront.position.set(-4.92, 1.11, 0.64);
  sideFront.castShadow = true;

  const railRear = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.36, 1.32)), woodMat);
  railRear.position.set(-5.72, 1.18, 0);
  railRear.castShadow = true;

  const bunting = new THREE.Mesh(track(new THREE.BoxGeometry(1.54, 0.12, 0.03)), bannerMat);
  bunting.position.set(-4.92, 0.98, 0.69);

  // Hitch tongue coupling caboose front (-4.08) to main wagon tailgate (-3.85).
  const hitchBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.08, 0.14)), woodMat);
  hitchBar.position.set(-3.96, 0.88, 0);
  hitchBar.castShadow = true;
  const hitchPin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8)), brassMat);
  hitchPin.position.set(-3.96, 0.92, 0);

  const postGeo = track(new THREE.BoxGeometry(0.08, 0.56, 0.08));
  for (const [px, pz] of [[-5.72, -0.64], [-4.12, -0.64], [-5.72, 0.64], [-4.12, 0.64]] as const) {
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set(px, 1.28, pz);
    post.castShadow = true;
    group.add(post);
  }

  const wheels: THREE.Group[] = [];
  for (const wz of [0.74, -0.74] as const) {
    const wheel = buildWheel(0.44, woodMat, brassMat, track);
    wheel.position.set(-4.92, 0.44, wz);
    group.add(wheel);
    wheels.push(wheel);
  }

  group.add(deck, sideBack, sideFront, railRear, bunting, hitchBar, hitchPin);
  return { group, wheels };
}
