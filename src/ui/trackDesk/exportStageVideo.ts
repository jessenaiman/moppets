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

interface SaveVideoResponse {
  readonly ok: boolean;
  readonly mp4Path?: string;
  readonly ogvPath?: string;
  readonly bytes?: number;
  readonly error?: string;
}

async function uploadEncodedMp4(episodeSlug: string, fps: number, mp4Bytes: Uint8Array): Promise<SaveVideoResponse> {
  const url = `/__export/save-video?episode=${encodeURIComponent(episodeSlug)}&fps=${fps}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "video/mp4" },
    body: new Uint8Array(mp4Bytes),
  });
  const data = (await res.json()) as SaveVideoResponse;
  if (!res.ok || !data.ok) throw new Error(data.error ?? `HTTP ${res.status} on ${url}`);
  return data;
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
  if (!hasStageCaptureTarget()) {
    throw new Error("Stage view must be mounted before exporting 24 FPS video.");
  }

  onProgress?.("Rendering audio stems…");
  const vocal = await exportVocalStems(piece, episodeSlug);
  const band = import.meta.env.DEV && hasAccompaniment(piece) ? await renderBandStem(songId, episodeSlug) : null;
  const mixRes = await exportWav(undefined, undefined, true);
  const mixSaved = await postExport(`/__export/save-wav?file=mix_preview.wav&episode=${encodeURIComponent(episodeSlug)}`, mixRes.bytes);
  if (!mixSaved) downloadBinary("mix_preview.wav", mixRes.bytes, "audio/wav");
  const durationSec = mixRes.durationSec;

  onProgress?.("Encoding 24 FPS WebCodecs MP4 (mediabunny)…");
  const videoRes = await renderDeterministicStageVideo({
    piece,
    durationSec,
    fps: 24,
    width: 1280,
    height: 720,
    audio: { left: mixRes.left, right: mixRes.right, sampleRate: mixRes.sampleRate },
    onProgress: (frame, total) => onProgress?.(`Encoding 24 FPS… ${frame}/${total}`),
  });

  let savedDesc = "stage_previz_24fps.mp4 (downloaded)";
  if (import.meta.env.DEV) {
    onProgress?.("Saving MP4 & OGV to episode folder…");
    const saved = await uploadEncodedMp4(episodeSlug, videoRes.fps, videoRes.mp4Bytes);
    savedDesc = `${saved.mp4Path} + ${saved.ogvPath}`;
  } else {
    downloadBinary("stage_previz_24fps.mp4", videoRes.mp4Bytes.slice().buffer, "video/mp4");
  }

  const { layoutSaved, cueSaved } = await saveLayoutAndCueSheet(piece, episodeSlug, durationSec, vocal.vocalFiles, band?.file ?? null, videoRes, onProgress);
  return `Exported ${videoRes.frames}f 24 FPS WebCodecs video (${savedDesc}), ${vocal.savedCount} vocal stems${band ? ` + ${band.file}` : ""}, ${layoutSaved ? "layout.gltf, " : ""}${cueSaved ?? "cues_24fps.json"}`;
}
