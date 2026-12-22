import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { StageBlockingFrame } from "./stageCueCurves.ts";
import type { CameraRigFrame } from "./stageVideoCapture.ts";

export interface ExportStageLayoutInput {
  readonly fps: number;
  readonly width: number;
  readonly height: number;
  readonly cameraRig: readonly CameraRigFrame[];
  readonly stageBlocking: Readonly<Record<string, readonly StageBlockingFrame[]>>;
}

interface StaticCamSpec {
  readonly name: string;
  readonly pos: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly fov: number;
}

function pickRepresentativeFrame(
  frames: readonly CameraRigFrame[],
  presets: readonly string[],
): CameraRigFrame | undefined {
  const matches = frames.filter((f) => presets.includes(f.preset));
  if (!matches.length) return undefined;
  return matches[Math.floor(matches.length / 2)];
}

function makeCameraNode(name: string, spec: StaticCamSpec, aspect: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(spec.fov, aspect, 0.2, 420);
  cam.name = name;
  cam.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
  cam.up.set(0, 1, 0);
  cam.lookAt(spec.lookAt[0], spec.lookAt[1], spec.lookAt[2]);
  return cam;
}

function buildStaticCameraSpecs(cameraRig: readonly CameraRigFrame[]): StaticCamSpec[] {
  const wide = cameraRig.find((f) => f.preset === "wide");
  const twoShot = pickRepresentativeFrame(cameraRig, ["two-shot"]);
  const close = pickRepresentativeFrame(cameraRig, ["closeup", "reaction"]);
  const lowAngle = pickRepresentativeFrame(cameraRig, ["low-angle"]);
  const toSpec = (name: string, hit: CameraRigFrame | undefined, fbPos: [number, number, number], fbLook: [number, number, number]): StaticCamSpec => ({
    name,
    pos: hit?.pos ?? fbPos,
    lookAt: hit?.lookAt ?? fbLook,
    fov: hit?.fov ?? 34,
  });
  return [
    toSpec("CAM_1_Wide_Caravan", wide, [-0.65, 4.6, 12.6], [-0.65, 1.36, 0]),
    toSpec("CAM_2_TwoShot_Deck", twoShot, [-1.17, 2.24, 5.1], [-1.17, 1.98, 0.25]),
    toSpec("CAM_3_Hero_Close_Horn", close, [1.38, 2.0, 4.5], [1.52, 1.7, 0.44]),
    toSpec("CAM_4_LowAngle_Action", lowAngle, [-1.48, 1.44, 3.6], [-1.82, 1.92, 0.14]),
  ];
}

function buildProgramCameraTracks(
  frames: readonly CameraRigFrame[],
  fps: number,
  camName: string,
): THREE.KeyframeTrack[] {
  if (!frames.length) return [];
  const times = new Float32Array(frames.length);
  const positions = new Float32Array(frames.length * 3);
  const quaternions = new Float32Array(frames.length * 4);
  const probe = new THREE.PerspectiveCamera(34, 16 / 9, 0.2, 420);
  probe.up.set(0, 1, 0);

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    times[i] = f.f / fps;
    positions[i * 3] = f.pos[0];
    positions[i * 3 + 1] = f.pos[1];
    positions[i * 3 + 2] = f.pos[2];
    probe.position.set(f.pos[0], f.pos[1], f.pos[2]);
    probe.lookAt(f.lookAt[0], f.lookAt[1], f.lookAt[2]);
    quaternions[i * 4] = probe.quaternion.x;
    quaternions[i * 4 + 1] = probe.quaternion.y;
    quaternions[i * 4 + 2] = probe.quaternion.z;
    quaternions[i * 4 + 3] = probe.quaternion.w;
  }
  return [
    new THREE.VectorKeyframeTrack(`${camName}.position`, times, positions),
    new THREE.QuaternionKeyframeTrack(`${camName}.quaternion`, times, quaternions),
  ];
}

function buildCastAnchorTracks(
  nodeName: string,
  frames: readonly StageBlockingFrame[],
  fps: number,
): THREE.KeyframeTrack[] {
  if (!frames.length) return [];
  const times = new Float32Array(frames.length);
  const positions = new Float32Array(frames.length * 3);
  const quaternions = new Float32Array(frames.length * 4);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    times[i] = f.f / fps;
    positions[i * 3] = f.x;
    positions[i * 3 + 1] = f.y;
    positions[i * 3 + 2] = f.z;
    q.setFromAxisAngle(yAxis, f.yaw);
    quaternions[i * 4] = q.x;
    quaternions[i * 4 + 1] = q.y;
    quaternions[i * 4 + 2] = q.z;
    quaternions[i * 4 + 3] = q.w;
  }
  return [
    new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, positions),
    new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, quaternions),
  ];
}

/**
 * Export 4 static reference cinema cameras, animated `CAM_0_Program_Cut`, and animated `Cast_<id>`
 * anchor nodes as embedded-buffer `.gltf` JSON (clean import in both Blender 5.3 and Godot 4.8).
 */
export async function buildStageLayoutGltfJson(input: ExportStageLayoutInput): Promise<string> {
  const aspect = input.width / Math.max(1, input.height);
  const scene = new THREE.Scene();
  scene.name = "StagePrevizLayout";
  const tracks: THREE.KeyframeTrack[] = [];

  for (const spec of buildStaticCameraSpecs(input.cameraRig)) {
    scene.add(makeCameraNode(spec.name, spec, aspect));
  }
  const firstFrame = input.cameraRig[0];
  const progCam = makeCameraNode("CAM_0_Program_Cut", {
    name: "CAM_0_Program_Cut",
    pos: firstFrame?.pos ?? [-0.65, 4.6, 12.6],
    lookAt: firstFrame?.lookAt ?? [-0.65, 1.36, 0],
    fov: firstFrame?.fov ?? 34,
  }, aspect);
  scene.add(progCam);
  tracks.push(...buildProgramCameraTracks(input.cameraRig, input.fps, progCam.name));

  for (const [id, frames] of Object.entries(input.stageBlocking)) {
    const anchor = new THREE.Object3D();
    anchor.name = `Cast_${id}`;
    const f0 = frames[0];
    if (f0) {
      anchor.position.set(f0.x, f0.y, f0.z);
      anchor.rotation.set(0, f0.yaw, 0);
    }
    scene.add(anchor);
    tracks.push(...buildCastAnchorTracks(anchor.name, frames, input.fps));
  }

  const clip = new THREE.AnimationClip("StagePreviz24fps", -1, tracks);
  const exporter = new GLTFExporter();
  const gltf = await exporter.parseAsync(scene, { binary: false, animations: [clip] });
  return `${JSON.stringify(gltf, null, 2)}\n`;
}
