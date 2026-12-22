import * as THREE from "three";
import { clampDt } from "./paperCraft.ts";
import type { StageTextureRegistry } from "./stageTextures.ts";

export interface ProsceniumMotionHandle {
  readonly update: (elapsedSec: number, dt: number, rms: number, beat: number, active: boolean) => void;
}

interface VuRack {
  readonly bars: readonly THREE.Mesh[];
  readonly mats: readonly THREE.MeshBasicMaterial[];
  readonly phase: number;
}

const VU_COLORS = ["#39d976", "#66e85a", "#e8c83c", "#f5922c", "#ee4530"] as const;

function buildOnAirHalo(proscenium: THREE.Group, reg: StageTextureRegistry, moteTex: THREE.Texture): THREE.MeshBasicMaterial {
  const mat = reg.track(
    new THREE.MeshBasicMaterial({
      map: moteTex,
      color: "#ff442b",
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const halo = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.55, 0.72)), mat);
  halo.position.set(0, 2.38, -1.65);
  proscenium.add(halo);
  return mat;
}

function buildTapeSpools(velvetGroup: THREE.Group, reg: StageTextureRegistry, reelX: number): THREE.Group[] {
  const brass = reg.track(new THREE.MeshStandardMaterial({ color: "#d9b066", emissive: "#3b280d", emissiveIntensity: 0.16, metalness: 0.08, roughness: 0.86 }));
  const tape = reg.track(new THREE.MeshStandardMaterial({ color: "#2b201b", roughness: 0.85 }));
  const spokeGeo = reg.track(new THREE.BoxGeometry(0.25, 0.032, 0.016));
  const rimGeo = reg.track(new THREE.TorusGeometry(0.13, 0.016, 6, 18));
  const discGeo = reg.track(new THREE.CylinderGeometry(0.098, 0.098, 0.01, 14));
  const spools: THREE.Group[] = [];
  for (const dx of [-0.165, 0.165]) {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(rimGeo, brass);
    const disc = new THREE.Mesh(discGeo, tape);
    disc.rotation.x = Math.PI / 2;
    g.add(disc, rim);
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(spokeGeo, brass);
      s.rotation.z = (i * Math.PI) / 3;
      g.add(s);
    }
    g.position.set(reelX + dx, 0.62, -1.36);
    velvetGroup.add(g);
    spools.push(g);
  }
  return spools;
}

function buildVuRack(proscenium: THREE.Group, reg: StageTextureRegistry, x: number, phase: number): VuRack {
  const cabinet = new THREE.Mesh(
    reg.track(new THREE.BoxGeometry(0.28, 0.46, 0.14)),
    reg.track(new THREE.MeshStandardMaterial({ color: "#2b1d14", roughness: 0.9, metalness: 0.1 })),
  );
  cabinet.position.set(x, 0.23, 0.68);
  cabinet.rotation.y = x < 0 ? 0.34 : -0.34;
  proscenium.add(cabinet);
  const bars: THREE.Mesh[] = [];
  const mats: THREE.MeshBasicMaterial[] = [];
  const barGeo = reg.track(new THREE.BoxGeometry(0.18, 0.048, 0.02));
  for (let i = 0; i < VU_COLORS.length; i++) {
    const mat = reg.track(new THREE.MeshBasicMaterial({ color: VU_COLORS[i]!, transparent: true, opacity: 0.22 }));
    const bar = new THREE.Mesh(barGeo, mat);
    bar.position.set(0, -0.14 + i * 0.072, 0.072);
    cabinet.add(bar);
    bars.push(bar);
    mats.push(mat);
  }
  return { bars, mats, phase };
}

function buildSwayingBeams(
  proscenium: THREE.Group,
  reg: StageTextureRegistry,
  beamTex: THREE.Texture,
): { pivots: THREE.Group[]; mats: THREE.MeshBasicMaterial[] } {
  const geo = reg.track(new THREE.CylinderGeometry(0.14, 0.92, 4.4, 20, 1, true));
  geo.translate(0, -2.2, 0);
  const pivots: THREE.Group[] = [];
  const mats: THREE.MeshBasicMaterial[] = [];
  for (const [bx, color] of [[-2.5, "#ffd08a"], [2.5, "#ffd08a"]] as const) {
    const mat = reg.track(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color,
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const pivot = new THREE.Group();
    pivot.position.set(bx, 3.65, -0.75);
    pivot.add(new THREE.Mesh(geo, mat));
    proscenium.add(pivot);
    pivots.push(pivot);
    mats.push(mat);
  }
  return { pivots, mats };
}

function buildGarlandBulbs(velvetGroup: THREE.Group, reg: StageTextureRegistry): { mats: THREE.MeshBasicMaterial[] } {
  const geo = reg.track(new THREE.SphereGeometry(0.036, 8, 6));
  const mats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 10; i++) {
    const mat = reg.track(new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? "#ffd479" : "#ff9b54", transparent: true, opacity: 0.85 }));
    const bulb = new THREE.Mesh(geo, mat);
    const side = i < 5 ? -1 : 1;
    const t = (i % 5) / 4 - 0.5;
    bulb.position.set(side * 1.78 + t * 2.55, 2.48 - Math.cos(t * Math.PI) * 0.14, -1.82);
    velvetGroup.add(bulb);
    mats.push(mat);
  }
  return { mats };
}

function buildWedgePulseRings(proscenium: THREE.Group, reg: StageTextureRegistry, wedgeX: number): THREE.Mesh[] {
  const mat = reg.track(new THREE.MeshBasicMaterial({ color: "#e5a34e", transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  const geo = reg.track(new THREE.RingGeometry(0.09, 0.125, 18));
  const rings: THREE.Mesh[] = [];
  for (const x of [-wedgeX, wedgeX]) {
    const r = new THREE.Mesh(geo, mat);
    r.position.set(x, 0.19, 1.0);
    r.rotation.x = -0.18;
    proscenium.add(r);
    rings.push(r);
  }
  return rings;
}

export function buildProsceniumMotion(
  proscenium: THREE.Group,
  velvetGroup: THREE.Group,
  reg: StageTextureRegistry,
  beamTex: THREE.Texture,
  moteTex: THREE.Texture,
  castCount: number,
): ProsceniumMotionHandle {
  const wide = castCount >= 4;
  const reelX = wide ? 4.35 : 2.6;
  const wedgeX = wide ? 3.55 : 2.35;
  const vuX = wide ? 3.92 : 2.95;
  const onAirMat = buildOnAirHalo(proscenium, reg, moteTex);
  const spools = buildTapeSpools(velvetGroup, reg, reelX);
  const vuRacks = [buildVuRack(proscenium, reg, -vuX, 0), buildVuRack(proscenium, reg, vuX, 1.7)];
  const beams = buildSwayingBeams(proscenium, reg, beamTex);
  const bulbs = buildGarlandBulbs(velvetGroup, reg);
  const rings = buildWedgePulseRings(proscenium, reg, wedgeX);
  let spoolAngle = 0;

  return {
    update(elapsedSec, rawDt, rms, beat, active) {
      const dt = clampDt(rawDt);
      const beatPulse = active ? Math.pow(0.5 + 0.5 * Math.cos(beat * Math.PI * 2), 3) : 0.25 + 0.2 * Math.sin(elapsedSec * 2.2);
      const flicker = 0.92 + 0.08 * Math.sin(elapsedSec * 19.3) * Math.sin(elapsedSec * 7.1);
      onAirMat.opacity = (0.28 + beatPulse * 0.22 + rms * 0.32) * flicker;
      const spin = active ? 2.8 + rms * 3.0 : 0.78;
      spoolAngle -= spin * dt;
      spools.forEach((s, i) => { s.rotation.z = i === 0 ? spoolAngle : spoolAngle * 0.92; });
      for (const rack of vuRacks) {
        const level = (active ? 0.22 + rms * 0.92 + beatPulse * 0.28 : 0.16 + 0.1 * Math.sin(elapsedSec * 2.4 + rack.phase)) * 5;
        rack.mats.forEach((m, i) => {
          const lit = level > i + 0.15;
          m.opacity = lit ? 0.92 : 0.14;
          rack.bars[i]!.scale.x = lit ? 1.0 + rms * 0.08 : 0.85;
        });
      }
      beams.pivots.forEach((p, i) => {
        const dir = i === 0 ? 1 : -1;
        p.rotation.z = dir * (0.28 + Math.sin(elapsedSec * 0.65 + i * 1.8) * 0.16);
        beams.mats[i]!.opacity = 0.055 + beatPulse * 0.025 + rms * 0.05;
      });
      bulbs.mats.forEach((m, i) => {
        m.opacity = 0.58 + 0.42 * (0.5 + 0.5 * Math.sin(elapsedSec * (2.6 + (i % 3) * 0.7) + i * 1.3));
      });
      const ringScale = 1 + beatPulse * 0.18 + rms * 0.32;
      for (const r of rings) r.scale.setScalar(ringScale);
    },
  };
}
