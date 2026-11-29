/**
 * Measure strikes, claps, footfalls, and outside jolts across every embedded GLB clip.
 *
 * Usage: node tools/measure-cast-events.ts <castId>
 * Writes: src/stage/vfx/<castId>/<castId>Events.generated.json
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

type EventKind = "tick" | "downbeat" | "clap" | "step" | "stomp" | "land" | "jolt";

interface MeasuredSocket {
  readonly parentBone: string;
  readonly localOffset: readonly [number, number, number];
  readonly vertexIndices: readonly number[];
  readonly sampleCount: number;
}

interface MeasuredEvent {
  readonly clip: string;
  readonly t: number;
  readonly kind: EventKind;
  readonly joint: string;
  readonly pos: readonly [number, number, number];
  readonly approachSpeed: number;
  readonly windupStart?: number;
  readonly dir?: readonly [number, number, number];
}

interface ClipStat {
  readonly duration: number;
  readonly samples: number;
  readonly poseReturnDeg: number;
  readonly tipSpeedP50: number;
  readonly tipSpeedP90: number;
  readonly tipSpeedP95: number;
  readonly chestSpeedP90: number;
  readonly meanBodySpeed: number;
  readonly energy: number;
}

const LOCOMOTION_EXCLUDED_FOR_STRIKES = ["walk", "run", "strut", "sneak"] as const;
const LOCOMOTION_SET = new Set<string>(LOCOMOTION_EXCLUDED_FOR_STRIKES);
const REACTION_CLIPS = ["stagger", "panic", "gasp"] as const;
const REACTION_SET = new Set<string>(REACTION_CLIPS);

const round4 = (n: number): number => {
  const v = Math.round(n * 10000) / 10000;
  return Object.is(v, -0) ? 0 : v;
};

const roundVec3 = (v: THREE.Vector3): readonly [number, number, number] => [
  round4(v.x),
  round4(v.y),
  round4(v.z),
];

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, p * (sorted.length - 1)));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const f = idx - lo;
  return sorted[lo] * (1 - f) + sorted[hi] * f;
}

function stripTexturesFromGlb(raw: Uint8Array): ArrayBuffer {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error("Input is not a binary glTF 2.0 (.glb) file.");
  }
  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  if (jsonType !== 0x4e4f534a) {
    throw new Error("First GLB chunk is not JSON.");
  }
  const jsonText = new TextDecoder().decode(raw.subarray(20, 20 + jsonLen));
  const json = JSON.parse(jsonText) as {
    images?: unknown;
    textures?: unknown;
    samplers?: unknown;
    materials?: Array<Record<string, unknown>>;
  };
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const mat of json.materials ?? []) {
    delete mat.normalTexture;
    delete mat.emissiveTexture;
    delete mat.occlusionTexture;
    const pbr = mat.pbrMetallicRoughness as Record<string, unknown> | undefined;
    if (pbr) {
      delete pbr.baseColorTexture;
      delete pbr.metallicRoughnessTexture;
    }
  }
  const encoded = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (encoded.length % 4)) % 4;
  const jsonChunk = new Uint8Array(encoded.length + pad);
  jsonChunk.set(encoded);
  jsonChunk.fill(0x20, encoded.length);

  const rest = raw.subarray(20 + jsonLen);
  const out = new Uint8Array(20 + jsonChunk.length + rest.length);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, 0x46546c67, true);
  outDv.setUint32(4, 2, true);
  outDv.setUint32(8, out.length, true);
  outDv.setUint32(12, jsonChunk.length, true);
  outDv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonChunk, 20);
  out.set(rest, 20 + jsonChunk.length);
  return out.buffer;
}

function findBone(root: THREE.Object3D, name: string): THREE.Bone {
  let found: THREE.Bone | null = null;
  root.traverse((obj) => {
    if (!found && (obj as THREE.Bone).isBone && obj.name === name) {
      found = obj as THREE.Bone;
    }
  });
  if (!found) throw new Error(`Required bone "${name}" not found in GLB.`);
  return found;
}

function computeSocketExtremes(
  skinnedMeshes: readonly THREE.SkinnedMesh[],
  bone: THREE.Bone,
  fraction: number,
  mode: "farthest" | "lowestY",
): { socket: MeasuredSocket; mesh: THREE.SkinnedMesh } {
  const boneWorld = new THREE.Vector3();
  bone.getWorldPosition(boneWorld);
  const candidates: Array<{ mesh: THREE.SkinnedMesh; idx: number; pos: THREE.Vector3; metric: number }> = [];
  const tmp = new THREE.Vector3();
  const seen = new Set<string>();

  for (const mesh of skinnedMeshes) {
    const skeleton = mesh.skeleton;
    if (!skeleton) continue;
    const boneIdx = skeleton.bones.indexOf(bone);
    if (boneIdx < 0) continue;

    const posAttr = mesh.geometry.getAttribute("position");
    const skinIdxAttr = mesh.geometry.getAttribute("skinIndex");
    const skinWtAttr = mesh.geometry.getAttribute("skinWeight");
    if (!posAttr || !skinIdxAttr || !skinWtAttr) continue;

    const weightTotals = new Map<number, number>();
    for (let i = 0; i < posAttr.count; i++) {
      weightTotals.clear();
      for (let c = 0; c < 4; c++) {
        const idx = Math.round(skinIdxAttr.getComponent(i, c));
        const w = skinWtAttr.getComponent(i, c);
        if (w > 0) weightTotals.set(idx, (weightTotals.get(idx) ?? 0) + w);
      }
      let dominantIdx = -1;
      let dominantW = -1;
      for (const [idx, w] of weightTotals) {
        if (w > dominantW) {
          dominantW = w;
          dominantIdx = idx;
        }
      }
      if (dominantIdx !== boneIdx) continue;

      mesh.getVertexPosition(i, tmp);
      mesh.localToWorld(tmp);
      const key = `${Math.round(tmp.x * 1e5)},${Math.round(tmp.y * 1e5)},${Math.round(tmp.z * 1e5)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const metric = mode === "farthest" ? tmp.distanceToSquared(boneWorld) : tmp.y;
      candidates.push({ mesh, idx: i, pos: tmp.clone(), metric });
    }
  }

  if (candidates.length < 20) {
    throw new Error(
      `Socket "${bone.name}" requires at least 20 dominant-bone unique positions, found ${candidates.length}.`,
    );
  }

  candidates.sort((a, b) => (mode === "farthest" ? b.metric - a.metric : a.metric - b.metric));
  const keepCount = Math.min(16, Math.max(8, Math.ceil(candidates.length * fraction)));
  const vertexIndices: number[] = [];
  const meanWorld = new THREE.Vector3();
  const primaryMesh = candidates[0].mesh;
  for (let i = 0; i < keepCount; i++) {
    vertexIndices.push(candidates[i].idx);
    meanWorld.add(candidates[i].pos);
  }
  meanWorld.multiplyScalar(1 / keepCount);

  const localOffset = bone.worldToLocal(meanWorld.clone());
  return {
    mesh: primaryMesh,
    socket: {
      parentBone: bone.name,
      localOffset: roundVec3(localOffset),
      vertexIndices,
      sampleCount: keepCount,
    },
  };
}

function sampleSocketSkinnedWorld(
  mesh: THREE.SkinnedMesh,
  vertexIndices: readonly number[],
  invH: number,
  tmp: THREE.Vector3,
): THREE.Vector3 {
  const out = new THREE.Vector3();
  for (let i = 0; i < vertexIndices.length; i++) {
    mesh.getVertexPosition(vertexIndices[i], tmp);
    mesh.localToWorld(tmp);
    out.add(tmp);
  }
  return out.multiplyScalar(invH / vertexIndices.length);
}

function centralVelocities(pos: readonly THREE.Vector3[], dt: number, k: number): THREE.Vector3[] {
  const n = pos.length;
  const vel: THREE.Vector3[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - k);
    const hi = Math.min(n - 1, i + k);
    const span = Math.max(1e-9, (hi - lo) * dt);
    vel[i] = pos[hi].clone().sub(pos[lo]).multiplyScalar(1 / span);
  }
  return vel;
}

function secondDiffAccels(pos: readonly THREE.Vector3[], dt: number, k: number): THREE.Vector3[] {
  const n = pos.length;
  const invSpan2 = 1 / ((k * dt) * (k * dt));
  const acc: THREE.Vector3[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i < k || i > n - 1 - k) {
      acc[i] = new THREE.Vector3(0, 0, 0);
    } else {
      acc[i] = pos[i + k]
        .clone()
        .addScaledVector(pos[i], -2)
        .add(pos[i - k])
        .multiplyScalar(invSpan2);
    }
  }
  return acc;
}

function clipKeyDt(clip: THREE.AnimationClip): number {
  const track = clip.tracks.find((tr) => tr.times.length > 2);
  if (!track) return 1 / 30;
  let minPositive = Infinity;
  for (let i = 1; i < track.times.length; i++) {
    const d = track.times[i] - track.times[i - 1];
    if (d > 1e-6 && d < minPositive) minPositive = d;
  }
  return Number.isFinite(minPositive) ? minPositive : 1 / 30;
}

async function main(): Promise<void> {
  const castId = (process.argv[2] ?? "click").trim();
  const glbPath = resolve("public", "cast", castId, `${castId}-3d.glb`);
  const outDir = resolve("src", "stage", "vfx", castId);
  const outPath = resolve(outDir, `${castId}Events.generated.json`);

  const rawBytes = new Uint8Array(readFileSync(glbPath));
  const sourceGlbSha256 = createHash("sha256").update(rawBytes).digest("hex");
  const strippedBuf = stripTexturesFromGlb(rawBytes);

  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise<GLTF>((res, rej) => loader.parse(strippedBuf, "", res, rej));

  const scene = gltf.scene;
  scene.updateMatrixWorld(true);

  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  const allBones: THREE.Bone[] = [];
  scene.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      sm.skeleton?.pose();
      sm.skeleton?.update();
      skinnedMeshes.push(sm);
    } else if ((obj as THREE.Bone).isBone) {
      allBones.push(obj as THREE.Bone);
    }
  });
  scene.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(scene, true);
  const H = box.max.y - box.min.y;
  if (!(H > 0.05)) {
    throw new Error(`Unexpected bind-pose figure height H=${H}.`);
  }

  const handL = findBone(scene, "hand_L");
  const handR = findBone(scene, "hand_R");
  const footL = findBone(scene, "foot_L");
  const footR = findBone(scene, "foot_R");
  const head = findBone(scene, "head");
  const chest = findBone(scene, "chest");
  const pelvis = findBone(scene, "pelvis");

  const malletTipLInfo = computeSocketExtremes(skinnedMeshes, handL, 0.01, "farthest");
  const malletTipRInfo = computeSocketExtremes(skinnedMeshes, handR, 0.01, "farthest");
  const soleLInfo = computeSocketExtremes(skinnedMeshes, footL, 0.02, "lowestY");
  const soleRInfo = computeSocketExtremes(skinnedMeshes, footR, 0.02, "lowestY");
  const malletTipL = malletTipLInfo.socket;
  const malletTipR = malletTipRInfo.socket;
  const soleL = soleLInfo.socket;
  const soleR = soleRInfo.socket;

  const tmpVertex = new THREE.Vector3();

  const mixer = new THREE.AnimationMixer(scene);
  const sortedClips = [...gltf.animations].sort((a, b) => a.name.localeCompare(b.name));

  interface RawStrike {
    clip: string;
    t: number;
    joint: string;
    pos: readonly [number, number, number];
    approachSpeed: number;
    windupStart?: number;
  }

  const rawStrikes: RawStrike[] = [];
  const otherEvents: MeasuredEvent[] = [];
  const clipStats: Record<string, ClipStat> = {};
  const joltCandidatesRejectedByName: Record<string, number> = {};
  let headerKeyDt = 1 / 30;

  for (const clip of sortedClips) {
    const dur = Math.max(0.05, clip.duration);
    const n = Math.max(400, Math.ceil(dur * 240)) + 1;
    const dt = dur / (n - 1);
    const keyDt = clipKeyDt(clip);
    headerKeyDt = keyDt;
    const k = Math.max(1, Math.round(keyDt / dt));

    mixer.stopAllAction();
    for (const sm of skinnedMeshes) sm.skeleton?.pose();

    const action = mixer.clipAction(clip);
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.setEffectiveWeight(1);
    action.play();

    const tipLPos: THREE.Vector3[] = new Array(n);
    const tipRPos: THREE.Vector3[] = new Array(n);
    const handLPos: THREE.Vector3[] = new Array(n);
    const handRPos: THREE.Vector3[] = new Array(n);
    const soleLPos: THREE.Vector3[] = new Array(n);
    const soleRPos: THREE.Vector3[] = new Array(n);
    const headPos: THREE.Vector3[] = new Array(n);
    const chestPos: THREE.Vector3[] = new Array(n);
    const pelvisPos: THREE.Vector3[] = new Array(n);

    const startQuats: THREE.Quaternion[] = [];
    const endQuats: THREE.Quaternion[] = [];

    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * dur;
      action.time = t;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      for (const sm of skinnedMeshes) sm.skeleton?.update();

      if (i === 0) {
        for (const b of allBones) startQuats.push(b.quaternion.clone());
      } else if (i === n - 1) {
        for (const b of allBones) endQuats.push(b.quaternion.clone());
      }

      const invH = 1 / H;
      tipLPos[i] = sampleSocketSkinnedWorld(malletTipLInfo.mesh, malletTipL.vertexIndices, invH, tmpVertex);
      tipRPos[i] = sampleSocketSkinnedWorld(malletTipRInfo.mesh, malletTipR.vertexIndices, invH, tmpVertex);
      handLPos[i] = handL.getWorldPosition(new THREE.Vector3()).multiplyScalar(invH);
      handRPos[i] = handR.getWorldPosition(new THREE.Vector3()).multiplyScalar(invH);
      soleLPos[i] = sampleSocketSkinnedWorld(soleLInfo.mesh, soleL.vertexIndices, invH, tmpVertex);
      soleRPos[i] = sampleSocketSkinnedWorld(soleRInfo.mesh, soleR.vertexIndices, invH, tmpVertex);
      headPos[i] = head.getWorldPosition(new THREE.Vector3()).multiplyScalar(invH);
      chestPos[i] = chest.getWorldPosition(new THREE.Vector3()).multiplyScalar(invH);
      pelvisPos[i] = pelvis.getWorldPosition(new THREE.Vector3()).multiplyScalar(invH);
    }

    let poseReturnDeg = 0;
    for (let b = 0; b < allBones.length; b++) {
      const deg = (startQuats[b].angleTo(endQuats[b]) * 180) / Math.PI;
      if (deg > poseReturnDeg) poseReturnDeg = deg;
    }

    const tipLVel = centralVelocities(tipLPos, dt, k);
    const tipRVel = centralVelocities(tipRPos, dt, k);
    const chestVel = centralVelocities(chestPos, dt, k);
    const pelvisVel = centralVelocities(pelvisPos, dt, k);
    const soleLVel = centralVelocities(soleLPos, dt, k);
    const soleRVel = centralVelocities(soleRPos, dt, k);
    const chestAcc = secondDiffAccels(chestPos, dt, k);

    const tipLSpeedsSorted = tipLVel.map((v) => v.length()).sort((a, b) => a - b);
    const tipRSpeedsSorted = tipRVel.map((v) => v.length()).sort((a, b) => a - b);
    const tipLP95 = percentile(tipLSpeedsSorted, 0.95);
    const tipRP95 = percentile(tipRSpeedsSorted, 0.95);

    const pooledTipSpeeds: number[] = [];
    const chestSpeeds: number[] = [];
    let bodySpeedSum = 0;
    for (let i = 0; i < n; i++) {
      const sL = tipLVel[i].length();
      const sR = tipRVel[i].length();
      const sP = pelvisVel[i].length();
      pooledTipSpeeds.push(sL, sR);
      chestSpeeds.push(chestVel[i].length());
      bodySpeedSum += (sP + sL + sR) / 3;
    }
    pooledTipSpeeds.sort((a, b) => a - b);
    chestSpeeds.sort((a, b) => a - b);

    const tipSpeedP50 = percentile(pooledTipSpeeds, 0.5);
    const tipSpeedP90 = percentile(pooledTipSpeeds, 0.9);
    const tipSpeedP95 = percentile(pooledTipSpeeds, 0.95);
    const chestSpeedP90 = percentile(chestSpeeds, 0.9);
    const meanBodySpeed = bodySpeedSum / n;

    const clipEventsForEnergy: Array<{ approachSpeed: number }> = [];

    // 1) Strikes on mallet tips (excluded for locomotion clips)
    if (!LOCOMOTION_SET.has(clip.name)) {
      const preSamples = Math.max(1, Math.round(0.1 / dt));
      const minGap = Math.max(1, Math.round(0.1 / dt));
      const minWindupSamples = Math.max(1, Math.ceil(0.06 / dt));

      const scanTip = (
        jointName: string,
        posArr: THREE.Vector3[],
        velArr: THREE.Vector3[],
        ownTipP95: number,
      ) => {
        const minDown = Math.max(0.5, 0.35 * ownTipP95);
        let lastStrikeIdx = -99999;
        for (let i = 1; i < n; i++) {
          if (!(velArr[i - 1].y < 0 && velArr[i].y >= 0)) continue;
          let down = 0;
          const lo = Math.max(0, i - preSamples);
          for (let q = lo; q <= i; q++) {
            const d = -velArr[q].y;
            if (d > down) down = d;
          }
          if (down < minDown) continue;
          if (!(posArr[i].y < chestPos[i].y)) continue;
          if (i - lastStrikeIdx < minGap) continue;
          lastStrikeIdx = i;

          let windupStart: number | undefined;
          for (let j = i - minWindupSamples; j >= 1; j--) {
            if (velArr[j - 1].y >= 0 && velArr[j].y < 0) {
              windupStart = round4((j / (n - 1)) * dur);
              break;
            }
          }

          const ev: RawStrike = {
            clip: clip.name,
            t: round4((i / (n - 1)) * dur),
            joint: jointName,
            pos: roundVec3(posArr[i]),
            approachSpeed: round4(down),
            ...(windupStart !== undefined ? { windupStart } : {}),
          };
          rawStrikes.push(ev);
          clipEventsForEnergy.push(ev);
        }
      };

      scanTip("malletTip_L", tipLPos, tipLVel, tipLP95);
      scanTip("malletTip_R", tipRPos, tipRVel, tipRP95);
    }

    // 2) Claps between malletTip_L and malletTip_R
    {
      const dist: number[] = new Array(n);
      for (let i = 0; i < n; i++) dist[i] = tipLPos[i].distanceTo(tipRPos[i]);
      const preSamples = Math.max(1, Math.round(0.1 / dt));
      const minGap = Math.max(1, Math.round(0.15 / dt));
      let lastClapIdx = -99999;

      for (let i = k; i < n - k; i++) {
        if (!(dist[i] <= dist[i - 1] && dist[i] <= dist[i + 1])) continue;
        if (dist[i] > 0.07) continue;

        let maxClosing = 0;
        const lo = Math.max(k, i - preSamples);
        for (let q = lo; q <= i; q++) {
          const closing = (dist[q - k] - dist[q]) / (k * dt);
          if (closing > maxClosing) maxClosing = closing;
        }
        if (maxClosing < 0.25) continue;
        if (i - lastClapIdx < minGap) continue;

        lastClapIdx = i;
        const mid = tipLPos[i].clone().add(tipRPos[i]).multiplyScalar(0.5);
        const axis = tipRPos[i].clone().sub(tipLPos[i]);
        if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0);
        else axis.normalize();

        const ev: MeasuredEvent = {
          clip: clip.name,
          t: round4((i / (n - 1)) * dur),
          kind: "clap",
          joint: "malletTips_mid",
          pos: roundVec3(mid),
          approachSpeed: round4(maxClosing),
          dir: roundVec3(axis),
        };
        otherEvents.push(ev);
        clipEventsForEnergy.push(ev);
      }
    }

    // 3) Footfalls on sole_L and sole_R (adaptive per clip and per sole)
    {
      const win133 = Math.max(1, Math.round(0.133 / dt));
      const win150 = Math.max(1, Math.round(0.15 / dt));

      const scanSole = (
        jointName: string,
        solePos: THREE.Vector3[],
        soleVel: THREE.Vector3[],
      ) => {
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < n; i++) {
          if (solePos[i].y < minY) minY = solePos[i].y;
          if (solePos[i].y > maxY) maxY = solePos[i].y;
        }
        const range = maxY - minY;
        if (range < 0.02) return;
        const contactY = minY + 0.3 * range;
        const armY = minY + 0.65 * range;

        let armed = false;
        for (let i = 0; i < n; i++) {
          if (solePos[i].y >= armY) {
            armed = true;
            continue;
          }
          if (!armed) continue;
          if (solePos[i].y <= contactY) {
            armed = false;
            let down = 0;
            const lo133 = Math.max(0, i - win133);
            for (let q = lo133; q <= i; q++) {
              const d = -soleVel[q].y;
              if (d > down) down = d;
            }
            if (down < 0.1) continue;

            let bothHigh = false;
            const lo150 = Math.max(0, i - win150);
            for (let q = lo150; q <= i; q++) {
              if (soleLPos[q].y > 0.04 && soleRPos[q].y > 0.04) {
                bothHigh = true;
                break;
              }
            }
            const kind: EventKind = bothHigh ? "land" : down >= 1.0 ? "stomp" : "step";
            const ev: MeasuredEvent = {
              clip: clip.name,
              t: round4((i / (n - 1)) * dur),
              kind,
              joint: jointName,
              pos: roundVec3(solePos[i]),
              approachSpeed: round4(down),
            };
            otherEvents.push(ev);
            clipEventsForEnergy.push(ev);
          }
        }
      };

      scanSole("sole_L", soleLPos, soleLVel);
      scanSole("sole_R", soleRPos, soleRVel);
    }

    // 4) Jolts: chest horizontal acceleration local maxima while planted (reaction clips only)
    {
      const aXZ: number[] = new Array(n);
      for (let i = 0; i < n; i++) {
        aXZ[i] = Math.hypot(chestAcc[i].x, chestAcc[i].z);
      }
      const interiorSorted = aXZ.slice(k, Math.max(k + 1, n - k)).sort((a, b) => a - b);
      const medianAXZ = percentile(interiorSorted, 0.5);
      const minAccel = Math.max(2.0, 4 * medianAXZ);
      const win100 = Math.max(1, Math.round(0.1 / dt));
      const minGap = Math.max(1, Math.round(0.15 / dt));
      let lastJoltIdx = -99999;

      for (let i = k + 1; i < n - k - 1; i++) {
        if (!(aXZ[i] >= aXZ[i - 1] && aXZ[i] >= aXZ[i + 1])) continue;
        if (aXZ[i] < minAccel) continue;
        if (soleLPos[i].y > 0.03 || soleRPos[i].y > 0.03) continue;

        let pelvisQuiet = true;
        const lo100 = Math.max(0, i - win100);
        for (let q = lo100; q <= i; q++) {
          if (Math.hypot(pelvisVel[q].x, pelvisVel[q].z) >= 0.1) {
            pelvisQuiet = false;
            break;
          }
        }
        if (!pelvisQuiet) continue;
        if (i - lastJoltIdx < minGap) continue;

        lastJoltIdx = i;
        if (!REACTION_SET.has(clip.name)) {
          joltCandidatesRejectedByName[clip.name] = (joltCandidatesRejectedByName[clip.name] ?? 0) + 1;
          continue;
        }

        const dirVec = new THREE.Vector3(chestAcc[i].x, 0, chestAcc[i].z);
        if (dirVec.lengthSq() > 1e-10) dirVec.normalize();
        else dirVec.set(0, 0, 1);

        const ev: MeasuredEvent = {
          clip: clip.name,
          t: round4((i / (n - 1)) * dur),
          kind: "jolt",
          joint: "chest",
          pos: roundVec3(chestPos[i]),
          approachSpeed: round4(aXZ[i]),
          dir: roundVec3(dirVec),
        };
        otherEvents.push(ev);
        clipEventsForEnergy.push(ev);
      }
    }

    let energy = 2 * tipSpeedP90;
    for (const ev of clipEventsForEnergy) {
      energy += ev.approachSpeed * ev.approachSpeed;
    }

    clipStats[clip.name] = {
      duration: round4(dur),
      samples: n,
      poseReturnDeg: round4(poseReturnDeg),
      tipSpeedP50: round4(tipSpeedP50),
      tipSpeedP90: round4(tipSpeedP90),
      tipSpeedP95: round4(tipSpeedP95),
      chestSpeedP90: round4(chestSpeedP90),
      meanBodySpeed: round4(meanBodySpeed),
      energy: round4(energy),
    };
  }

  // Classify strikes: downbeat if other tip has accepted strike within 60 ms or approachSpeed >= 75th percentile across all strikes
  const strikeSpeeds = rawStrikes.map((s) => s.approachSpeed).sort((a, b) => a - b);
  const strikeP75 = percentile(strikeSpeeds, 0.75);
  const strikeEvents: MeasuredEvent[] = rawStrikes.map((s, idx) => {
    let paired = false;
    for (let j = 0; j < rawStrikes.length; j++) {
      if (j === idx) continue;
      const o = rawStrikes[j];
      if (o.clip === s.clip && o.joint !== s.joint && Math.abs(o.t - s.t) <= 0.06) {
        paired = true;
        break;
      }
    }
    const kind: EventKind = paired || s.approachSpeed >= strikeP75 ? "downbeat" : "tick";
    return {
      clip: s.clip,
      t: s.t,
      kind,
      joint: s.joint,
      pos: s.pos,
      approachSpeed: s.approachSpeed,
      ...(s.windupStart !== undefined ? { windupStart: s.windupStart } : {}),
    };
  });

  const events = [...strikeEvents, ...otherEvents].sort((a, b) =>
    a.clip !== b.clip ? a.clip.localeCompare(b.clip) : a.t - b.t || a.joint.localeCompare(b.joint),
  );

  const output = {
    castId,
    sourceGlbSha256,
    H: round4(H),
    samplesRule: "N = max(400, ceil(duration * 240)) + 1",
    smoothing:
      "central differences over ±1 keyframe (keyDt); clips are 30 fps linear-keyed, so raw 240 Hz derivatives spike at key corners",
    keyDt: round4(headerKeyDt),
    sockets: {
      malletTip_L: malletTipL,
      malletTip_R: malletTipR,
      sole_L: soleL,
      sole_R: soleR,
    },
    locomotionExcluded: {
      clips: LOCOMOTION_EXCLUDED_FOR_STRIKES,
      reason:
        "Locomotion arm swings cross vy<0->vy>=0 and slow at reversal like a strike; excluded by name so walking/running arms trigger trails and footfalls instead of mallet sparks.",
    },
    reactionClips: {
      clips: REACTION_CLIPS,
      reason:
        "kinematics alone cannot separate a shove from a self-driven lean (bow/sit/strut also pass), so external-force clips are named, as Raz named its locomotion",
    },
    joltCandidatesRejectedByName,
    definitions: {
      sockets:
        "Dominant-bone ownership, farthest (malletTip) or lowest-Y (sole) unique positions (deduped to 1e-5, max(8, ceil(1%)) capped at 16), skinned per sample.",
      tick: "Mallet tip smoothed vy reversal (<0 to >=0), max downward speed in preceding 100ms >= max(0.5, 0.35 * own tipSpeedP95), below chest Y, >=100ms gap; single strike below set p75.",
      downbeat: "Accepted mallet strike either paired with opposite tip within 60ms or approachSpeed >= 75th percentile of all strikes.",
      clap: "Local minimum of |malletTip_L - malletTip_R| <= 0.07 H with closing speed (spacing k) >= 0.25 H/s in preceding 100ms, >=150ms gap.",
      step: "Adaptive sole crossing <= min + 0.3*range after arm >= min + 0.65*range (range >= 0.02 H), max downward speed over preceding 133ms >= 0.1 H/s (< 1.0 H/s), not airborne.",
      stomp: "Adaptive sole crossing like step with downward speed >= 1.0 H/s.",
      land: "Adaptive sole crossing where both soles were > 0.04 H at the same sample within preceding 150ms.",
      jolt: "Chest XZ second-diff accel (spacing k) local max >= max(2.0, 4*clipMedian), both soles <= 0.03 H, pelvis XZ speed < 0.1 H/s over preceding 100ms, emitted only for reactionClips.",
    },
    clipStats,
    events,
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");

  // Summary printout
  const perClipCounts: Record<string, Record<string, number>> = {};
  for (const clip of sortedClips) perClipCounts[clip.name] = {};
  for (const ev of events) {
    const map = perClipCounts[ev.clip];
    map[ev.kind] = (map[ev.kind] ?? 0) + 1;
  }
  console.log(`Wrote ${events.length} events across ${sortedClips.length} clips (H=${round4(H)}) -> ${outPath}`);
  console.log("Events per clip per kind:");
  for (const [c, m] of Object.entries(perClipCounts)) {
    const parts = Object.entries(m)
      .map(([k, v]) => `${k}:${v}`)
      .join(" ");
    console.log(`  ${c.padEnd(10)} energy=${String(clipStats[c].energy).padStart(7)}  ${parts || "(none)"}`);
  }
  const byEnergy = Object.entries(clipStats).sort((a, b) => b[1].energy - a[1].energy);
  console.log(
    "Top 3 loudest:",
    byEnergy
      .slice(0, 3)
      .map(([k, s]) => `${k}(${s.energy})`)
      .join(", "),
  );
  console.log(
    "Top 3 quietest:",
    byEnergy
      .slice(-3)
      .reverse()
      .map(([k, s]) => `${k}(${s.energy})`)
      .join(", "),
  );
  const jolts = events.filter((e) => e.kind === "jolt");
  console.log(`Jolts (${jolts.length}):`);
  for (const j of jolts) {
    console.log(`  ${j.clip} t=${j.t} accel=${j.approachSpeed} dir=${JSON.stringify(j.dir)} pos=${JSON.stringify(j.pos)}`);
  }
}

await main();
