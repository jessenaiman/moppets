import { exportWav } from "../../choir/ensemble.ts";
import { hasAccompaniment } from "../../choir/mix.ts";
import type { Piece } from "../../choir/music.ts";
import { buildStageLayoutGltfJson } from "../../stage/exportStageLayoutGltf.ts";
import { hasStageCaptureTarget, renderDeterministicStageVideo } from "../../stage/stageVideoCapture.ts";
import { triggerBrowserDownload } from "../songRepository.ts";
import {
  buildLiveCueSheet,
  downloadBinary,
  downloadMidiBundleFile,
  exportVocalStems,
  postExport,
  renderBandStem,
} from "./exportActions.ts";

interface VideoStartResponse {
  readonly ok: boolean;
  readonly session?: string;
  readonly mp4Path?: string;
  readonly ogvPath?: string;
  readonly error?: string;
}

interface VideoFinishResponse {
  readonly ok: boolean;
  readonly mp4Path?: string;
  readonly ogvPath?: string;
  readonly frames?: number;
  readonly error?: string;
}

async function postJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { method: "POST" });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status} on ${url}`);
  return data;
}

async function streamFrame(session: string, blob: Blob): Promise<void> {
  const res = await fetch(`/__export/video-frame?session=${encodeURIComponent(session)}`, {
    method: "POST",
    body: blob,
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => `HTTP ${res.status}`);
    throw new Error(`Video frame upload failed: ${msg}`);
  }
}

async function saveLayoutAndCueSheet(
  piece: Piece,
  episodeSlug: string,
  durationSec: number,
  vocalFiles: Record<string, string>,
  bandFile: string | null,
  videoRes: Awaited<ReturnType<typeof renderDeterministicStageVideo>>,
  onProgress?: (label: string) => void,
): Promise<{ layoutSaved: string | null; cueSaved: string | null }> {
  onProgress?.("Saving 3D camera & blocking layout…");
  const layoutJson = await buildStageLayoutGltfJson({
    fps: videoRes.fps,
    width: videoRes.width,
    height: videoRes.height,
    cameraRig: videoRes.cameraRig,
    stageBlocking: videoRes.stageBlocking,
  });
  const layoutSaved = await postExport(`/__export/save-layout?episode=${encodeURIComponent(episodeSlug)}`, layoutJson);
  const midiFile = downloadMidiBundleFile(piece, episodeSlug);
  const cueJson = JSON.stringify(
    buildLiveCueSheet(episodeSlug, piece, durationSec, vocalFiles, bandFile, midiFile, {
      stageBlocking: videoRes.stageBlocking,
      cameraRig: videoRes.cameraRig,
      video: {
        mp4: "video/stage_previz_24fps.mp4",
        ogv: "video/stage_previz_24fps.ogv",
        fps: videoRes.fps,
        width: videoRes.width,
        height: videoRes.height,
        frames: videoRes.frames,
        ...(layoutSaved ? { layoutGltf: "../blocking/stage_previz_layout.gltf" } : {}),
      },
    }),
    null,
    2,
  ) + "\n";
  const cueSaved = await postExport(`/__export/save?file=cues_24fps.json&episode=${encodeURIComponent(episodeSlug)}`, cueJson);
  if (!cueSaved) triggerBrowserDownload("cues_24fps.json", cueJson, "application/json");
  return { layoutSaved, cueSaved };
}

export async function exportEpisodeVideoBundle(
  piece: Piece,
  episodeSlug: string,
  songId = episodeSlug,
  onProgress?: (label: string) => void,
): Promise<string> {
  if (!import.meta.env.DEV) {
    throw new Error("24 FPS video export requires the local Vite dev server (ffmpeg mux route).");
  }
  if (!hasStageCaptureTarget()) {
    throw new Error("Stage view must be mounted before exporting 24 FPS video.");
  }

  onProgress?.("Rendering audio stems…");
  const vocal = await exportVocalStems(piece, episodeSlug);
  const band = hasAccompaniment(piece) ? await renderBandStem(songId, episodeSlug) : null;
  const mixRes = await exportWav(undefined, undefined, true);
  const mixSaved = await postExport(`/__export/save-wav?file=mix_preview.wav&episode=${encodeURIComponent(episodeSlug)}`, mixRes.bytes);
  if (!mixSaved) downloadBinary("mix_preview.wav", mixRes.bytes, "audio/wav");
  const durationSec = mixRes.durationSec;

  onProgress?.("Starting 24 FPS ffmpeg mux…");
  const start = await postJson<VideoStartResponse>(`/__export/video-start?episode=${encodeURIComponent(episodeSlug)}&fps=24`);
  if (!start.ok || !start.session) throw new Error(start.error ?? "Failed to start video export session");

  const videoRes = await renderDeterministicStageVideo({
    piece, durationSec, fps: 24, width: 1280, height: 720,
    onProgress: (frame, total) => onProgress?.(`Rendering 24 FPS… ${frame}/${total}`),
    onFrameBlob: async (_frame, blob) => streamFrame(start.session!, blob),
  });

  onProgress?.("Muxing MP4 & OGV…");
  const finish = await postJson<VideoFinishResponse>(
    `/__export/video-finish?session=${encodeURIComponent(start.session)}&episode=${encodeURIComponent(episodeSlug)}`,
  );
  if (!finish.ok) throw new Error(finish.error ?? "Video mux finish failed");

  const { layoutSaved, cueSaved } = await saveLayoutAndCueSheet(piece, episodeSlug, durationSec, vocal.vocalFiles, band?.file ?? null, videoRes, onProgress);
  return `Exported ${videoRes.frames}f 24 FPS video (${finish.mp4Path} + ${finish.ogvPath}), ${vocal.savedCount} vocal stems${band ? ` + ${band.file}` : ""}, ${layoutSaved ? "layout.gltf, " : ""}${cueSaved ?? "cues_24fps.json"}`;
}
