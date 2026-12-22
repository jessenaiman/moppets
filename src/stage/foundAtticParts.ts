import * as THREE from "three";
import { buildFoundAtticShelfProps, type ShelfPropsHandles, type TrackFn } from "./foundAtticProps.ts";

export interface FoundAtticRig extends ShelfPropsHandles {
  readonly group: THREE.Group;
  readonly pendantPivot: THREE.Group;
  readonly pendantBulbMat: THREE.MeshBasicMaterial;
  readonly stringBulbMats: readonly THREE.MeshBasicMaterial[];
  readonly marqueeGlowMat: THREE.MeshBasicMaterial;
  readonly lampLight: THREE.PointLight;
  readonly atticFill: THREE.PointLight;
  readonly singerSpot: THREE.PointLight;
  readonly bridgeLight: THREE.PointLight;
  readonly skylightMat: THREE.MeshBasicMaterial;
}

function makeWorkbenchPlankTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#6e4c33"; ctx.fillRect(0, 0, 512, 256);
  const plankH = 64;
  for (let p = 0; p < 4; p++) {
    const y0 = p * plankH;
    ctx.fillStyle = ["#735036", "#67462f", "#7a563b", "#63432c"][p]!;
    ctx.fillRect(0, y0, 512, plankH - 2);
    ctx.fillStyle = "rgba(42,24,12,0.55)"; ctx.fillRect(0, y0 + plankH - 2, 512, 2);
    for (let i = 0; i < 42; i++) {
      const h = (k: number) => Math.abs(Math.sin((p * 97 + i + 1) * k) * 43758.5453) % 1;
      ctx.fillStyle = i % 2 === 0 ? "rgba(48,28,14,0.16)" : "rgba(186,142,96,0.11)";
      ctx.fillRect(h(12.3) * 420, y0 + 4 + h(45.1) * (plankH - 10), 40 + h(7.9) * 140, 1.5 + h(3.3) * 2);
    }
    ctx.fillStyle = "#3a271a";
    for (const nx of [28, 256, 484]) {
      ctx.beginPath(); ctx.arc(nx, y0 + 16, 2.5, 0, Math.PI * 2);
      ctx.arc(nx, y0 + plankH - 18, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 1.6);
  return tex;
}

function makeMarqueeTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#3a2619"; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#f2dfb8"; ctx.fillRect(14, 14, 484, 100);
  ctx.strokeStyle = "#8a5a32"; ctx.lineWidth = 4;
  ctx.setLineDash([12, 6]); ctx.strokeRect(24, 24, 464, 80); ctx.setLineDash([]);
  ctx.fillStyle = "#3b2214"; ctx.font = "bold 46px Georgia, serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("404 · BELONG", 256, 67);
  ctx.fillStyle = "#d9a44e";
  for (const [rx, ry] of [[24, 24], [488, 24], [24, 104], [488, 104]] as const) {
    ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildVaultShell(g: THREE.Group, grainTex: THREE.Texture, track: TrackFn): { skylightMat: THREE.MeshBasicMaterial } {
  const plankTex = track(makeWorkbenchPlankTex());
  const floor = new THREE.Mesh(
    track(new THREE.BoxGeometry(18, 0.24, 6.2)),
    track(new THREE.MeshStandardMaterial({ map: plankTex, bumpMap: grainTex, bumpScale: 0.016, roughness: 0.94 })),
  );
  floor.position.set(0, -0.12, 0.45); floor.receiveShadow = true;
  const wallMat = track(new THREE.MeshStandardMaterial({ color: "#4e392d", bumpMap: grainTex, bumpScale: 0.018, roughness: 0.97 }));
  const backWall = new THREE.Mesh(track(new THREE.PlaneGeometry(18, 6.6)), wallMat);
  backWall.position.set(0, 3.2, -2.38); backWall.receiveShadow = true;
  const trimMat = track(new THREE.MeshStandardMaterial({ color: "#684830", bumpMap: grainTex, bumpScale: 0.012, roughness: 0.92 }));
  const wainscot = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.56, 0.14)), trimMat);
  wainscot.position.set(0, 0.28, -2.32); wainscot.receiveShadow = true;
  const shelf = new THREE.Mesh(track(new THREE.BoxGeometry(10.8, 0.11, 0.56)), trimMat);
  shelf.position.set(0, 1.72, -2.1); shelf.castShadow = true; shelf.receiveShadow = true;
  for (const sx of [-4.95, 4.95]) {
    const side = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 4.6, 1.45)), wallMat);
    side.position.set(sx, 2.3, -1.65); side.castShadow = true; side.receiveShadow = true;
    const lip = new THREE.Mesh(track(new THREE.BoxGeometry(0.98, 0.1, 1.5)), trimMat);
    lip.position.set(sx, 1.72, -1.65); g.add(side, lip);
  }
  const skylightMat = track(new THREE.MeshBasicMaterial({ color: "#5868a0", transparent: true, opacity: 0.42 }));
  const sky = new THREE.Mesh(track(new THREE.CircleGeometry(1.55, 24, 0, Math.PI)), skylightMat);
  sky.position.set(0, 2.62, -2.35);
  // Raise dark attic rafter beam cleanly above the visible Edison festoon string.
  const beam = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.26, 0.34)), track(new THREE.MeshStandardMaterial({ color: "#32221a", roughness: 0.95 })));
  beam.position.set(0, 4.12, -1.8);
  const coilMat = track(new THREE.MeshStandardMaterial({ color: "#4e3e44", roughness: 0.92 }));
  for (const cx of [-4.08, 4.18]) {
    const coil = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.04, 8, 18)), coilMat);
    coil.rotation.x = Math.PI / 2; coil.position.set(cx, 0.04, 0.85); g.add(coil);
  }
  g.add(floor, backWall, wainscot, shelf, sky, beam);
  return { skylightMat };
}

function buildEdisonString(g: THREE.Group, track: TrackFn): THREE.MeshBasicMaterial[] {
  const wireMat = track(new THREE.MeshStandardMaterial({ color: "#221914", roughness: 0.92 }));
  const sockMat = track(new THREE.MeshStandardMaterial({ color: "#caa055", metalness: 0.08, roughness: 0.86 }));
  const bulbGeo = track(new THREE.SphereGeometry(0.068, 10, 8));
  const sockGeo = track(new THREE.CylinderGeometry(0.026, 0.022, 0.06, 8));
  const stringBulbMats: THREE.MeshBasicMaterial[] = [];
  // Two low draped swags flanking the marquee clearly below the rafter beam.
  const swags = [
    new THREE.QuadraticBezierCurve3(new THREE.Vector3(-4.55, 3.68, -1.35), new THREE.Vector3(-3.05, 2.78, -1.25), new THREE.Vector3(-1.42, 3.44, -1.35)),
    new THREE.QuadraticBezierCurve3(new THREE.Vector3(1.42, 3.44, -1.35), new THREE.Vector3(3.05, 2.78, -1.25), new THREE.Vector3(4.55, 3.68, -1.35)),
  ];
  for (const curve of swags) {
    g.add(new THREE.Mesh(track(new THREE.TubeGeometry(curve, 18, 0.014, 6, false)), wireMat));
    for (let i = 1; i <= 5; i++) {
      const pt = curve.getPoint(i / 6);
      const sock = new THREE.Mesh(sockGeo, sockMat); sock.position.set(pt.x, pt.y - 0.04, pt.z);
      const mat = track(new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? "#ffd98a" : "#ffae54", transparent: true, opacity: 0.85 }));
      const bulb = new THREE.Mesh(bulbGeo, mat); bulb.position.set(pt.x, pt.y - 0.1, pt.z);
      g.add(sock, bulb); stringBulbMats.push(mat);
    }
  }
  return stringBulbMats;
}

function buildOverheadFixtures(g: THREE.Group, moteTex: THREE.Texture, track: TrackFn): {
  pendantPivot: THREE.Group; pendantBulbMat: THREE.MeshBasicMaterial;
  stringBulbMats: THREE.MeshBasicMaterial[]; marqueeGlowMat: THREE.MeshBasicMaterial;
} {
  const brass = track(new THREE.MeshStandardMaterial({ color: "#caa055", metalness: 0.08, roughness: 0.86 }));
  const shadeMat = track(new THREE.MeshStandardMaterial({ color: "#2d5f52", roughness: 0.86, metalness: 0.08 }));
  const pendantPivot = new THREE.Group(); pendantPivot.position.set(0, 4.12, -0.55);
  const cord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.64, 6)), brass);
  cord.position.y = -0.32;
  const shade = new THREE.Mesh(track(new THREE.ConeGeometry(0.42, 0.24, 14, 1, true)), shadeMat);
  shade.position.y = -0.64;
  const pendantBulbMat = track(new THREE.MeshBasicMaterial({ color: "#ffda8c" }));
  const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 10, 8)), pendantBulbMat);
  bulb.position.y = -0.72;
  pendantPivot.add(cord, shade, bulb);
  const marquee = new THREE.Mesh(track(new THREE.BoxGeometry(2.7, 0.68, 0.08)), track(new THREE.MeshStandardMaterial({ map: track(makeMarqueeTex()), roughness: 0.92 })));
  marquee.position.set(0, 2.98, -1.92);
  const marqueeGlowMat = track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#ffca6e", transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false }));
  const mGlow = new THREE.Mesh(track(new THREE.PlaneGeometry(3.4, 1.3)), marqueeGlowMat);
  mGlow.position.set(0, 2.98, -1.86);
  const stringBulbMats = buildEdisonString(g, track);
  g.add(pendantPivot, marquee, mGlow);
  return { pendantPivot, pendantBulbMat, stringBulbMats, marqueeGlowMat };
}

export function buildFoundAtticRig(grainTex: THREE.Texture, moteTex: THREE.Texture, track: TrackFn): FoundAtticRig {
  const group = new THREE.Group();
  const { skylightMat } = buildVaultShell(group, grainTex, track);
  const overhead = buildOverheadFixtures(group, moteTex, track);
  const props = buildFoundAtticShelfProps(group, grainTex, moteTex, track);
  const lampLight = new THREE.PointLight("#ffcb80", 2.1, 14, 1.8); lampLight.position.set(0, 3.25, -0.5);
  const atticFill = new THREE.PointLight("#869ed8", 0.95, 16, 1.6); atticFill.position.set(0, 3.0, -2.1);
  const singerSpot = new THREE.PointLight("#ffe0a6", 1.3, 8, 1.6); singerSpot.position.set(0, 2.4, 1.15);
  const bridgeLight = new THREE.PointLight("#ffb0c8", 0.6, 10, 1.7); bridgeLight.position.set(2.15, 2.4, -0.9);
  group.add(lampLight, atticFill, singerSpot, bridgeLight);
  return { group, skylightMat, lampLight, atticFill, singerSpot, bridgeLight, ...overhead, ...props };
}
