import * as THREE from "three";
import type { WattMaterials } from "../wattMaterials.ts";

export interface WattTorsoRig {
  torsoGroup: THREE.Group;
  neckRocker: THREE.Group;
  rockerMat: THREE.MeshPhysicalMaterial;
  tailBase: THREE.Group;
  tailMid: THREE.Group;
  tailTip: THREE.Group;
  setRocker: (on: boolean) => void;
}

/**
 * Watt torso assembly: cream ABS 4-outlet power strip, red LED neck rocker, olive chore jacket,
 * 32-wale corduroy collar lapels, leather belt, brass grommet, and S-curved rainbow PVC wire tail.
 */
export function buildWattTorsoJacketAndTail(mats: WattMaterials): WattTorsoRig {
  const torsoGroup = new THREE.Group();
  torsoGroup.name = "TorsoJacketAndTailGroup";

  const absBody = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.48, 0.19), mats.creamAbs);
  absBody.name = "CreamAbsPowerStripTorso";
  absBody.position.set(0, 0.74, 0);
  absBody.castShadow = true;
  absBody.receiveShadow = true;
  torsoGroup.add(absBody);

  for (const [idx, yCenter] of [
    [0, 0.805],
    [1, 0.635],
  ] as const) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.135, 0.016), mats.creamAbs);
    plate.name = `DuplexOutletPlate_${idx}`;
    plate.position.set(0, yCenter, 0.094);
    plate.castShadow = true;
    torsoGroup.add(plate);

    const leftSlot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.038, 0.012), mats.slotDark);
    leftSlot.position.set(-0.032, yCenter + 0.016, 0.099);
    const rightSlot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.032, 0.012), mats.slotDark);
    rightSlot.position.set(0.032, yCenter + 0.016, 0.099);
    const groundSlot = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 12), mats.slotDark);
    groundSlot.rotation.x = Math.PI / 2;
    groundSlot.position.set(0, yCenter - 0.028, 0.099);
    torsoGroup.add(leftSlot, rightSlot, groundSlot);
  }

  const plateScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.018, 12), mats.agedBrass);
  plateScrew.rotation.x = Math.PI / 2;
  plateScrew.position.set(0, 0.72, 0.095);
  torsoGroup.add(plateScrew);

  const rockerBezel = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.058, 0.045), mats.bellowsRubber);
  rockerBezel.position.set(0, 0.945, 0.088);
  torsoGroup.add(rockerBezel);

  const neckRocker = new THREE.Group();
  neckRocker.name = "NeckRockerSwitch";
  neckRocker.position.set(0, 0.945, 0.098);
  torsoGroup.add(neckRocker);

  const rockerMat = mats.redRocker.clone();
  const rockerPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.04, 0.032), rockerMat);
  rockerPaddle.castShadow = true;
  neckRocker.add(rockerPaddle);

  const neckPost = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.075, 20), mats.creamAbs);
  neckPost.position.set(0, 0.995, 0.005);
  torsoGroup.add(neckPost);

  const jacketBack = new THREE.Mesh(new THREE.BoxGeometry(0.355, 0.455, 0.145), mats.oliveCanvas);
  jacketBack.position.set(0, 0.735, -0.042);
  jacketBack.castShadow = true;
  jacketBack.receiveShadow = true;
  torsoGroup.add(jacketBack);

  for (const side of [-1, 1] as const) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.445, 0.155), mats.oliveCanvas);
    panel.position.set(side * 0.132, 0.735, 0.038);
    panel.castShadow = true;
    panel.receiveShadow = true;
    torsoGroup.add(panel);

    for (let b = 0; b < 3; b++) {
      const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 14), mats.agedBrass);
      snap.rotation.x = Math.PI / 2;
      snap.position.set(side * 0.098, 0.855 - b * 0.115, 0.118);
      torsoGroup.add(snap);
    }

    const collarLapel = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.075, 0.075), mats.tanCorduroy);
    collarLapel.position.set(side * 0.125, 0.955, 0.068);
    collarLapel.rotation.set(0.32, side * -0.18, side * 0.25);
    collarLapel.castShadow = true;
    torsoGroup.add(collarLapel);
  }

  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.076, 0.012), mats.oliveCanvas);
  pocket.position.set(0.132, 0.815, 0.118);
  torsoGroup.add(pocket);

  const patchBolt = new THREE.Shape();
  patchBolt.moveTo(0.004, 0.018);
  patchBolt.lineTo(-0.009, 0.001);
  patchBolt.lineTo(-0.001, 0.001);
  patchBolt.lineTo(-0.005, -0.018);
  patchBolt.lineTo(0.01, -0.001);
  patchBolt.lineTo(0.002, -0.001);
  patchBolt.closePath();
  const patchMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(patchBolt, { depth: 0.004, bevelEnabled: false }),
    mats.patchGold,
  );
  patchMesh.position.set(0.132, 0.815, 0.124);
  torsoGroup.add(patchMesh);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.368, 0.044, 0.222), mats.leatherBelt);
  belt.position.set(0, 0.515, 0.0);
  belt.castShadow = true;
  const buckle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 10, 16), mats.agedBrass);
  buckle.position.set(0, 0.515, 0.114);
  torsoGroup.add(belt, buckle);

  const grommet = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 12, 24), mats.agedBrass);
  grommet.position.set(0, 0.52, -0.115);
  torsoGroup.add(grommet);

  const tailBase = new THREE.Group();
  tailBase.name = "TailBaseBone";
  tailBase.position.set(0, 0.52, -0.12);
  torsoGroup.add(tailBase);

  const tailMid = new THREE.Group();
  tailMid.name = "TailMidBone";
  tailMid.position.set(0, 0.34, -0.24);
  tailBase.add(tailMid);

  const tailTip = new THREE.Group();
  tailTip.name = "TailTipBone";
  tailTip.position.set(0, 0.32, 0.04);
  tailMid.add(tailTip);

  for (let s = 0; s < 18; s++) {
    const angle = (s / 18) * Math.PI * 2;
    const ox = Math.cos(angle) * 0.024 + ((s % 3) - 1) * 0.008;
    const oz = Math.sin(angle) * 0.02;
    const pts = [
      new THREE.Vector3(ox * 0.4, 0.0, 0.0),
      new THREE.Vector3(ox * 1.1 + 0.04, 0.14, -0.15 + oz * 0.6),
      new THREE.Vector3(ox * 1.4 + 0.1, 0.38, -0.24 + oz),
      new THREE.Vector3(ox * 1.3 + 0.14, 0.66, -0.18 + oz),
      new THREE.Vector3(ox * 1.1 + 0.11, 0.84, -0.02 + oz * 0.8),
      new THREE.Vector3(ox * 0.8 + 0.07, 0.78, 0.12 + oz * 0.6),
      new THREE.Vector3(ox * 0.6 + 0.05, 0.6, 0.04 + oz * 0.4),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 36, 0.0085, 8, false),
      mats.wireMats[s % mats.wireMats.length]!,
    );
    tube.castShadow = true;
    tailBase.add(tube);
  }

  const setRocker = (on: boolean): void => {
    neckRocker.rotation.x = THREE.MathUtils.degToRad(on ? 18 : 0);
    rockerMat.emissiveIntensity = on ? 1.85 : 0.42;
  };
  setRocker(false);

  return {
    torsoGroup,
    neckRocker,
    rockerMat,
    tailBase,
    tailMid,
    tailTip,
    setRocker,
  };
}
