import * as THREE from "three";

export type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

export interface FoundAtticRig {
  readonly group: THREE.Group;
  readonly cassetteReel: THREE.Group;
  readonly pendantPivot: THREE.Group;
  readonly pendantBulbMat: THREE.MeshBasicMaterial;
  readonly stringBulbMats: readonly THREE.MeshBasicMaterial[];
  readonly marqueeGlowMat: THREE.MeshBasicMaterial;
  readonly crtMat: THREE.MeshBasicMaterial;
  readonly neonMat: THREE.MeshBasicMaterial;
  readonly folioPageMat: THREE.MeshStandardMaterial;
  readonly chipPerchMat: THREE.MeshStandardMaterial;
  readonly keyMats: readonly THREE.MeshStandardMaterial[];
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
    const shade = ["#735036", "#67462f", "#7a563b", "#63432c"][p]!;
    ctx.fillStyle = shade; ctx.fillRect(0, y0, 512, plankH - 2);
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

function makeNeonSignTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#24191e"; ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#6c4842"; ctx.lineWidth = 8; ctx.strokeRect(8, 8, 240, 112);
  ctx.shadowColor = "#ff68a8"; ctx.shadowBlur = 18;
  ctx.fillStyle = "#ffbfd9"; ctx.font = "bold 68px monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("404", 128, 68);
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
  const backWall = new THREE.Mesh(track(new THREE.PlaneGeometry(18, 6.4)), wallMat);
  backWall.position.set(0, 3.1, -2.38); backWall.receiveShadow = true;
  const trimMat = track(new THREE.MeshStandardMaterial({ color: "#684830", bumpMap: grainTex, bumpScale: 0.012, roughness: 0.92 }));
  const wainscot = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.56, 0.14)), trimMat);
  wainscot.position.set(0, 0.28, -2.32); wainscot.receiveShadow = true;
  const shelf = new THREE.Mesh(track(new THREE.BoxGeometry(10.8, 0.11, 0.56)), trimMat);
  shelf.position.set(0, 1.72, -2.1); shelf.castShadow = true; shelf.receiveShadow = true;
  // Side cut-cardboard cubby wings enclosing the attic workshop warmly.
  for (const sx of [-4.95, 4.95]) {
    const side = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 4.4, 1.45)), wallMat);
    side.position.set(sx, 2.2, -1.65); side.castShadow = true; side.receiveShadow = true;
    const lip = new THREE.Mesh(track(new THREE.BoxGeometry(0.98, 0.1, 1.5)), trimMat);
    lip.position.set(sx, 1.72, -1.65); g.add(side, lip);
  }
  const skylightMat = track(new THREE.MeshBasicMaterial({ color: "#5868a0", transparent: true, opacity: 0.42 }));
  const sky = new THREE.Mesh(track(new THREE.CircleGeometry(1.55, 24, 0, Math.PI)), skylightMat);
  sky.position.set(0, 2.62, -2.35);
  // Dark attic rafters + thin coil clutter at floor corners.
  const rafterMat = track(new THREE.MeshStandardMaterial({ color: "#32221a", roughness: 0.95 }));
  const beam = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.26, 0.34)), rafterMat);
  beam.position.set(0, 3.82, -1.8);
  const coilMat = track(new THREE.MeshStandardMaterial({ color: "#4e3e44", roughness: 0.92 }));
  for (const cx of [-4.08, 4.18]) {
    const coil = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.04, 8, 18)), coilMat);
    coil.rotation.x = Math.PI / 2; coil.position.set(cx, 0.04, 0.85); g.add(coil);
  }
  g.add(floor, backWall, wainscot, shelf, sky, beam);
  return { skylightMat };
}

function buildOverheadFixtures(g: THREE.Group, track: TrackFn): {
  pendantPivot: THREE.Group; pendantBulbMat: THREE.MeshBasicMaterial;
  stringBulbMats: THREE.MeshBasicMaterial[]; marqueeGlowMat: THREE.MeshBasicMaterial;
} {
  const brass = track(new THREE.MeshStandardMaterial({ color: "#caa055", metalness: 0.52, roughness: 0.38 }));
  const shadeMat = track(new THREE.MeshStandardMaterial({ color: "#2d5f52", roughness: 0.72, metalness: 0.22 }));
  const pendantPivot = new THREE.Group(); pendantPivot.position.set(0, 4.05, -0.55);
  const cord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6)), brass);
  cord.position.y = -0.31;
  const shade = new THREE.Mesh(track(new THREE.ConeGeometry(0.42, 0.24, 14, 1, true)), shadeMat);
  shade.position.y = -0.62;
  const pendantBulbMat = track(new THREE.MeshBasicMaterial({ color: "#ffda8c" }));
  const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 10, 8)), pendantBulbMat);
  bulb.position.y = -0.7;
  pendantPivot.add(cord, shade, bulb);
  // "404 · BELONG" cardboard marquee banner.
  const mTex = track(makeMarqueeTex());
  const marquee = new THREE.Mesh(track(new THREE.BoxGeometry(2.7, 0.68, 0.08)), track(new THREE.MeshStandardMaterial({ map: mTex, roughness: 0.86 })));
  marquee.position.set(0, 3.04, -1.92);
  const marqueeGlowMat = track(new THREE.MeshBasicMaterial({ color: "#ffca6e", transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }));
  const mGlow = new THREE.Mesh(track(new THREE.PlaneGeometry(2.95, 0.88)), marqueeGlowMat);
  mGlow.position.set(0, 3.04, -1.86);
  // Hanging Edison string bulbs across attic ceiling.
  const stringBulbMats: THREE.MeshBasicMaterial[] = [];
  const bGeo = track(new THREE.SphereGeometry(0.055, 8, 6));
  for (let i = 0; i < 11; i++) {
    const t = i / 10 - 0.5;
    const mat = track(new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? "#ffd98a" : "#ffac5c", transparent: true, opacity: 0.72 }));
    const sb = new THREE.Mesh(bGeo, mat);
    sb.position.set(t * 8.4, 2.74 + Math.abs(t) * 0.62, -1.62);
    g.add(sb); stringBulbMats.push(mat);
  }
  g.add(pendantPivot, marquee, mGlow);
  return { pendantPivot, pendantBulbMat, stringBulbMats, marqueeGlowMat };
}

function buildLeftShelfProps(g: THREE.Group, grainTex: THREE.Texture, track: TrackFn): {
  cassetteReel: THREE.Group; crtMat: THREE.MeshBasicMaterial;
} {
  const wood = track(new THREE.MeshStandardMaterial({ color: "#8c5c3b", bumpMap: grainTex, bumpScale: 0.012, roughness: 0.9 }));
  const brass = track(new THREE.MeshStandardMaterial({ color: "#d8aa58", metalness: 0.5, roughness: 0.4 }));
  const dark = track(new THREE.MeshStandardMaterial({ color: "#2d2224", roughness: 0.9 }));
  // Tracker: ajar desk drawer with spinning cassette reel spool peeking out.
  const drawer = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.36, 0.42)), wood);
  drawer.position.set(-3.45, 1.96, -2.02); drawer.rotation.y = 0.22;
  const pull = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.04, 0.06)), brass);
  pull.position.set(-3.4, 1.96, -1.8);
  const cassetteReel = new THREE.Group(); cassetteReel.position.set(-3.36, 2.24, -1.96);
  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.18, 0.024, 8, 18)), brass);
  const spokeGeo = track(new THREE.BoxGeometry(0.32, 0.032, 0.02));
  cassetteReel.add(rim);
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(spokeGeo, dark); s.rotation.z = (i * Math.PI) / 3; cassetteReel.add(s); }
  // Tabby: dusty vintage CRT monitor glowing soft cyan-teal.
  const crtBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.62, 0.42)), track(new THREE.MeshStandardMaterial({ color: "#4e443d", roughness: 0.88 })));
  crtBox.position.set(-2.22, 2.09, -2.05);
  const crtMat = track(new THREE.MeshBasicMaterial({ color: "#45cfc0", transparent: true, opacity: 0.62 }));
  const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.56, 0.42)), crtMat);
  screen.position.set(-2.22, 2.11, -1.83);
  // Gruff: coiled cable pegboard with dangling matte plum/charcoal loops.
  const peg = new THREE.Mesh(track(new THREE.BoxGeometry(0.84, 0.72, 0.06)), track(new THREE.MeshStandardMaterial({ color: "#5e4635", bumpMap: grainTex, bumpScale: 0.014, roughness: 0.96 })));
  peg.position.set(-1.12, 2.14, -2.26);
  for (const dx of [-0.2, 0.0, 0.2]) {
    const loop = new THREE.Mesh(track(new THREE.TorusGeometry(0.12, 0.028, 6, 14)), track(new THREE.MeshStandardMaterial({ color: dx === 0 ? "#5a3d4c" : "#3a3136", roughness: 0.94 })));
    loop.position.set(-1.12 + dx, 2.12, -2.18); g.add(loop);
  }
  g.add(drawer, pull, cassetteReel, crtBox, screen, peg);
  return { cassetteReel, crtMat };
}

function buildRightShelfProps(g: THREE.Group, grainTex: THREE.Texture, track: TrackFn): {
  folioPageMat: THREE.MeshStandardMaterial; neonMat: THREE.MeshBasicMaterial;
  chipPerchMat: THREE.MeshStandardMaterial; keyMats: THREE.MeshStandardMaterial[];
} {
  // Clacker: miniature painted back door + brass key rack centered behind vault.
  const door = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 2.28, 0.08)), track(new THREE.MeshStandardMaterial({ color: "#3d5c5c", bumpMap: grainTex, bumpScale: 0.014, roughness: 0.92 })));
  door.position.set(0, 1.14, -2.32); door.receiveShadow = true;
  const rack = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.14, 0.06)), track(new THREE.MeshStandardMaterial({ color: "#68462c", roughness: 0.9 })));
  rack.position.set(0, 1.98, -2.24);
  const keyMats: THREE.MeshStandardMaterial[] = [];
  for (const dx of [-0.22, -0.07, 0.08, 0.23]) {
    const km = track(new THREE.MeshStandardMaterial({ color: "#e0b356", metalness: 0.58, roughness: 0.34, emissive: "#5e3e12", emissiveIntensity: 0.12 }));
    const key = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.2, 0.02)), km);
    key.position.set(dx, 1.84, -2.22); g.add(key); keyMats.push(km);
  }
  // Folio: open storybook lectern with cream pages & brass bookmark.
  const folioPageMat = track(new THREE.MeshStandardMaterial({ color: "#f6ebd0", emissive: "#785a2c", emissiveIntensity: 0.14, roughness: 0.92 }));
  const pageL = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.44, 0.04)), folioPageMat);
  pageL.position.set(0.98, 2.02, -2.04); pageL.rotation.set(-0.22, 0.26, 0);
  const pageR = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.44, 0.04)), folioPageMat);
  pageR.position.set(1.3, 2.02, -2.04); pageR.rotation.set(-0.22, -0.26, 0);
  // Neon: warm amber/pink bent-tube "404" sign.
  const nTex = track(makeNeonSignTex());
  const neonMat = track(new THREE.MeshBasicMaterial({ map: nTex, color: "#ffd8e4" }));
  const neonBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.46, 0.08)), neonMat);
  neonBox.position.set(2.26, 2.1, -2.08);
  // Chip: cozy music-box bird perch / tin nest.
  const chipPerchMat = track(new THREE.MeshStandardMaterial({ color: "#d99e42", metalness: 0.42, roughness: 0.45, emissive: "#5e380e", emissiveIntensity: 0.12 }));
  const nest = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.2, 0.18, 12)), chipPerchMat);
  nest.position.set(3.42, 1.88, -2.02);
  const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 8)), track(new THREE.MeshStandardMaterial({ color: "#684830", roughness: 0.9 })));
  post.position.set(3.42, 2.18, -2.02);
  const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.035, 0.035)), chipPerchMat);
  bar.position.set(3.42, 2.38, -2.02);
  g.add(door, rack, pageL, pageR, neonBox, nest, post, bar);
  return { folioPageMat, neonMat, chipPerchMat, keyMats };
}

export function buildFoundAtticRig(grainTex: THREE.Texture, track: TrackFn): FoundAtticRig {
  const group = new THREE.Group();
  const { skylightMat } = buildVaultShell(group, grainTex, track);
  const overhead = buildOverheadFixtures(group, track);
  const left = buildLeftShelfProps(group, grainTex, track);
  const right = buildRightShelfProps(group, grainTex, track);
  const lampLight = new THREE.PointLight("#ffcb80", 2.1, 14, 1.8); lampLight.position.set(0, 3.25, -0.5);
  const atticFill = new THREE.PointLight("#869ed8", 0.95, 16, 1.6); atticFill.position.set(0, 3.0, -2.1);
  const singerSpot = new THREE.PointLight("#ffe0a6", 1.3, 8, 1.6); singerSpot.position.set(0, 2.4, 1.15);
  const bridgeLight = new THREE.PointLight("#ffb0c8", 0.6, 10, 1.7); bridgeLight.position.set(2.15, 2.4, -0.9);
  group.add(lampLight, atticFill, singerSpot, bridgeLight);
  return { group, skylightMat, lampLight, atticFill, singerSpot, bridgeLight, ...overhead, ...left, ...right };
}
