import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { buildFoundAtticRig } from "./foundAtticParts.ts";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function computeAtticCameraCue(aspect: number, fovDeg: number, _count: number, ctx: RideContext) {
  const sec = ctx.sectionName.toLowerCase();
  const isBridge = ctx.active && sec.includes("bridge");
  const isFinale = ctx.active && (sec.includes("chorus 4") || sec.includes("finale"));
  const actT = clamp01((ctx.beat - ctx.sectionStartBeat) / Math.max(4, ctx.sectionSpanBeats));
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  // Wide framing holds all 7 GLBs, back door, key rack, shelf props, Edison string & marquee inside 52% Hero pane.
  const fitDist = 4.95 / Math.max(0.28, vHalfTan * aspect) - 1.9;
  const baseDist = Math.max(8.8, fitDist);
  const push = isBridge ? -0.75 * Math.sin(actT * Math.PI) : isFinale ? 0.45 : 0;
  const dist = Math.max(8.2, baseDist + push);
  return {
    posX: isBridge ? 0.35 * Math.sin(actT * Math.PI) : 0,
    posY: 1.96 + Math.max(0, dist - 8.8) * 0.06,
    posZ: dist,
    lookX: 0,
    lookY: 1.54,
  };
}

/**
 * Bespoke 8th backdrop for `13 · Found Things`: cozy 1979 Lost & Found Attic / 404 Workshop
 * with clamped-dt damped spring-follow pendant sway, separate spin-quaternion drawer reel,
 * visible twinkling Edison festoon swags, and 7 detailed lyric-matched shelf props.
 */
export function createFoundAtticBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => { disposables.push(item); return item; };
  const rig = buildFoundAtticRig(grainTex, moteTex, track);
  const baseReelQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const swayQuat = new THREE.Quaternion();
  let curSpotX = 0, pendAngle = 0, pendVel = 0, reelAngle = 0;

  return {
    group: rig.group,
    update(elapsedSec, rms, ctx) {
      const dt = Math.min(0.05, Math.max(0, ctx.dt));
      const sec = ctx.sectionName.toLowerCase();
      const isBridge = sec.includes("bridge");
      const isFinale = sec.includes("chorus 4") || sec.includes("finale");
      const isChorus = sec.includes("chorus") && !isFinale;
      const pulse = ctx.active ? Math.pow(0.5 + 0.5 * Math.cos(ctx.beat * Math.PI * 2), 3) : 0.25;

      // 4-act lighting progression: intimate amber -> twilight bridge -> full golden finale bloom.
      rig.lampLight.color.set(isBridge ? "#d8a8dc" : "#ffcb80");
      rig.lampLight.intensity = isFinale ? 2.95 + pulse * 0.55 : isBridge ? 1.4 : isChorus ? 2.4 + rms * 0.4 : 2.0 + rms * 0.25;
      rig.atticFill.color.set(isFinale ? "#ffdfaa" : isBridge ? "#8684dc" : "#869ed8");
      rig.atticFill.intensity = isFinale ? 1.45 : isBridge ? 1.25 : 0.9;
      rig.skylightMat.color.set(isFinale ? "#ffbe7a" : isBridge ? "#6e5ba8" : "#5868a0");
      rig.skylightMat.opacity = isFinale ? 0.55 : isBridge ? 0.52 : 0.36;

      // Damped spring-follow sway on hanging Edison pendant converging toward active vocalist lean.
      const targetX = ctx.focusX ?? 0;
      curSpotX += (targetX - curSpotX) * (1 - Math.exp(-4.5 * dt));
      const swayTarget = THREE.MathUtils.clamp(-curSpotX * 0.022, -0.09, 0.09) + Math.sin(elapsedSec * 0.92) * 0.028;
      pendVel += ((swayTarget - pendAngle) * 14 - pendVel * 2.8) * dt;
      pendAngle += pendVel * dt;
      swayQuat.setFromAxisAngle(Z_AXIS, pendAngle);
      rig.pendantPivot.quaternion.copy(swayQuat);
      rig.singerSpot.position.x = curSpotX;
      rig.singerSpot.intensity = ctx.active ? 1.45 + rms * 0.75 : 0.8;

      // Wake Folio / Neon / Chip shelf props softly in Bridge & blaze warmly in Finale.
      const rightWake = isFinale ? 1.0 : isBridge ? 0.92 : 0.38;
      rig.bridgeLight.intensity = rightWake * 1.45 + (isFinale ? pulse * 0.4 : 0);
      rig.folioPageMat.emissiveIntensity = 0.08 + rightWake * 0.36;
      rig.chipPerchMat.emissiveIntensity = 0.08 + rightWake * 0.48;
      rig.neonMat.color.set(isBridge || isFinale ? "#ffe4ef" : "#bfa0ad");
      rig.neonHaloMat.opacity = isFinale ? 0.28 + pulse * 0.14 : isBridge ? 0.24 : 0.09;
      rig.crtMat.opacity = 0.62 + (isChorus || isFinale ? 0.22 : 0) + (curSpotX < -1.2 ? 0.16 : 0);
      for (const km of rig.keyMats) km.emissiveIntensity = 0.08 + (Math.abs(curSpotX) < 0.8 ? 0.38 : 0.08) + (isFinale ? 0.22 : 0);

      // Independent spin quaternion on Tracker's cassette spool (elapsed-seconds integration).
      reelAngle -= dt * (isFinale ? 3.2 : ctx.active ? 1.9 + rms * 2.0 : 0.65);
      spinQuat.setFromAxisAngle(Z_AXIS, reelAngle);
      rig.cassetteReel.quaternion.copy(baseReelQuat).multiply(spinQuat);

      rig.marqueeGlowMat.opacity = isFinale ? 0.28 + pulse * 0.14 : isChorus ? 0.13 + rms * 0.08 : 0.06;
      rig.pendantBulbMat.color.set(isBridge ? "#e6c4ff" : "#ffda8c");
      rig.stringBulbMats.forEach((m, i) => {
        const tw = 0.62 + 0.38 * Math.sin(elapsedSec * (2.4 + (i % 3) * 0.8) + i * 1.2);
        m.opacity = (isFinale ? 0.96 : isBridge ? 0.68 : isChorus ? 0.84 : 0.64) * tw;
      });
    },
    getCameraCue: computeAtticCameraCue,
    dispose() { curSpotX = 0; pendAngle = 0; pendVel = 0; reelAngle = 0; for (const d of disposables) d.dispose(); },
  };
}
