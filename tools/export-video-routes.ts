import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { replyJson, STUDIO_PROJECTS_DIR } from "./song-route-handlers.ts";

function resolveVideoPaths(episodeParam: string | null): { episode: string; videoDir: string; mp4Path: string; ogvPath: string } | null {
  const slug = (episodeParam ?? "").trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return null;
  const epDir = resolve(STUDIO_PROJECTS_DIR, slug);
  if (!epDir.startsWith(`${STUDIO_PROJECTS_DIR}/`)) return null;
  const videoDir = resolve(epDir, "video");
  return {
    episode: slug,
    videoDir,
    mp4Path: resolve(videoDir, "stage_previz_24fps.mp4"),
    ogvPath: resolve(videoDir, "stage_previz_24fps.ogv"),
  };
}

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((res, rej) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => res(Buffer.concat(chunks)));
    req.on("error", rej);
  });
}

function finalizeMp4AndOgv(rawMp4Path: string, mp4Path: string, ogvPath: string, fps: number): Promise<void> {
  const runFfmpeg = (args: string[], label: string) =>
    new Promise<void>((res, rej) => {
      const proc = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      proc.stderr?.on("data", (d: Buffer) => { stderr += d.toString("utf8"); });
      proc.once("error", rej);
      proc.once("close", (code) => (code === 0 ? res() : rej(new Error(`ffmpeg ${label} failed (${code}): ${stderr.slice(-400)}`))));
    });
  return runFfmpeg(["-y", "-i", rawMp4Path, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", mp4Path], "AAC MP4 remux")
    .then(() => runFfmpeg(["-y", "-i", mp4Path, "-c:v", "libtheora", "-q:v", "8", "-r", String(fps), "-c:a", "libvorbis", "-q:a", "6", "-ar", "48000", "-shortest", ogvPath], "OGV transcode"));
}

export async function handleSaveVideo(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") return replyJson(res, 405, { ok: false, error: "POST only" });
  const url = new URL(req.url ?? "/", "http://x");
  const paths = resolveVideoPaths(url.searchParams.get("episode"));
  if (!paths) return replyJson(res, 400, { ok: false, error: "Invalid episode slug" });
  const rawFps = Number(url.searchParams.get("fps") ?? "24");
  const fps = Number.isFinite(rawFps) ? Math.min(60, Math.max(12, Math.round(rawFps))) : 24;
  try {
    const buf = await readRawBody(req);
    if (buf.length < 32 || buf.subarray(4, 8).toString("ascii") !== "ftyp") {
      return replyJson(res, 400, { ok: false, error: "Invalid MP4 payload (missing ISO BMFF ftyp box)" });
    }
    mkdirSync(paths.videoDir, { recursive: true });
    const rawPath = resolve(paths.videoDir, ".webcodecs_upload.mp4");
    writeFileSync(rawPath, buf);
    await finalizeMp4AndOgv(rawPath, paths.mp4Path, paths.ogvPath, fps);
    replyJson(res, 200, { ok: true, mp4Path: paths.mp4Path, ogvPath: paths.ogvPath, bytes: buf.length, fps });
  } catch (err) {
    replyJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

export async function handleSaveLayout(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") return replyJson(res, 405, { ok: false, error: "POST only" });
  const url = new URL(req.url ?? "/", "http://x");
  const slug = (url.searchParams.get("episode") ?? "").trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return replyJson(res, 400, { ok: false, error: "Invalid episode slug" });
  const epDir = resolve(STUDIO_PROJECTS_DIR, slug);
  if (!epDir.startsWith(`${STUDIO_PROJECTS_DIR}/`)) return replyJson(res, 400, { ok: false, error: "Invalid episode path" });
  try {
    const buf = await readRawBody(req);
    if (buf.length < 32) return replyJson(res, 400, { ok: false, error: "Empty glTF layout body" });
    const blockingDir = resolve(epDir, "blocking");
    mkdirSync(blockingDir, { recursive: true });
    const outPath = resolve(blockingDir, "stage_previz_layout.gltf");
    writeFileSync(outPath, buf);
    replyJson(res, 200, { ok: true, path: outPath, bytes: buf.length });
  } catch (err) {
    replyJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

export async function handleSaveGlb(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") return replyJson(res, 405, { ok: false, error: "POST only" });
  const url = new URL(req.url ?? "/", "http://x");
  const slug = (url.searchParams.get("episode") ?? "").trim();
  const file = (url.searchParams.get("file") ?? "00_caravan_set.glb").trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return replyJson(res, 400, { ok: false, error: "Invalid episode slug" });
  if (!/^[a-z0-9][a-z0-9._-]*\.glb$/i.test(file)) return replyJson(res, 400, { ok: false, error: "Invalid GLB filename" });
  const epDir = resolve(STUDIO_PROJECTS_DIR, slug);
  if (!epDir.startsWith(`${STUDIO_PROJECTS_DIR}/`)) return replyJson(res, 400, { ok: false, error: "Invalid episode path" });
  try {
    const buf = await readRawBody(req);
    if (buf.length < 12 || buf.subarray(0, 4).toString("ascii") !== "glTF") {
      return replyJson(res, 400, { ok: false, error: "Invalid binary glTF payload" });
    }
    const blockingDir = resolve(epDir, "blocking");
    const outPath = resolve(blockingDir, file);
    if (!outPath.startsWith(`${blockingDir}/`)) return replyJson(res, 400, { ok: false, error: "Invalid output path" });
    mkdirSync(blockingDir, { recursive: true });
    writeFileSync(outPath, buf);
    replyJson(res, 200, { ok: true, path: outPath, bytes: buf.length });
  } catch (err) {
    replyJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}
