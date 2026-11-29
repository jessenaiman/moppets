import * as THREE from "three";

// Reconstructed from Click's 4K Flow plate. Dimensions are fractions of the
// full performer frame height so the strike points scale with the performer.
export function createPackingBoxDrums(scene: THREE.Scene) {
  const group = new THREE.Group();
  group.name = "Click's packing-box drums";
  const board = new THREE.MeshStandardMaterial({color: 0x9a653e, roughness: 0.98});
  const tape = new THREE.MeshStandardMaterial({color: 0xb18c69, roughness: 0.56});
  const cutEdge = new THREE.MeshStandardMaterial({color: 0x52331f, roughness: 1});
  const cube = new THREE.BoxGeometry();
  const loader = new THREE.TextureLoader();
  const prints: THREE.MeshStandardMaterial[] = [];

  function panel(parent: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number,
    material: THREE.Material | THREE.Material[]) {
    const mesh = new THREE.Mesh(cube, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }

  function carton(name: string, x: number, w: number, h: number, d: number) {
    const shell = new THREE.Group();
    shell.name = name + " carton";
    shell.position.x = x;
    const map = loader.load('/cast/sets/canopy/box-' + name + '.webp');
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.MeshStandardMaterial({map, roughness: 0.94});
    prints.push(face);
    panel(shell, w, h - 0.012, d, 0, (h - 0.012) / 2, 0, [board, board, cutEdge, board, face, board]);

    const lid = new THREE.Group();
    lid.name = "Taped strike surface";
    lid.position.y = h;
    for (const z of [-d / 4, d / 4]) {
      panel(lid, w + 0.003, 0.009, d / 2 - 0.002, 0, -0.005, z, board);
    }
    panel(lid, w * 0.18, 0.002, d + 0.002, 0, 0, 0, tape);
    shell.add(lid);
    group.add(shell);
    return { lid, h };
  }

  const drums = [
    carton("large", -165 / 360, 123 / 360, 121 / 360, 105 / 360),
    carton("small", 149 / 360, 101 / 360, 93 / 360, 83 / 360),
  ];
  scene.add(group);
  return {
    group,
    strike(phase: number | undefined) {
      drums.forEach(({lid, h}, i) => {
        const age = phase === undefined ? 1 : phase * 2 - i;
        const deflection = age >= 0 && age < 1 ? 0.008 * (1 - age) ** 3 : 0;
        lid.position.y = h - deflection;
      });
    },
    dispose() {
      group.removeFromParent();
      cube.dispose();
      for (const mat of prints) { mat.map?.dispose(); mat.dispose(); }
      board.dispose(); tape.dispose(); cutEdge.dispose();
    },
  };
}
