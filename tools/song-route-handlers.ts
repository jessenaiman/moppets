import { execFile } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSongFile } from "../src/choir/songFile.ts";

export const SONGS_DIR = resolve("songs");
const CAST_DIR = resolve("src/choir/cast");
export const LOCAL_EXPORT_DIR = resolve("out/export");
export const STUDIO_PROJECTS_DIR = "/home/jesse/Work/404-studio";
const LEGACY_SPEEDY_PROJECTS_DIR = "/run/media/jesse/Speedy/magic-studio-assets/projects/404-studio";

export function resolveEpisodeDir(slug: string): string | null {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return null;
  const primary = resolve(STUDIO_PROJECTS_DIR, slug);
  if (!primary.startsWith(`${STUDIO_PROJECTS_DIR}/`)) return null;
  if (existsSync(primary)) return primary;
  const legacy = resolve(LEGACY_SPEEDY_PROJECTS_DIR, slug);
  if (legacy.startsWith(`${LEGACY_SPEEDY_PROJECTS_DIR}/`) && existsSync(legacy)) return legacy;
  return primary;
}

export function replyText(res: ServerResponse, code: number, msg: string): void {
  res.statusCode = code;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.end(msg);
}

export function replyJson(res: ServerResponse, code: number, body: unknown): void {
  res.statusCode = code;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function readBuffer(req: IncomingMessage): Promise<Buffer> {
  return new Promise((res, rej) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => res(Buffer.concat(chunks)));
    req.on("error", rej);
  });
}

function resolveExportDir(episodeParam: string | null): { dir: string; label: string } | null {
  if (!episodeParam) return { dir: LOCAL_EXPORT_DIR, label: "out/export" };
  const slug = episodeParam.trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return null;
  const epDir = resolveEpisodeDir(slug);
  if (!epDir) return null;
  return { dir: resolve(epDir, "audio"), label: `404-studio/${slug}/audio` };
}

export async function handleSaveMidi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") return replyText(res, 405, "POST only");
  const url = new URL(req.url ?? "/", "http://x");
  const rawFile = (url.searchParams.get("file") ?? "").replace(/[^a-z0-9.-]/gi, "");
  if (!/^[a-z0-9-]+\.mid$/i.test(rawFile)) return replyText(res, 400, `"${rawFile}" is not a valid .mid file name`);
  try {
    const buf = await readBuffer(req);
    if (buf.length < 14 || buf.subarray(0, 4).toString("ascii") !== "MThd") {
      return replyText(res, 400, "Body is not a valid Standard MIDI file (missing MThd header).");
    }
    writeFileSync(resolve(SONGS_DIR, rawFile), buf);
    replyText(res, 200, `Saved songs/${rawFile} (${buf.length} bytes)`);
  } catch (e) {
    replyText(res, 500, e instanceof Error ? e.message : String(e));
  }
}

export async function handleSaveSong(
  req: IncomingMessage,
  res: ServerResponse,
  ours: Map<string, string>,
): Promise<void> {
  if (req.method !== "POST") return replyText(res, 405, "POST only");
  try {
    const { file, text } = JSON.parse((await readBuffer(req)).toString("utf8")) as { file: string; text: string };
    if (!/^[a-z0-9-]+\.song$/.test(file)) return replyText(res, 400, `"${file}" is not a song file name`);
    const target = resolve(SONGS_DIR, file);
    if (!existsSync(target)) return replyText(res, 404, `songs/${file} doesn't exist`);
    parseSongFile(text, `songs/${file}`);
    ours.set(target, text);
    writeFileSync(target, text);
    replyText(res, 200, `saved songs/${file}`);
  } catch (e) {
    replyText(res, 400, e instanceof Error ? e.message : String(e));
  }
}

export async function handleSaveVoices(
  req: IncomingMessage,
  res: ServerResponse,
  ours: Map<string, string>,
): Promise<void> {
  if (req.method !== "POST") return replyText(res, 405, "POST only");
  try {
    const { levels } = JSON.parse((await readBuffer(req)).toString("utf8")) as { levels?: Record<string, number> };
    if (!levels || typeof levels !== "object") return replyText(res, 400, "Missing levels object");
    const saved: string[] = [];
    for (const [id, rawLvl] of Object.entries(levels)) {
      if (!/^[a-z0-9-]+$/.test(id) || id === "index" || id === "moppet") continue;
      if (typeof rawLvl !== "number" || !Number.isFinite(rawLvl)) continue;
      const lvl = Number(Math.max(0.25, Math.min(2.4, rawLvl)).toFixed(2));
      const filePath = resolve(CAST_DIR, `${id}.ts`);
      if (!existsSync(filePath)) continue;
      let src = readFileSync(filePath, "utf8");
      if (/^\s*level:\s*[0-9.]+,/m.test(src)) {
        src = src.replace(/^(\s*level:\s*)[0-9.]+,/m, `$1${lvl},`);
      } else if (/^\s*lyrics:/m.test(src)) {
        src = src.replace(/^(\s*lyrics:)/m, `  level: ${lvl},\n$1`);
      } else {
        continue;
      }
      ours.set(filePath, src);
      writeFileSync(filePath, src);
      saved.push(`${id}=${lvl}`);
    }
    if (!saved.length) return replyText(res, 400, "No matching cast files updated.");
    replyText(res, 200, `Saved calibrated levels to src/choir/cast/ (${saved.join(", ")})`);
  } catch (e) {
    replyText(res, 400, e instanceof Error ? e.message : String(e));
  }
}

export function handleStreamExport(req: IncomingMessage, res: ServerResponse, pattern: RegExp, badMsg: string): void {
  if (req.method !== "POST") return replyText(res, 405, "POST only");
  const url = new URL(req.url ?? "/", "http://x");
  const name = (url.searchParams.get("file") ?? "").trim();
  if (!pattern.test(name)) return replyText(res, 400, badMsg);
  const dest = resolveExportDir(url.searchParams.get("episode"));
  if (!dest) return replyText(res, 400, "Invalid episode slug");
  mkdirSync(dest.dir, { recursive: true });
  const ws = createWriteStream(resolve(dest.dir, name));
  req.pipe(ws);
  ws.on("finish", () => replyText(res, 200, `${dest.label}/${name}`));
  ws.on("error", (e) => replyText(res, 500, e instanceof Error ? e.message : String(e)));
}

export function handleRenderBand(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "POST") return replyText(res, 405, "POST only");
  const url = new URL(req.url ?? "/", "http://x");
  const songId = (url.searchParams.get("song") ?? "").trim();
  if (!/^[a-z0-9-]+$/i.test(songId)) return replyJson(res, 400, { ok: false, error: "Invalid song id" });
  const songPath = resolve(SONGS_DIR, `${songId}.song`);
  if (!songPath.startsWith(`${SONGS_DIR}/`) || !existsSync(songPath)) {
    return replyJson(res, 404, { ok: false, error: `songs/${songId}.song not found` });
  }
  const dest = resolveExportDir(url.searchParams.get("episode"));
  if (!dest) return replyJson(res, 400, { ok: false, error: "Invalid episode slug" });
  mkdirSync(dest.dir, { recursive: true });
  const file = "stem_band.wav";
  const outPath = resolve(dest.dir, file);
  const script = resolve("tools/export-band-wav.ts");
  execFile("bun", [script, "--song", songId, "--out", outPath], { timeout: 60_000 }, (err, stdout, stderr) => {
    if (err) {
      return replyJson(res, 500, { ok: false, error: (stderr || err.message).trim() });
    }
    try {
      const meta = JSON.parse(stdout.trim()) as Record<string, unknown>;
      replyJson(res, 200, { ...meta, file, path: `${dest.label}/${file}` });
    } catch {
      replyJson(res, 500, { ok: false, error: "Unexpected output from band renderer" });
    }
  });
}
