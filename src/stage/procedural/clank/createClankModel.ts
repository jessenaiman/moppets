import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ProceduralModelOptions } from "../click/createClickModel";

/** Clank's CRT and tower are rigid assemblies. Each sleeve rotates at its own socket. */
export function createClankModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Clank";
  const finish = (color: number, metallic = 0, roughness = 0.8) =>
    new THREE.MeshStandardMaterial({ color, metalness: metallic, roughness, wireframe: Boolean(options.wireframe) });
  const enamel = finish(0xe4cda9, 0.18);
  const chipped = finish(0x997654, 0.3);
  const dark = finish(0x302d28, 0.48);
  const sleeve = finish(0x514c48);
  const tape = finish(0xcebb94);
  const iron = finish(0x67605a, 0.64);
  const leather = finish(0x654e40);
  const phosphor = new THREE.MeshBasicMaterial({ color: 0xa7ff73, toneMapped: false });
  const glass = new THREE.MeshBasicMaterial({ color: 0x132019, wireframe: Boolean(options.wireframe) });
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#f4e7cf";
      ctx.fillRect(0, 0, 256, 256);
      let seed = 404;
      const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 5800; i++) {
        const u = random() * 256, v = random() * 256;
        const edge = Math.min(u, v, 256 - u, 256 - v);
        ctx.globalAlpha = edge < 11 ? .28 + random() * .45 : random() * .12;
        ctx.fillStyle = i % 4 === 0 ? "#313b32" : "#975c36";
        ctx.fillRect(u, v, .6 + random() * 2.6, .5 + random() * 1.4);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      enamel.map = texture;
    }
  }
  const group = (parent: THREE.Object3D, name: string, x: number, y: number, z: number) => {
    const node = new THREE.Group();
    node.name = name;
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  };
  const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const node = new THREE.Mesh(geo, mat);
    node.position.set(x, y, z);
    node.castShadow = node.receiveShadow = true;
    parent.add(node);
    return node;
  };
  const box = (parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number,
    w: number, h: number, d: number, radius: number = 0.006) =>
    mesh(parent, new RoundedBoxGeometry(w, h, d, 2, radius), mat, x, y, z);
  const pin = (parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, r: number, d: number) => {
    const node = mesh(parent, new THREE.CylinderGeometry(r, r, d, 14), mat, x, y, z);
    node.rotation.x = Math.PI / 2;
    return node;
  };
  const chest = group(root, "tower", 0, 0.60, 0);
  box(chest, chipped, 0, 0, 0, .32, .45, .21, .022);
  box(chest, enamel, 0, .004, .011, .31, .435, .222, .018);
  box(chest, dark, 0, .145, .125, .252, .081, .012);
  box(chest, enamel, 0, .148, .135, .235, .062, .015);
  box(chest, dark, 0, .155, .146, .183, .005, .003);
  box(chest, iron, .097, .098, .128, .036, .012, .009);
  for (let i = 0; i < 5; i++) box(chest, dark, .049, -.095 - i * .019, .125, .156, .009, .009, .004);
  box(chest, tape, -.01, -.017, .131, .318, .047, .012).rotation.z = .26;
  for (const x of [-.126, .126]) for (const y of [-.188, .19]) pin(chest, iron, x, y, .127, .008, .005);

  const head = group(chest, "CRT", 0, .265, 0);
  mesh(chest, new THREE.CylinderGeometry(.057, .068, .081, 18), iron, 0, .248, 0);
  box(head, chipped, 0, .179, -.032, .435, .369, .296, .044);
  box(head, enamel, 0, .179, .012, .444, .367, .292, .040);
  box(head, dark, 0, .204, .154, .362, .263, .045, .034);
  box(head, glass, 0, .205, .176, .339, .241, .017, .031);
  const face = group(head, "phosphor", 0, .204, .186);
  // Pixel smile and arched eyes, copied from the green phosphor face in the bible.
  for (const side of [-1, 1]) {
    for (const [x, y] of [[-.021, .016], [-.007, .030], [.007, .030], [.021, .016]]) {
      box(face, phosphor, side * .082 + x, y + .022, 0, .015, .015, .003, .002);
    }
  }
  for (let i = -3; i <= 3; i++) box(face, phosphor, i * .015, -.045 + .006 * Math.max(0, Math.abs(i) - 1) ** 2, 0, .016, .013, .003, .002);
  for (let i = 0; i < 8; i++) box(head, dark, -.155 + i * .012, .045, .159, .006, .028, .008, .002);
  for (let i = 0; i < 4; i++) pin(head, chipped, .043 + i * .026, .047, .159, .009, .01);
  pin(head, iron, .163, .047, .159, .019, .012);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) box(head, dark, side * .217, .09 + i * .021, -.043, .006, .007, .134, .002);
    box(head, tape, side * .17, .337, .13, .080, .032, .052).rotation.z = side * -.55;
  }

  for (const side of [-1, 1]) {
    const suffix = side < 0 ? "L" : "R";
    const arm = group(chest, "sleeve" + suffix, side * .171, .164, 0);
    arm.rotation.z = side * .16;
    pin(arm, iron, 0, 0, 0, .045, .11);
    box(arm, sleeve, 0, -.077, -.002, .10, .186, .115, .034);
    box(arm, dark, side * .008, -.077, .051, .095, .099, .015).rotation.z = side * .19;
    const elbow = group(arm, "elbow" + suffix, 0, -.17, 0);
    pin(elbow, iron, 0, 0, 0, .037, .086);
    box(elbow, sleeve, 0, -.066, 0, .083, .127, .093, .022);
    box(elbow, tape, 0, -.113, .003, .091, .034, .098).rotation.z = side * .12;
    box(elbow, iron, 0, -.157, .006, .075, .072, .076, .016);
    for (let i = 0; i < 3; i++) {
      const x = -.026 + i * .026;
      box(elbow, chipped, x, -.211, .016, .018, .052, .026).rotation.x = -.17;
      box(elbow, iron, x, -.239, .021, .016, .026, .022).rotation.x = -.48;
    }
    const leg = group(root, "leg" + suffix, side * .087, .395, 0);
    box(leg, dark, 0, -.077, 0, .086, .15, .095, .016);
    pin(leg, iron, 0, -.154, 0, .049, .109);
    box(leg, tape, 0, -.209, 0, .088, .093, .103).rotation.z = side * .06;
    box(leg, leather, 0, -.302, .021, .132, .148, .171, .025);
    box(leg, leather, 0, -.345, .069, .145, .079, .209, .023);
    box(leg, dark, 0, -.381, .059, .15, .025, .226);
    for (let i = 0; i < 3; i++) box(leg, tape, 0, -.276 - i * .019, .108, .075, .008, .015).rotation.z = (i % 2 ? 1 : -1) * .16;
  }
  const track = (path: string, times: number[], values: number[]) => new THREE.NumberKeyframeTrack(path, times, values);
  root.animations = [
    new THREE.AnimationClip("idle", 3, [track("CRT.rotation[y]", [0, 1.5, 3], [-.05, .055, -.05])]),
    new THREE.AnimationClip("late answer", 3.2, [
      track("phosphor.scale[x]", [0, .8, .84, 3.0, 3.2], [0, 0, 1, 1, 0]),
      track("CRT.rotation[z]", [0, .75, 1.2, 2.7, 3.2], [0, 0, .11, .11, 0]),
      track("sleeveR.rotation[z]", [0, 1.05, 1.8, 2.65, 3.2], [.16, .16, .93, .93, .16]),
      track("elbowR.rotation[x]", [0, 1.25, 1.87, 2.65, 3.2], [0, 0, -.94, -.94, 0]),
    ]),
  ];
  return root;
}
