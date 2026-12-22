import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { buildFoundAtticRig } from "./foundAtticParts.ts";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function computeAtticCameraCue(aspect: number, fovDeg: number, _count: number, ctx: RideContext) {
  const sec = ctx.sectionName.toLowerCase();
  const isBridge = ctx.active && sec.includes("bridge");
  const isFinale = ctx.active && (sec.includes("chorus 4") || sec.includes("finale"));
  const actT = clamp01((ctx.beat - ctx.sectionStartBeat) / Math.max(4, ctx.sectionSpanBeats));
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  // Wide framing holds all 7 GLBs, back door, key rack, shelf props, Edison pendant & marquee inside 52% Hero pane.
  const fitDist = 4.95 / Math.max(0.28, vHalfTan * aspect) - 1.9;
  const baseDist = Math.max(8.8, fitDist);
  const push = isBridge ? -0.75 * Math.sin(actT * Math.PI) : isFinale ? 0.45 : 0;
  const dist = Math.max(8.2, baseDist + push);
  return {
    posX: isBridge ? 0.35 * Math.sin(actT * Math.PI) : 0,
    posY: 1.92 + Math.max(0, dist - 8.8) * 0.06,
    posZ: dist,
    lookX: 0,
    lookY: 1.48,
  };
}

/**
 * Bespoke 8th backdrop for `13 · Found Things`: cozy 1979 Lost & Found Attic / 404 Workshop
 * with 4-act lighting progression, 7 lyric-matched shelf props, spinning drawer reel, and marquee bloom.
 */
export function createFoundAtticBackdrop(grainTex: THREE.Texture): AnimatedBackdropHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => { disposables.push(item); return item; };
  const rig = buildFoundAtticRig(grainTex, track);
  let curSpotX = 0;

  return {
    group: rig.group,
    update(elapsedSec, rms, ctx) {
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

      // Gentle pendant sway & singer follow-spot lean toward active vocalist.
      rig.pendantPivot.rotation.z = Math.sin(elapsedSec * 0.9) * 0.045;
      const targetX = ctx.focusX ?? Math.sin(elapsedSec * 0.4) * 0.6;
      curSpotX += (targetX - curSpotX) * Math.min(1, ctx.dt * 4.5);
      rig.singerSpot.position.x = curSpotX;
      rig.singerSpot.intensity = ctx.active ? 1.45 + rms * 0.75 : 0.8;

      // Wake Folio / Neon / Chip shelf props softly in Bridge & blaze warmly in Finale.
      const rightWake = isFinale ? 1.0 : isBridge ? 0.92 : 0.38;
      rig.bridgeLight.intensity = rightWake * 1.45 + (isFinale ? pulse * 0.4 : 0);
      rig.folioPageMat.emissiveIntensity = 0.08 + rightWake * 0.36;
      rig.chipPerchMat.emissiveIntensity = 0.08 + rightWake * 0.48;
      rig.neonMat.color.set(isBridge || isFinale ? "#ffe4ef" : "#bfa0ad");
      rig.crtMat.opacity = 0.42 + (isChorus || isFinale ? 0.32 : 0) + (curSpotX < -1.2 ? 0.25 : 0);
      for (const km of rig.keyMats) km.emissiveIntensity = 0.08 + (Math.abs(curSpotX) < 0.8 ? 0.38 : 0.08) + (isFinale ? 0.22 : 0);

      // Spinning cassette spool in Tracker's drawer + Edison string twinkle + marquee bloom.
      rig.cassetteReel.rotation.z = -elapsedSec * (isFinale ? 3.2 : ctx.active ? 1.85 + rms * 2.0 : 0.55);
      rig.marqueeGlowMat.opacity = isFinale ? 0.28 + pulse * 0.14 : isChorus ? 0.13 + rms * 0.08 : 0.06;
      rig.pendantBulbMat.color.set(isBridge ? "#e6c4ff" : "#ffda8c");
      rig.stringBulbMats.forEach((m, i) => {
        const tw = 0.55 + 0.45 * Math.sin(elapsedSec * (2.4 + (i % 3) * 0.8) + i * 1.2);
        m.opacity = (isFinale ? 0.92 : isBridge ? 0.58 : isChorus ? 0.72 : 0.42) * tw;
      });
    },
    getCameraCue: computeAtticCameraCue,
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
