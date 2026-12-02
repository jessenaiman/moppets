/**
 * Stage wrapper binding our `img2threejs` + `gflow` 24-part Spruce Fiddle Set and
 * 18-part Dreadnought Porch Guitar (`createWinterFarmProps.ts`) onto skeletal hand/chest
 * targets (`chin -> LeftHand`, `RightHand -> strings`) inside `GlbPerformer3D`, with
 * feathered alpha-masked musical resonance glow synced to CHIMERA voice energy & beat.
 */
import * as THREE from "three";
import {
  createPorchGuitarParts,
  createPorchSnareAndSticksParts,
  createWinterFiddleParts,
} from "../procedural/winter-farm/createWinterFarmProps.ts";
import { createSoftGlowTexture } from "../stageTextures.ts";

export interface HeldBandPropsUpdateParams {
  readonly activeClip: string;
  readonly accentColor: string;
  readonly level: number;
  readonly beat: number;
  readonly singing: boolean;
  readonly actorHeight: number;
  readonly forwardYawRad: number;
  readonly chinLocal?: THREE.Vector3 | null;
  readonly chestLocal?: THREE.Vector3 | null;
  readonly handLLocal?: THREE.Vector3 | null;
  readonly handRLocal?: THREE.Vector3 | null;
}

export interface HeldBandPropsRig {
  readonly root: THREE.Group;
  readonly fiddleGroup: THREE.Group;
  readonly bowGroup: THREE.Group;
  readonly guitarGroup: THREE.Group;
  update(params: HeldBandPropsUpdateParams): void;
  dispose(): void;
}

const _yAxis = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _tmpTarget = new THREE.Vector3();
const _tmpMid = new THREE.Vector3();
const _tmpFront = new THREE.Vector3();

function orientYAlongAndZOut(
  obj: THREE.Object3D,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  frontHint: THREE.Vector3,
): void {
  _yAxis.subVectors(target, origin);
  if (_yAxis.lengthSq() < 1e-5) {
    _yAxis.set(0.7, 0.5, 0.5).normalize();
  } else {
    _yAxis.normalize();
  }
  _xAxis.crossVectors(_yAxis, frontHint);
  if (_xAxis.lengthSq() < 1e-5) {
    _xAxis.set(1, 0, 0);
  } else {
    _xAxis.normalize();
  }
  _zAxis.crossVectors(_xAxis, _yAxis).normalize();
  _rotMat.makeBasis(_xAxis, _yAxis, _zAxis);
  obj.position.copy(origin);
  obj.quaternion.setFromRotationMatrix(_rotMat);
}

export function createHeldBandPropsRig(): HeldBandPropsRig {
  const root = new THREE.Group();
  root.name = "HeldBandPropsRig3D";

  const glowTex = createSoftGlowTexture("rgba(255,255,255,0.88)", "rgba(255,255,255,0.0)");
  const makeAuraMat = () =>
    new THREE.MeshBasicMaterial({
      ...(glowTex ? { map: glowTex, alphaMap: glowTex } : {}),
      color: "#ffd685",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

  const fiddleAuraMat = makeAuraMat();
  const guitarAuraMat = makeAuraMat();
  const snareAuraMat = makeAuraMat();

  // Reuse the exact `img2threejs` + `gflow` 24-part Fiddle, 18-part Guitar, & 18-part Porch Snare factories!
  const fiddleParts = createWinterFiddleParts({ castShadow: true, receiveShadow: false });
  const fiddleGroup = new THREE.Group();
  fiddleGroup.name = "StageSocketedFiddle3D";
  fiddleGroup.visible = false;
  fiddleParts.fiddleAssembly.position.set(0, -0.04, 0);
  fiddleGroup.add(fiddleParts.fiddleAssembly);

  const fiddleAura = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), fiddleAuraMat);
  fiddleAura.position.set(0, 0.2, 0.048);
  fiddleGroup.add(fiddleAura);

  const bowGroup = new THREE.Group();
  bowGroup.name = "StageSocketedBow3D";
  bowGroup.visible = false;
  fiddleParts.bowAssembly.position.set(0, -0.02, 0);
  bowGroup.add(fiddleParts.bowAssembly);

  const guitarParts = createPorchGuitarParts({ castShadow: true, receiveShadow: false });
  const guitarGroup = new THREE.Group();
  guitarGroup.name = "StageSocketedGuitar3D";
  guitarGroup.visible = false;
  guitarParts.guitarAssembly.position.set(0, -0.26, 0);
  guitarGroup.add(guitarParts.guitarAssembly);

  const guitarAura = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.68), guitarAuraMat);
  guitarAura.position.set(0, 0.05, 0.072);
  guitarGroup.add(guitarAura);

  const snareParts = createPorchSnareAndSticksParts({ castShadow: true, receiveShadow: false });
  const snareGroup = new THREE.Group();
  snareGroup.name = "StageSocketedSnare3D";
  snareGroup.visible = false;
  snareGroup.add(snareParts.snareAssembly);
  const snareAura = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.54), snareAuraMat);
  snareAura.rotation.x = -Math.PI * 0.5;
  snareAura.position.set(0, 0.71, 0);
  snareGroup.add(snareAura);

  const stickLGroup = new THREE.Group();
  stickLGroup.name = "StageSocketedStickL3D";
  stickLGroup.visible = false;
  stickLGroup.add(snareParts.stickL);

  const stickRGroup = new THREE.Group();
  stickRGroup.name = "StageSocketedStickR3D";
  stickRGroup.visible = false;
  stickRGroup.add(snareParts.stickR);

  root.add(fiddleGroup, bowGroup, guitarGroup, snareGroup, stickLGroup, stickRGroup);

  return {
    root,
    fiddleGroup,
    bowGroup,
    guitarGroup,
    update({
      activeClip,
      accentColor,
      level,
      beat,
      singing,
      actorHeight,
      forwardYawRad,
      chinLocal,
      chestLocal,
      handLLocal,
      handRLocal,
    }) {
      const c = activeClip.toLowerCase();
      const showFiddle = c === "playing-the-violin" || c === "violin";
      const showGuitar = c === "guitar-playing" || c === "guitar";
      const showDrums = c === "playing-drums" || c === "drums";
      fiddleGroup.visible = showFiddle;
      bowGroup.visible = showFiddle;
      guitarGroup.visible = showGuitar;
      snareGroup.visible = showDrums;
      stickLGroup.visible = showDrums;
      stickRGroup.visible = showDrums;

      if (!showFiddle && !showGuitar && !showDrums) return;

      const s = Math.max(0.42, actorHeight * 0.62);
      _tmpFront.set(Math.sin(forwardYawRad), 0.32, Math.cos(forwardYawRad)).normalize();

      if (showFiddle) {
        fiddleGroup.scale.setScalar(s);
        bowGroup.scale.setScalar(s);
        const rawChin = chinLocal ?? _tmpMid.set(-0.04 * actorHeight, actorHeight * 0.72, 0.1 * actorHeight);
        // Push chinrest anchor proud of plush animal chests/snouts (`[R-1]`) so the fiddle never buries inside thick torsos
        const chin = _tmpMid.copy(rawChin).addScaledVector(_tmpFront, 0.15 * actorHeight);
        chin.y -= 0.04 * actorHeight;
        const rawHandL =
          handLLocal ?? _tmpTarget.set(0.22 * actorHeight, actorHeight * 0.68, 0.28 * actorHeight);
        const handL = _tmpTarget.copy(rawHandL);
        const minFrontZ = chin.z + Math.cos(forwardYawRad) * 0.12 * actorHeight;
        if (Math.cos(forwardYawRad) > 0.3 && handL.z < minFrontZ) {
          handL.z = minFrontZ;
        }
        orientYAlongAndZOut(fiddleGroup, chin, handL, _tmpFront);

        _tmpMid.lerpVectors(chin, handL, 0.44);
        _tmpMid.y += 0.03 * s;
        const rawHandR =
          handRLocal ??
          _tmpTarget.set(
            -0.2 * actorHeight + Math.sin(beat * Math.PI * 2) * 0.08 * actorHeight,
            actorHeight * 0.62,
            0.24 * actorHeight,
          );
        // Keep bow frog elevated near bridge plane (`[H-1b]`) even when a rig's right arm hangs low
        const bowStroke = Math.sin(beat * Math.PI * 2) * 0.065 * s;
        const bowOrigin = _tmpTarget.set(
          rawHandR.x - 0.05 * s + bowStroke,
          Math.max(rawHandR.y, _tmpMid.y - 0.05 * s),
          Math.max(rawHandR.z, _tmpMid.z + 0.045 * s),
        );
        orientYAlongAndZOut(bowGroup, bowOrigin, _tmpMid, _tmpFront);
      }

      if (showGuitar) {
        guitarGroup.scale.setScalar(s * 0.92);
        const chest = chestLocal ?? _tmpMid.set(-0.04 * actorHeight, actorHeight * 0.52, 0.16 * actorHeight);
        const bodyOrigin = _tmpMid.copy(chest).addScaledVector(_tmpFront, 0.13 * actorHeight);
        bodyOrigin.y -= 0.05 * actorHeight;
        const handL =
          handLLocal ?? _tmpTarget.set(0.26 * actorHeight, actorHeight * 0.58, 0.24 * actorHeight);
        _tmpFront.set(Math.sin(forwardYawRad), 0.08, Math.cos(forwardYawRad)).normalize();
        orientYAlongAndZOut(guitarGroup, bodyOrigin, handL, _tmpFront);
      }

      if (showDrums) {
        const handAvgY =
          handLLocal && handRLocal
            ? (handLLocal.y + handRLocal.y) * 0.5
            : (handLLocal?.y ?? handRLocal?.y ?? actorHeight * 0.52);
        // Adapt snare stand height to seated/crouched `playing-drums` clips (`[MP-3]`) so the drumhead meets the hands
        const targetHeadY = Math.max(actorHeight * 0.28, Math.min(actorHeight * 0.48, handAvgY - 0.03 * actorHeight));
        const drumScale = Math.max(0.38, actorHeight * 0.58);
        snareGroup.scale.setScalar(drumScale);
        stickLGroup.scale.setScalar(drumScale);
        stickRGroup.scale.setScalar(drumScale);
        const standDropY = Math.min(0, targetHeadY - 0.7 * drumScale);
        snareGroup.position.set(
          Math.sin(forwardYawRad) * 0.34 * actorHeight,
          standDropY,
          Math.cos(forwardYawRad) * 0.34 * actorHeight,
        );
        snareGroup.rotation.set(0, forwardYawRad, 0);

        // Aim both hickory sticks from LeftHand / RightHand toward the snare batter head center
        const headY = 0.7 * drumScale + standDropY;
        const snareHeadL = _tmpMid.set(
          snareGroup.position.x + 0.04 * drumScale,
          headY,
          snareGroup.position.z,
        );
        const hL =
          handLLocal ??
          _tmpTarget.set(0.14 * actorHeight, headY + 0.12 * drumScale, 0.18 * actorHeight);
        orientYAlongAndZOut(stickLGroup, hL, snareHeadL, _tmpFront);

        const snareHeadR = _tmpMid.set(
          snareGroup.position.x - 0.04 * drumScale,
          headY,
          snareGroup.position.z,
        );
        const hR =
          handRLocal ??
          _tmpTarget.set(-0.14 * actorHeight, headY + 0.12 * drumScale, 0.18 * actorHeight);
        orientYAlongAndZOut(stickRGroup, hR, snareHeadR, _tmpFront);
      }

      const pulse = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2);
      const energy = singing ? Math.min(1, 0.42 + level * 0.85) : 0.24;
      const alpha = (0.18 + 0.34 * pulse) * energy;
      if (showFiddle) {
        fiddleAuraMat.color.set(accentColor);
        fiddleAuraMat.opacity = alpha;
        fiddleAura.scale.setScalar(0.92 + pulse * 0.2);
      }
      if (showGuitar) {
        guitarAuraMat.color.set(accentColor);
        guitarAuraMat.opacity = alpha;
        guitarAura.scale.setScalar(0.92 + pulse * 0.2);
      }
      if (showDrums) {
        snareAuraMat.color.set(accentColor);
        snareAuraMat.opacity = alpha * 1.15;
        snareAura.scale.setScalar(0.9 + pulse * 0.22);
      }
    },
    dispose() {
      glowTex?.dispose();
      fiddleAuraMat.dispose();
      guitarAuraMat.dispose();
      snareAuraMat.dispose();
      for (const g of [fiddleGroup, bowGroup, guitarGroup, snareGroup, stickLGroup, stickRGroup]) {
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
              mat.dispose();
            }
          }
        });
      }
    },
  };
}
