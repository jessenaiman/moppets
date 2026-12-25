import * as THREE from "three";
import { makePaperMat } from "./paperCraft.ts";

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

function makeMapCardTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 192;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f2e5c6"; ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = "#8a6845"; ctx.lineWidth = 6; ctx.strokeRect(10, 10, 236, 172);
  // Subtle kraft fold creases
  ctx.strokeStyle = "rgba(120, 86, 52, 0.28)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(128, 10); ctx.lineTo(128, 182); ctx.moveTo(10, 96); ctx.lineTo(246, 96); ctx.stroke();
  // Winding red dotted trail to the sunset hill
  ctx.strokeStyle = "#b83c32"; ctx.lineWidth = 4; ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.moveTo(42, 42); ctx.bezierCurveTo(96, 118, 148, 62, 206, 144); ctx.stroke();
  ctx.setLineDash([]);
  // X marks the spot
  ctx.strokeStyle = "#b83c32"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(196, 134); ctx.lineTo(216, 154); ctx.moveTo(216, 134); ctx.lineTo(196, 154); ctx.stroke();
  // Upside-down compass rose ("N" pointing down for Cue's gag!)
  ctx.save(); ctx.translate(64, 142); ctx.rotate(Math.PI);
  ctx.strokeStyle = "#3a291a"; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#b83c32";
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(6, 0); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#3a291a"; ctx.font = "bold 16px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText("N", 0, -24);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Multi-part coiled antique-brass squeeze-bulb jalopy horn mounted at `(1.92, 1.16, 0.70)`. */
export function buildJalopyHorn(wagonGroup: THREE.Group, brassMat: THREE.MeshStandardMaterial, track: TrackFn): THREE.MeshStandardMaterial {
  const hornGroup = new THREE.Group();
  hornGroup.name = "JalopyHornAssembly";
  const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.032, 0.24, 10)), brassMat);
  post.name = "JalopyHornPost"; post.position.set(1.92, 1.04, 0.70); post.castShadow = true;

  const hornMat = track(new THREE.MeshStandardMaterial({
    name: "JalopyHornBrassMat", color: 0xdca94f, metalness: 0.62, roughness: 0.34,
    emissive: 0xffb83d, emissiveIntensity: 0.14,
  }));
  const bellProfile = [
    new THREE.Vector2(0.018, 0),
    new THREE.Vector2(0.024, 0.08),
    new THREE.Vector2(0.042, 0.16),
    new THREE.Vector2(0.078, 0.24),
    new THREE.Vector2(0.118, 0.30),
    new THREE.Vector2(0.106, 0.302),
    new THREE.Vector2(0.068, 0.24),
    new THREE.Vector2(0.018, 0.02),
  ];
  const bellGeo = track(new THREE.LatheGeometry(bellProfile, 18));
  bellGeo.rotateZ(-Math.PI / 2);
  const bell = new THREE.Mesh(bellGeo, hornMat);
  bell.name = "JalopyHornBell"; bell.position.set(1.90, 1.17, 0.70); bell.castShadow = true;

  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.115, 0.014, 8, 22)), hornMat);
  rim.name = "JalopyHornRim"; rim.position.set(2.20, 1.17, 0.70); rim.rotation.y = Math.PI / 2;

  const coil = new THREE.Mesh(track(new THREE.TorusGeometry(0.09, 0.022, 10, 22)), hornMat);
  coil.name = "JalopyHornCoil"; coil.position.set(1.86, 1.24, 0.70); coil.castShadow = true;

  const bulbMat = track(new THREE.MeshStandardMaterial({ name: "JalopyBulbMat", color: 0x242124, roughness: 0.88, metalness: 0.02 }));
  const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.064, 14, 12)), bulbMat);
  bulb.name = "JalopyHornBulb"; bulb.scale.set(1.28, 0.88, 0.88); bulb.position.set(1.73, 1.22, 0.70); bulb.castShadow = true;

  const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.028, 0.04, 10)), brassMat);
  collar.name = "JalopyBulbCollar"; collar.rotation.z = Math.PI / 2; collar.position.set(1.80, 1.21, 0.70);

  hornGroup.add(post, bell, rim, coil, collar, bulb);
  wagonGroup.add(hornGroup);
  return hornMat;
}

/** Twin 3D braided XLR cable reins draping from horse bridle `(2.68, 1.18, ±0.16)` back to Neon `(1.24, 1.32, ±0.14)`. */
export function buildXlrReins(wagonGroup: THREE.Group, track: TrackFn): void {
  const cableMat = track(new THREE.MeshStandardMaterial({ name: "XlrCableMat", color: 0x262326, roughness: 0.78, metalness: 0.1 }));
  const barrelMat = track(new THREE.MeshStandardMaterial({ name: "XlrBarrelMat", color: 0xc4c8ce, roughness: 0.3, metalness: 0.78 }));
  const bootColors = { L: 0x30d2e8, R: 0xe046a6 } as const;

  for (const [side, label] of [[1, "L"], [-1, "R"]] as const) {
    const start = new THREE.Vector3(2.68, 1.18, side * 0.16);
    const midA = new THREE.Vector3(2.26, 1.07, side * 0.19);
    const midB = new THREE.Vector3(1.74, 1.12, side * 0.17);
    const end = new THREE.Vector3(1.24, 1.32, side * 0.14);
    const curve = new THREE.CatmullRomCurve3([start, midA, midB, end]);
    const tube = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 22, 0.015, 8, false)), cableMat);
    tube.name = `XlrReinCable_${label}`; tube.castShadow = true;

    const dir = new THREE.Vector3().subVectors(midA, start).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.085, 10)), barrelMat);
    barrel.name = `XlrBarrel_${label}`; barrel.position.copy(start).addScaledVector(dir, 0.045); barrel.quaternion.copy(q);

    const bootMat = track(new THREE.MeshStandardMaterial({ name: `XlrBoot_${label}_Mat`, color: bootColors[label], roughness: 0.65 }));
    const boot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.026, 0.05, 10)), bootMat);
    boot.name = `XlrBoot_${label}`; boot.position.copy(start).addScaledVector(dir, 0.105); boot.quaternion.copy(q);

    wagonGroup.add(tube, barrel, boot);
  }
}

/** Tabby's step-crate (+0.25m), front driver bench rail, Cue's upside-down map stand, and Gruff's rear tin cup. */
export function buildWagonStageProps(
  wagonGroup: THREE.Group,
  woodMat: THREE.MeshStandardMaterial,
  trimMat: THREE.MeshStandardMaterial,
  grainTex: THREE.Texture,
  track: TrackFn,
): void {
  // 1. Tabby's wooden step-crate (+0.25m tall seated on wagon deck y=0.99 -> top at y=1.24)
  const crateGroup = new THREE.Group(); crateGroup.name = "TabbyStepCrate";
  const crateBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.25, 0.44)), woodMat);
  crateBody.position.set(0.18, 1.115, 0.22); crateBody.castShadow = true; crateBody.receiveShadow = true;
  const crateLid = new THREE.Mesh(track(new THREE.BoxGeometry(0.60, 0.032, 0.48)), trimMat);
  crateLid.position.set(0.18, 1.235, 0.22); crateLid.castShadow = true; crateLid.receiveShadow = true;
  const crateBand = new THREE.Mesh(track(new THREE.BoxGeometry(0.575, 0.035, 0.455)), trimMat);
  crateBand.position.set(0.18, 1.10, 0.22);
  crateGroup.add(crateBody, crateLid, crateBand);

  // 2. Front wooden driver bench rail
  const railGroup = new THREE.Group(); railGroup.name = "FrontDriverRail";
  const postGeo = track(new THREE.BoxGeometry(0.06, 0.36, 0.06));
  for (const rz of [-0.58, 0.58]) {
    const p = new THREE.Mesh(postGeo, woodMat); p.position.set(1.56, 1.16, rz); p.castShadow = true; railGroup.add(p);
  }
  const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.06, 1.26)), trimMat);
  topBar.position.set(1.56, 1.32, 0); topBar.castShadow = true; railGroup.add(topBar);

  // 3. Cue's angled upside-down paper map stand at (-0.52, z=0.42)
  const mapGroup = new THREE.Group(); mapGroup.name = "CueMapStand";
  const mapPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.028, 0.46, 8)), woodMat);
  mapPost.position.set(-0.52, 1.22, 0.42); mapPost.castShadow = true;
  const mapBoard = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.42, 0.31, 0.024)),
    track(makePaperMat({ map: track(makeMapCardTex()), color: "#f6ecd4" })),
  );
  mapBoard.name = "CueUpsideDownMap"; mapBoard.position.set(-0.52, 1.44, 0.43);
  mapBoard.rotation.set(-0.34, 0.14, 0.08); mapBoard.castShadow = true;
  mapGroup.add(mapPost, mapBoard);

  // 4. Gruff's rear rail & tin cup at (-1.62, z=0.56)
  const cupGroup = new THREE.Group(); cupGroup.name = "GruffTinCup";
  const rearBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.055, 0.08)), woodMat);
  rearBar.position.set(-1.68, 1.27, 0.56); rearBar.castShadow = true;
  const tinMat = track(new THREE.MeshStandardMaterial({
    name: "TinCupMat", color: 0xbec5cc, bumpMap: grainTex, bumpScale: 0.008, metalness: 0.65, roughness: 0.36,
  }));
  const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.058, 0.048, 0.115, 14)), tinMat);
  cup.position.set(-1.62, 1.355, 0.56); cup.castShadow = true;
  const cupRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.058, 0.008, 6, 16)), tinMat);
  cupRim.rotation.x = Math.PI / 2; cupRim.position.set(-1.62, 1.41, 0.56);
  const handle = new THREE.Mesh(track(new THREE.TorusGeometry(0.032, 0.007, 6, 12, Math.PI)), tinMat);
  handle.position.set(-1.56, 1.355, 0.56); handle.rotation.z = -Math.PI / 2;
  cupGroup.add(rearBar, cup, cupRim, handle);

  wagonGroup.add(crateGroup, railGroup, mapGroup, cupGroup);
}
