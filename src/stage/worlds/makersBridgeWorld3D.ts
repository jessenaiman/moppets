import * as THREE from "three";
import type { Piece } from "../../choir/music.ts";
import { createRiserOakTexture } from "../stageTextures.ts";

/** Hold the current guest through Cue's interruption, the correction and the reaction. */
export function guestAtPress(piece: Piece, beat: number): string | undefined {
  let guest: string | undefined;
  for (const shot of piece.cameraCues ?? []) {
    if (shot.preset !== "two-shot" || !shot.focus?.includes("cue")) continue;
    const partner = shot.focus.find(id => id !== "cue");
    if (!partner) continue;
    if (shot.beat > beat) return guest ?? partner;
    guest = partner;
  }
  return guest;
}

export class MakersBridgeWorld3D {
  readonly group = new THREE.Group();
  private readonly textures: THREE.Texture[] = [];
  private readonly lever = new THREE.Group();
  private readonly platen: THREE.Mesh;
  private readonly proof: THREE.Mesh;

  constructor() {
    this.group.name = "LOC-10 · Makers’ Bridge";
    const plate = new THREE.TextureLoader().load("/cast/sets/makers-bridge/atelier.webp");
    plate.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(plate);
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(33, 18.56),
      new THREE.MeshBasicMaterial({ map: plate, fog: false, toneMapped: false }),
    );
    backdrop.position.set(0, 2.1, -12);
    this.group.add(backdrop);

    const grain = createRiserOakTexture();
    if (grain) this.textures.push(grain);
    const wood = new THREE.MeshStandardMaterial({ map: grain, color: 0xc3ac87, roughness: 0.94 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x434745, metalness: 0.55, roughness: 0.68 });
    const paper = new THREE.MeshStandardMaterial({ color: 0xf0debb, roughness: 1 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xaf895a, metalness: 0.57, roughness: 0.43 });
    const cube = new THREE.BoxGeometry(1, 1, 1);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    const box = (mat: THREE.Material, x: number, y: number, z: number, width: number, height: number, depth: number) => {
      const mesh = add(cube, mat, x, y, z);
      mesh.scale.set(width, height, depth);
      return mesh;
    };

    // Cue and the guest stand on the cable spool, with the press at stage right.
    add(new THREE.CylinderGeometry(4.7, 4.7, 0.16, 72), wood, 0, -0.08, -2);
    add(new THREE.CylinderGeometry(2.05, 2.05, 2.15, 36), wood, 0, -1.23, -2);
    const bolt = new THREE.CylinderGeometry(0.047, 0.047, 0.018, 6);
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      add(bolt, iron, 4.42 * Math.cos(angle), 0.009, -2 + 4.42 * Math.sin(angle));
    }

    const x = 2.2, z = -0.64;
    box(wood, x, 0.045, z, 0.72, 0.09, 0.56);
    box(iron, x, 0.13, z, 0.64, 0.08, 0.49);
    box(iron, x, 0.43, z - 0.16, 0.12, 0.60, 0.12);
    box(iron, x, 0.69, z, 0.15, 0.12, 0.42);
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 12), brass, x, 0.56, z + 0.12);
    this.platen = box(iron, x, 0.34, z + 0.12, 0.34, 0.06, 0.24);
    this.lever.position.set(x, 0.75, z + 0.12);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.018, 0.45, 12), brass);
    handle.position.x = 0.21;
    handle.rotation.z = -Math.PI / 2;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 8), wood);
    knob.position.x = 0.45;
    this.lever.add(handle, knob);
    this.group.add(this.lever);

    for (let i = 0; i < 3; i++) {
      box(paper, x + 0.56, 0.012 + i * 0.012, z + 0.20, 0.37, 0.012, 0.26).rotation.y = 0.08 * i;
    }
    this.proof = box(paper, x, 0.18, z + 0.08, 0.37, 0.012, 0.26);
    this.update();
  }

  /** One impression per line. Absolute timing keeps the paper in place on pause or seek. */
  update(elapsed = -1): void {
    const stroke = elapsed >= 0 && elapsed < 0.28 ? Math.sin(elapsed / 0.28 * Math.PI) : 0;
    const feed = THREE.MathUtils.smoothstep(elapsed, 0.28, 0.66);
    this.lever.rotation.z = 0.48 - stroke * 0.7;
    this.platen.position.y = 0.34 - stroke * 0.125;
    this.proof.position.set(2.2 + feed * 0.56, 0.18 - feed * 0.13, -0.56 + feed * 0.12);
    this.proof.rotation.y = feed * 0.16;
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      geometries.add(obj.geometry);
      for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(material);
    });
    this.group.removeFromParent();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
  }
}
