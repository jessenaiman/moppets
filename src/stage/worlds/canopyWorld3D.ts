import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, abs, float, max, pow, smoothstep, uniform, uv } from "three/tsl";
import type { canopyPerformance } from "../canopyPerformance";
import { CANOPY_PERCHES } from "../../choir/songCasting";
import { loadCachedGltf, hasGltfFailed } from "../actors/actorShared";
import type { SurfaceSample } from "../stageSurface";

// The two roosts grow out of the same fork. Heights are the tops of the
// horizontal limbs under the birds' feet, in the same coordinates as the rig.
export function canopySurface(x: number, z: number): SurfaceSample {
  const perch = Object.values(CANOPY_PERCHES).find(p =>
    Math.abs(x - p.baseX) <= 0.58 && Math.abs(z - p.baseZ) <= 0.19);
  return { y: perch?.topY ?? 0, normalX: 0, normalY: 1, normalZ: 0, surfaceId: perch ? "perch" : "floor" };
}

export class CanopyWorld3D {
  readonly group = new THREE.Group();
  private readonly textures: THREE.Texture[] = [];
  private readonly starWheel = new THREE.Group();
  private readonly slate = new THREE.Group();
  private readonly clapstick = new THREE.Group();
  private readonly slateFace = new THREE.MeshBasicMaterial();
  private readonly takeCards = new Map<number, THREE.Texture>();
  private mic?: THREE.Object3D;
  private readonly starlights: THREE.SpotLight[] = [];
  private readonly fireflies: THREE.Points;
  private readonly mist = document.createElement("video");
  private readonly boughs: THREE.Mesh[] = [];

  constructor() {
    this.group.name = "Moonlit Canopy";
    const loader = new THREE.TextureLoader();
    const plate = (file: string, w: number, h: number, x: number, y: number, z: number, alpha = false) => {
      const map = loader.load('/cast/sets/canopy/' + file + '.webp');
      map.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(map);
      const mat = new THREE.MeshBasicMaterial({ map, transparent: alpha, alphaTest: alpha ? 0.035 : 0,
        depthWrite: !alpha, toneMapped: false, fog: false, side: THREE.DoubleSide });
      const geometry = new THREE.PlaneGeometry(w, h);
      if (file !== "bough") {
        // Extend the lowest painted pixels below frame for low-angle and orbit shots.
        const pos = geometry.attributes.position, uv = geometry.attributes.uv;
        map.wrapS = THREE.MirroredRepeatWrapping;
        for (let i = 0; i < pos.count; i++) {
          pos.setX(i, pos.getX(i) * 2);
          uv.setX(i, uv.getX(i) * 2 - 0.5);
          if (uv.getY(i) === 0) {
            pos.setY(i, pos.getY(i) - h);
            uv.setY(i, -1);
          }
        }
      }
      const plane = new THREE.Mesh(geometry, mat);
      plane.position.set(x, y, z);
      this.group.add(plane);
      return plane;
    };
    const valley = plate("valley", 38, 21.38, -1, 1.4, -24);
    valley.material.color.setRGB(0.045, 0.07, 0.18);
    this.mist.muted = this.mist.loop = this.mist.playsInline = true;
    this.mist.src = "/cast/sets/canopy/valley-loop.webm";
    const movingSky = new THREE.VideoTexture(this.mist);
    movingSky.colorSpace = THREE.SRGBColorSpace;
    movingSky.wrapS = THREE.MirroredRepeatWrapping;
    this.textures.push(movingSky);
    this.mist.onloadeddata = () => { valley.material.map = movingSky; };
    void this.mist.play().catch(() => {});
    plate("fir-ridge", 24, 10.8, 0, -0.8, -10, true).material.color.setRGB(0.07, 0.13, 0.22);
    const near = plate("fir-ridge", 20, 8, 0.4, -2.9, -5.8, true);
    near.scale.x = -1;
    near.material.color.setRGB(0.15, 0.22, 0.33);

    // A hand-cranked brass orrery hangs behind the lookout. The luminous
    // crescent and pin lights read in silhouette through the forest mist.
    const brass = new THREE.MeshStandardMaterial({ color: 0xc19956, metalness: 0.54, roughness: 0.44 });
    const lamplight = new THREE.MeshBasicMaterial({ color: 0xffdfa0, toneMapped: false });
    const crescent = new THREE.Shape();
    crescent.moveTo(0.35, 0.93);
    crescent.bezierCurveTo(-1.26, 1.05, -1.32, -1.13, 0.47, -0.86);
    crescent.bezierCurveTo(-0.40, -0.49, -0.53, 0.35, 0.35, 0.93);
    const moon = new THREE.Mesh(new THREE.ExtrudeGeometry(crescent, {
      depth: 0.055, bevelEnabled: true, bevelSegments: 2, bevelThickness: 0.02, bevelSize: 0.02,
    }), [lamplight, brass]);
    this.starWheel.position.set(-0.9, 2.8, -4.2);
    this.starWheel.add(moon);
    for (const radius of [1.29, 1.64]) {
      const orbit = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.014, 8, 96), brass);
      this.starWheel.add(orbit);
    }
    const point = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const radius = i % 2 ? 0.035 : 0.14;
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
      if (i === 0) point.moveTo(x, y); else point.lineTo(x, y);
    }
    point.closePath();
    const star = new THREE.ShapeGeometry(point);
    const bulb = new THREE.SphereGeometry(0.038, 12, 8);
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12;
      const pin = new THREE.Mesh(i % 4 === 0 ? star : bulb, lamplight);
      pin.position.set(1.64 * Math.cos(angle), 1.64 * Math.sin(angle), 0.045);
      this.starWheel.add(pin);
    }
    this.group.add(this.starWheel);

    const cord = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-6.2, 3.65, -1.9), new THREE.Vector3(-2.7, 2.9, -2.7),
      new THREE.Vector3(0.5, 3.45, -3.0), new THREE.Vector3(3.3, 2.95, -2.5),
      new THREE.Vector3(6.5, 3.85, -1.9),
    ]);
    this.group.add(new THREE.Mesh(new THREE.TubeGeometry(cord, 64, 0.012, 6, false), brass));
    for (let i = 1; i < 28; i++) {
      const lantern = new THREE.Mesh(bulb, lamplight);
      lantern.position.copy(cord.getPointAt(i / 28));
      lantern.position.y -= 0.055;
      lantern.scale.set(1, 1.65, 1);
      this.group.add(lantern);
    }
    this.boughs.push(plate("bough", 5.7, 2.85, -3.45, 3.03, 1.3, true));
    const right = plate("bough", 4.2, 2.1, 4.1, 3.5, 0.45, true);
    right.scale.x = -1;
    this.boughs.push(right);

    const bark = loader.load("/cast/sets/canopy/pine-bark.webp");
    bark.colorSpace = THREE.SRGBColorSpace;
    bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
    bark.repeat.set(2, 1);
    this.textures.push(bark);
    const timber = new THREE.MeshStandardMaterial({ map: bark, bumpMap: bark, bumpScale: 0.04, color: 0xbaa992, roughness: 0.95, flatShading: true });
    const moss = new THREE.MeshStandardMaterial({ color: 0x506549, roughness: 1 });
    const rope = new THREE.MeshStandardMaterial({ color: 0xad8e5f, roughness: 0.98 });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const plank = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(box, mat);
      mesh.scale.set(w, h, d); mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh);
      return mesh;
    };
    type XYZ = [number, number, number];
    const limb = (from: XYZ, to: XYZ, r0: number, r1: number, mat = timber) => {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), axis = b.clone().sub(a);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, axis.length(), 12), mat);
      mesh.position.copy(a).lerp(b, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    // Lash the band's split-log platform to the trunk, leaving open sky underneath.
    const boards = [0x917454, 0x806247, 0x846949].map(color =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.93, map: bark }));
    for (let i = 0; i < 12; i++) {
      plank(7.45 + 0.09 * Math.cos(i * 5), 0.11, 0.25, 0.50, -0.055, -1.87 + i * 0.26, boards[i % 3]);
    }
    for (const x of [-2.70, 0.30, 3.65]) {
      limb([x - 0.40, -4.5, -1.4], [x, -0.12, -0.6], 0.43, 0.27);
      limb([x, -1.5, -0.8], [x, -0.17, 0.81], 0.16, 0.13);
      limb([x, -0.20, -2], [x, -0.20, 1.18], 0.14, 0.14);
    }
    limb([-2.94, -4.5, -0.08], [-1.55, -0.23, 0.2], 0.56, 0.34);
    for (const p of Object.values(CANOPY_PERCHES)) {
      const x = p.baseX, z = p.baseZ, y = p.topY;
      limb([-1.55, -0.25, 0.2], [x - 0.15, y - 0.19, z], 0.24, 0.17);
      limb([x - 0.75, y - 0.18, z], [x + 0.68, y - 0.18, z], 0.18, 0.18);
      limb([x + 0.47, y - 0.2, z], [x + 0.8, y + 0.05, z - 0.13], 0.085, 0.034);
      for (const end of [-0.51, 0.5]) for (let i = 0; i < 3; i++) {
        const at = x + end + 0.034 * i;
        limb([at, y - 0.18, z], [at + 0.023, y - 0.18, z], 0.186, 0.186, rope);
      }
      limb([x - 0.7, y - 0.11, z + 0.13], [x - 0.45, y - 0.10, z + 0.13], 0.047, 0.033, moss);
    }

    // The take board hangs from the front rail of the shared deck.
    this.slate.position.set(0.39, -0.25, 1.21);
    this.slate.rotation.y = -0.12;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.46, 0.045), timber);
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.44), this.slateFace);
    card.position.z = 0.024;
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.66, 8), timber);
    peg.position.y = -0.33;
    this.clapstick.position.set(-0.35, 0.244, 0);
    for (let i = 0; i < 6; i++) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.075, 0.055), i % 2 ? rope : timber);
      block.position.x = 0.052 + 0.12 * i;
      this.clapstick.add(block);
    }
    this.slate.add(peg, board, card, this.clapstick);
    this.group.add(this.slate);
    for (const number of [402, 403, 404]) {
      const map = loader.load(`/cast/sets/canopy/take-${number}.png`);
      map.colorSpace = THREE.SRGBColorSpace;
      this.takeCards.set(number, map); this.textures.push(map);
    }

    // Two openings in the canopy cast soft, angled shafts across the bird perches.
    const starBeam = (from: THREE.Vector3, target: THREE.Vector3, color: number) => {
      const light = new THREE.SpotLight(color, 28, 13, 0.185, 0.85, 2);
      light.position.copy(from);
      light.target.position.copy(target);
      this.group.add(light, light.target);
      this.starlights.push(light);
      const axis = target.clone().sub(from);
      const side = new THREE.Vector3(axis.y, -axis.x, 0).normalize();
      const corners = [
        from.clone().addScaledVector(side, -0.055), from.clone().addScaledVector(side, 0.055),
        target.clone().addScaledVector(side, -0.68), target.clone().addScaledVector(side, 0.68),
      ];
      const g = new THREE.BufferGeometry().setFromPoints(corners);
      g.setIndex([0, 2, 1, 1, 2, 3]);
      g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
      const beamMat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const tintUniform = uniform(new THREE.Color(color));
      beamMat.colorNode = tintUniform;
      beamMat.opacityNode = Fn(() => {
        const v = uv();
        const feather = pow(max(0.0, float(1.0).sub(abs(v.x.mul(2.0).sub(1.0)))), 2.5);
        const fade = smoothstep(0.0, 0.28, v.y).mul(float(1.0).sub(smoothstep(0.8, 1.0, v.y)));
        return float(0.13).mul(feather).mul(fade);
      })();
      const shaft = new THREE.Mesh(g, beamMat);
      this.group.add(shaft);
    };
    starBeam(new THREE.Vector3(2.4, 5.4, -1.6), new THREE.Vector3(-1.98, 0.88, 0.52), 0xb4e1ff);
    starBeam(new THREE.Vector3(-2.2, 5.6, -1.5), new THREE.Vector3(0.28, 0.36, 0.35), 0xd8c6ff);

    const points: number[] = [];
    for (let i = 0; i < 44; i++) {
      points.push(Math.sin(i * 72.7) * 7.8, Math.sin(i * 15.3) * 1.6 + 1.25, -2 - (i % 7) * 0.63);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    this.fireflies = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0xffdc80, size: 0.027, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false,
    }));
    this.group.add(this.fireflies);
  }

  setVisible(visible: boolean) {
    if (this.group.visible === visible) return;
    this.group.visible = visible;
    if (visible) void this.mist.play().catch(() => {});
    else this.mist.pause();
  }

  update(time: number, cue?: ReturnType<typeof canopyPerformance>) {
    this.starWheel.rotation.z = 0.21 + 0.11 * Math.sin(time * 0.19);
    this.slate.visible = !!cue;
    if (cue) {
      const map = this.takeCards.get(cue.take)!;
      if (this.slateFace.map !== map) {
        this.slateFace.map = map;
        this.slateFace.needsUpdate = true;
      }
      this.clapstick.rotation.z = cue.clapstick * 0.37;
    }
    const micUrl = "/cast/props/studio404-broadcast-mic.glb";
    if (!this.mic && !hasGltfFailed(micUrl)) {
      const asset = loadCachedGltf(micUrl);
      if (asset) {
        this.mic = asset.scene.clone();
        const bounds = new THREE.Box3().setFromObject(this.mic);
        const center = bounds.getCenter(new THREE.Vector3());
        const scale = 1.26 / (bounds.max.y - bounds.min.y);
        this.mic.scale.setScalar(scale);
        this.mic.position.set(0.94 - center.x * scale, -bounds.min.y * scale, 0.66 - center.z * scale);
        this.group.add(this.mic);
      }
    }
    this.starlights.forEach((light, i) => { light.intensity = 28 + 2.5 * Math.sin(time * 0.48 + i); });
    this.fireflies.position.set(0.15 * Math.sin(time * 0.38), 0.09 * Math.cos(time * 0.55), 0);
    this.boughs.forEach((b, i) => { b.rotation.z = 0.009 * Math.sin(time * 0.52 + i * 2.6); });
  }

  dispose() {
    this.mist.onloadeddata = null;
    this.mist.pause();
    this.mist.removeAttribute("src");
    this.mist.load();
    this.mic?.removeFromParent(); // Cache owns the shared mic geometry and materials.
    this.group.removeFromParent();
    const materials = new Set<THREE.Material>(), geometry = new Set<THREE.BufferGeometry>();
    this.group.traverse(obj => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        geometry.add(obj.geometry);
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m);
      }
    });
    for (const g of geometry) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
