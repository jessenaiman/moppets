import * as THREE from "three";

export type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

export interface ShelfPropsHandles {
  readonly cassetteReel: THREE.Group;
  readonly crtMat: THREE.MeshBasicMaterial;
  readonly folioPageMat: THREE.MeshStandardMaterial;
  readonly neonMat: THREE.MeshBasicMaterial;
  readonly neonHaloMat: THREE.MeshBasicMaterial;
  readonly chipPerchMat: THREE.MeshStandardMaterial;
  readonly keyMats: readonly THREE.MeshStandardMaterial[];
}

function makeCrtScreenTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 192; c.height = 144;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(96, 72, 10, 96, 72, 92);
  grad.addColorStop(0, "#6ff5e4"); grad.addColorStop(0.7, "#2aa89c"); grad.addColorStop(1, "#124242");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 192, 144);
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < 144; y += 6) ctx.fillRect(0, y, 192, 2);
  ctx.strokeStyle = "#d9fff9"; ctx.lineWidth = 3; ctx.beginPath();
  for (let x = 16; x < 176; x += 4) {
    const y = 72 + Math.sin(x * 0.14) * 18 * Math.sin(((x - 16) / 160) * Math.PI);
    if (x === 16) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePegboardTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#624837"; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#2b1d15";
  for (let y = 12; y < 128; y += 16) {
    for (let x = 12; x < 128; x += 16) {
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBookPageTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 160;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f4e7c8"; ctx.fillRect(0, 0, 128, 160);
  ctx.fillStyle = "#7a5e44";
  for (let y = 24; y < 138; y += 14) {
    const w = y === 24 ? 54 : y % 42 === 0 ? 74 : 92;
    ctx.fillRect(18, y, w, 4);
  }
  ctx.strokeStyle = "#b99c72"; ctx.lineWidth = 3; ctx.strokeRect(8, 8, 112, 144);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNeonSignTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#24191e"; ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#8a5a52"; ctx.lineWidth = 6; ctx.strokeRect(8, 8, 240, 112);
  ctx.shadowColor = "#ff68a8"; ctx.shadowBlur = 22;
  ctx.fillStyle = "#ffcfe3"; ctx.font = "bold 70px monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("404", 128, 67);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildLeftProps(g: THREE.Group, grainTex: THREE.Texture, track: TrackFn): { cassetteReel: THREE.Group; crtMat: THREE.MeshBasicMaterial } {
  const wood = track(new THREE.MeshStandardMaterial({ color: "#8c5c3b", bumpMap: grainTex, bumpScale: 0.012, roughness: 0.9 }));
  const brass = track(new THREE.MeshStandardMaterial({ color: "#d6ad5e", metalness: 0.08, roughness: 0.86 }));
  const dark = track(new THREE.MeshStandardMaterial({ color: "#2d2224", roughness: 0.9 }));
  // Tracker: ajar wooden drawer with brass label plate, pull bar & spoked cassette reel.
  const drawer = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 0.38, 0.44)), wood);
  drawer.position.set(-3.45, 1.97, -2.02); drawer.rotation.y = 0.2;
  const pull = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.045, 0.06)), brass);
  pull.position.set(-3.4, 1.94, -1.78);
  const label = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.1, 0.02)), track(new THREE.MeshStandardMaterial({ color: "#f1dfc0", roughness: 0.9 })));
  label.position.set(-3.42, 2.06, -1.79); label.rotation.y = 0.2;
  const cassetteReel = new THREE.Group(); cassetteReel.position.set(-3.36, 2.28, -1.96);
  cassetteReel.add(new THREE.Mesh(track(new THREE.TorusGeometry(0.19, 0.026, 8, 20)), brass));
  const spokeGeo = track(new THREE.BoxGeometry(0.34, 0.036, 0.022));
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(spokeGeo, dark); s.rotation.z = (i * Math.PI) / 3; cassetteReel.add(s); }
  cassetteReel.add(new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10)), brass));
  // Tabby: beveled vintage CRT monitor with waveform scanline screen + rotary knobs + LED.
  const crtBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 0.64, 0.44)), track(new THREE.MeshStandardMaterial({ color: "#52463e", roughness: 0.88 })));
  crtBox.position.set(-2.22, 2.1, -2.05);
  const bezel = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.52, 0.06)), track(new THREE.MeshStandardMaterial({ color: "#2b2420", roughness: 0.9 })));
  bezel.position.set(-2.22, 2.11, -1.84);
  const crtMat = track(new THREE.MeshBasicMaterial({ map: track(makeCrtScreenTex()), color: "#d8fff8", transparent: true, opacity: 0.78 }));
  const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.54, 0.39)), crtMat);
  screen.position.set(-2.27, 2.12, -1.8);
  for (const ky of [2.2, 2.04]) {
    const knob = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10)), brass);
    knob.rotation.x = Math.PI / 2; knob.position.set(-1.92, ky, -1.81); g.add(knob);
  }
  const led = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 6, 6)), track(new THREE.MeshBasicMaterial({ color: "#4dffaa" })));
  led.position.set(-1.92, 1.94, -1.81);
  // Gruff: perforated pegboard with brass J-hooks & layered matte plum/charcoal cables.
  const peg = new THREE.Mesh(track(new THREE.BoxGeometry(0.88, 0.76, 0.06)), track(new THREE.MeshStandardMaterial({ map: track(makePegboardTex()), roughness: 0.96 })));
  peg.position.set(-1.12, 2.16, -2.26);
  for (const [dx, rad, col] of [[-0.22, 0.13, "#46353a"], [0.0, 0.16, "#5d3747"], [0.22, 0.12, "#393a3c"]] as const) {
    const hook = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.08, 0.08)), brass);
    hook.position.set(-1.12 + dx, 2.34, -2.19);
    const loop = new THREE.Mesh(track(new THREE.TorusGeometry(rad, 0.028, 7, 16)), track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 })));
    loop.position.set(-1.12 + dx, 2.15, -2.17 + (dx === 0 ? 0.03 : 0)); g.add(hook, loop);
  }
  g.add(drawer, pull, label, cassetteReel, crtBox, bezel, screen, led, peg);
  return { cassetteReel, crtMat };
}

function buildRightProps(g: THREE.Group, grainTex: THREE.Texture, moteTex: THREE.Texture, track: TrackFn): Omit<ShelfPropsHandles, "cassetteReel" | "crtMat"> {
  const brass = track(new THREE.MeshStandardMaterial({ color: "#d8ae5c", metalness: 0.08, roughness: 0.86, emissive: "#4d3410", emissiveIntensity: 0.1 }));
  // Clacker: paneled painted back door + brass knob + wooden key rail with hooked brass keys.
  const door = new THREE.Mesh(track(new THREE.BoxGeometry(1.08, 2.28, 0.08)), track(new THREE.MeshStandardMaterial({ color: "#3d5c5c", bumpMap: grainTex, bumpScale: 0.014, roughness: 0.92 })));
  door.position.set(0, 1.14, -2.32); door.receiveShadow = true;
  const panelMat = track(new THREE.MeshStandardMaterial({ color: "#304a4a", roughness: 0.94 }));
  for (const py of [0.68, 1.54]) {
    const p = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.62, 0.03)), panelMat);
    p.position.set(0, py, -2.27); g.add(p);
  }
  const doorKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 8, 8)), brass);
  doorKnob.position.set(0.38, 1.05, -2.24);
  const rack = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.14, 0.06)), track(new THREE.MeshStandardMaterial({ color: "#68462c", roughness: 0.9 })));
  rack.position.set(0, 2.02, -2.24);
  const keyMats: THREE.MeshStandardMaterial[] = [];
  for (const dx of [-0.24, -0.08, 0.08, 0.24]) {
    const km = track(new THREE.MeshStandardMaterial({ color: "#dfb25e", metalness: 0.08, roughness: 0.86, emissive: "#4d3410", emissiveIntensity: 0.1 }));
    const bow = new THREE.Mesh(track(new THREE.TorusGeometry(0.038, 0.012, 6, 12)), km);
    bow.position.set(dx, 1.94, -2.2);
    const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.15, 0.016)), km);
    blade.position.set(dx, 1.83, -2.2);
    const tooth = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.026, 0.016)), km);
    tooth.position.set(dx + 0.018, 1.79, -2.2);
    g.add(bow, blade, tooth); keyMats.push(km);
  }
  // Folio: angled lectern stand + open burgundy-bound storybook + printed page lines + ribbon.
  const coverMat = track(new THREE.MeshStandardMaterial({ color: "#6b2e2e", roughness: 0.92 }));
  const spine = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.48, 0.05)), coverMat);
  spine.position.set(1.14, 2.02, -2.07); spine.rotation.x = -0.24;
  const pageTex = track(makeBookPageTex());
  const folioPageMat = track(new THREE.MeshStandardMaterial({ map: pageTex, color: "#fff5df", emissive: "#785a2c", emissiveIntensity: 0.14, roughness: 0.92 }));
  const pageL = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.44, 0.035)), folioPageMat);
  pageL.position.set(0.96, 2.03, -2.03); pageL.rotation.set(-0.24, 0.22, 0);
  const pageR = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.44, 0.035)), folioPageMat);
  pageR.position.set(1.32, 2.03, -2.03); pageR.rotation.set(-0.24, -0.22, 0);
  const ribbon = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.28, 0.015)), track(new THREE.MeshStandardMaterial({ color: "#d64538", roughness: 0.85 })));
  ribbon.position.set(1.14, 1.88, -1.96);
  // Neon: "404" bent-tube sign box with standoff pins + soft additive pink halo.
  const neonMat = track(new THREE.MeshBasicMaterial({ map: track(makeNeonSignTex()), color: "#ffd8e4" }));
  const neonBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.94, 0.48, 0.08)), neonMat);
  neonBox.position.set(2.28, 2.1, -2.08);
  const neonHaloMat = track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#ff66aa", transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
  const neonHalo = new THREE.Mesh(track(new THREE.PlaneGeometry(1.75, 1.05)), neonHaloMat);
  neonHalo.position.set(2.28, 2.1, -2.02);
  // Chip: fluted tin nest cup + twig rim + brass perch pedestal & wind-up key.
  const chipPerchMat = track(new THREE.MeshStandardMaterial({ color: "#cf9944", metalness: 0.08, roughness: 0.86, emissive: "#4d300c", emissiveIntensity: 0.1 }));
  const nest = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.19, 0.18, 12)), chipPerchMat);
  nest.position.set(3.42, 1.88, -2.02);
  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.26, 0.03, 6, 14)), track(new THREE.MeshStandardMaterial({ color: "#785334", roughness: 0.96 })));
  rim.rotation.x = Math.PI / 2; rim.position.set(3.42, 1.98, -2.02);
  const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.034, 0.48, 8)), brass);
  post.position.set(3.42, 2.2, -2.02);
  const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.036, 0.036)), chipPerchMat);
  bar.position.set(3.42, 2.4, -2.02);
  const windKey = new THREE.Mesh(track(new THREE.TorusGeometry(0.05, 0.014, 6, 10)), brass);
  windKey.position.set(3.67, 1.88, -2.02);
  g.add(door, doorKnob, rack, spine, pageL, pageR, ribbon, neonBox, neonHalo, nest, rim, post, bar, windKey);
  return { folioPageMat, neonMat, neonHaloMat, chipPerchMat, keyMats };
}

export function buildFoundAtticShelfProps(g: THREE.Group, grainTex: THREE.Texture, moteTex: THREE.Texture, track: TrackFn): ShelfPropsHandles {
  return { ...buildLeftProps(g, grainTex, track), ...buildRightProps(g, grainTex, moteTex, track) };
}
