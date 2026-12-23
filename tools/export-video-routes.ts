import { spawn, type ChildProcessByStdio } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { replyJson, STUDIO_PROJECTS_DIR } from "./song-route-handlers.ts";

interface VideoSession {
  readonly id: string;
  readonly episode: string;
  readonly fps: number;
  readonly hasAudio: boolean;
  readonly mp4Path: string;
  readonly ogvPath: string;
  readonly proc: ChildProcessByStdio<Writable, null, Readable>;
  stderr: string;
  frames: number;
  readonly exitPromise: Promise<number | null>;
}

const sessions = new Map<string, VideoSession>();

function resolveVideoPaths(episodeParam: string | null): { episode: string; videoDir: string; mixPath: string; mp4Path: string; ogvPath: string } | null {
  const slug = (episodeParam ?? "").trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return null;
  const epDir = resolve(STUDIO_PROJECTS_DIR, slug);
  if (!epDir.startsWith(`${STUDIO_PROJECTS_DIR}/`)) return null;
  const videoDir = resolve(epDir, "video");
  return {
    episode: slug,
    videoDir,
    mixPath: resolve(epDir, "audio", "mix_preview.wav"),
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

function writePipe(stream: Writable, buf: Buffer): Promise<void> {
  return new Promise((res, rej) => {
    const ok = stream.write(buf, (err) => {
      if (err) rej(err);
      else if (ok) res();
    });
    if (!ok) stream.once("drain", () => res());
  });
}

function buildMp4Args(fps: number, mixPath: string, hasAudio: boolean, mp4Path: string): string[] {
  const base = ["-y", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(fps), "-i", "-"];
  if (hasAudio) {
    base.push("-i", mixPath, "-map", "0:v:0", "-map", "1:a:0");
  }
  base.push("-vf", "scale=in_range=full:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-color_range", "tv", "-r", String(fps));
  if (hasAudio) {
    base.push("-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest");
  }
  base.push("-movflags", "+faststart", mp4Path);
  return base;
}

function transcodeOgv(mp4Path: string, ogvPath: string, fps: number, hasAudio: boolean): Promise<void> {
  const args = ["-y", "-i", mp4Path, "-c:v", "libtheora", "-q:v", "8", "-r", String(fps)];
  if (hasAudio) {
    args.push("-c:a", "libvorbis", "-q:a", "6", "-ar", "48000", "-shortest");
  }
  args.push(ogvPath);
  return new Promise((res, rej) => {
    const proc = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    proc.stderr?.on("data", (d: Buffer) => { stderr += d.toString("utf8"); });
    proc.once("error", rej);
    proc.once("close", (code) => {
      if (code === 0) res();
      else rej(new Error(`ffmpeg OGV transcode failed (code ${code}): ${stderr.slice(-400)}`));
    });
  });
}

export function handleVideoStart(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "POST") return replyJson(res, 405, { ok: false, error: "POST only" });
  const url = new URL(req.url ?? "/", "http://x");
  const paths = resolveVideoPaths(url.searchParams.get("episode"));
  if (!paths) return replyJson(res, 400, { ok: false, error: "Invalid episode slug" });
  const rawFps = Number(url.searchParams.get("fps") ?? "24");
  const fps = Number.isFinite(rawFps) ? Math.min(60, Math.max(12, Math.round(rawFps))) : 24;
  mkdirSync(paths.videoDir, { recursive: true });
  const hasAudio = existsSync(paths.mixPath);
  const args = buildMp4Args(fps, paths.mixPath, hasAudio, paths.mp4Path);
  const proc = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
  const id = randomUUID();
  const session: VideoSession = {
    id, episode: paths.episode, fps, hasAudio, mp4Path: paths.mp4Path, ogvPath: paths.ogvPath,
    proc, stderr: "", frames: 0,
    exitPromise: new Promise((resolveExit) => {
      proc.once("error", (err) => { session.stderr += err.message; resolveExit(-1); });
      proc.once("close", (code) => resolveExit(code));
    }),
  };
  proc.stderr?.on("data", (d: Buffer) => {
    if (session.stderr.length < 4000) session.stderr += d.toString("utf8");
  });
  sessions.set(id, session);
  replyJson(res, 200, { ok: true, session: id, fps, hasAudio, mp4Path: paths.mp4Path, ogvPath: paths.ogvPath });
}

export async function handleVideoFrame(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") return replyJson(res, 405, { ok: false, error: "POST only" });
  const url = new URL(req.url ?? "/", "http://x");
  const id = (url.searchParams.get("session") ?? "").trim();
  const session = sessions.get(id);
  if (!session) return replyJson(res, 404, { ok: false, error: "Unknown video export session" });
  try {
    const buf = await readRawBody(req);
    if (buf.length < 16) return replyJson(res, 400, { ok: false, error: "Empty JPEG frame" });
    await writePipe(session.proc.stdin, buf);
    session.frames += 1;
    replyJson(res, 200, { ok: true, frames: session.frames });
  } catch (err) {
    session.proc.kill("SIGKILL");
    sessions.delete(id);
    replyJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

export async function handleVideoFinish(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") return replyJson(res, 405, { ok: false, error: "POST only" });
  const url = new URL(req.url ?? "/", "http://x");
  const id = (url.searchParams.get("session") ?? "").trim();
  const session = sessions.get(id);
  if (!session) return replyJson(res, 404, { ok: false, error: "Unknown video export session" });
  try {
    session.proc.stdin.end();
    const code = await session.exitPromise;
    if (code !== 0) {
      throw new Error(`ffmpeg MP4 mux failed (code ${code}): ${session.stderr}`);
    }
    await transcodeOgv(session.mp4Path, session.ogvPath, session.fps, session.hasAudio);
    replyJson(res, 200, { ok: true, mp4Path: session.mp4Path, ogvPath: session.ogvPath, frames: session.frames, fps: session.fps, hasAudio: session.hasAudio });
  } catch (err) {
    session.proc.kill("SIGKILL");
    replyJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
  } finally {
    sessions.delete(id);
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
