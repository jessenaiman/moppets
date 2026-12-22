import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { LOCAL_EXPORT_DIR, replyJson, replyText, SONGS_DIR, STUDIO_PROJECTS_DIR } from "./song-route-handlers.ts";

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  ".song": "text/plain; charset=utf-8",
  ".mid": "audio/midi",
  ".wav": "audio/wav",
  ".json": "application/json; charset=utf-8",
  ".srt": "text/plain; charset=utf-8",
};

function sendFile(res: ServerResponse, filePath: string): void {
  const ext = filePath.slice(filePath.lastIndexOf(".")).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime || !existsSync(filePath) || !statSync(filePath).isFile()) return replyText(res, 404, "Not found");
  res.statusCode = 200;
  res.setHeader("content-type", mime);
  createReadStream(filePath).pipe(res);
}

export function handleGetSongs(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "GET") return replyText(res, 405, "GET only");
  const rel = (req.url ?? "/").split("?")[0]!.replace(/^\/+/, "");
  if (!rel) {
    const files = readdirSync(SONGS_DIR);
    const songs = files.filter((f) => f.endsWith(".song")).map((f) => f.slice(0, -5)).sort();
    const midis = new Set(files.filter((f) => f.endsWith(".mid")).map((f) => f.slice(0, -4)));
    return replyJson(res, 200, songs.map((id) => ({ id, song: `/__api/songs/${id}`, midi: midis.has(id) ? `/__api/songs/${id}.mid` : null })));
  }
  if (/^[a-z0-9-]+\.mid$/i.test(rel)) return sendFile(res, resolve(SONGS_DIR, rel));
  if (/^[a-z0-9-]+$/i.test(rel)) return sendFile(res, resolve(SONGS_DIR, `${rel}.song`));
  replyText(res, 400, "Invalid song id");
}

function listAudioFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.(wav|json|srt|mid)$/i.test(f) && statSync(resolve(dir, f)).isFile())
    .sort();
}

export function handleGetExports(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "GET") return replyText(res, 405, "GET only");
  const rel = (req.url ?? "/").split("?")[0]!.replace(/^\/+/, "");
  if (!rel) {
    const episodes: Record<string, string[]> = {};
    if (existsSync(STUDIO_PROJECTS_DIR)) {
      for (const entry of readdirSync(STUDIO_PROJECTS_DIR)) {
        const audioDir = resolve(STUDIO_PROJECTS_DIR, entry, "audio");
        const files = listAudioFiles(audioDir);
        if (files.length) episodes[entry] = files;
      }
    }
    return replyJson(res, 200, { episodes, local: listAudioFiles(LOCAL_EXPORT_DIR) });
  }
  const parts = rel.split("/");
  if (parts.length === 2 && parts[0] === "_local" && /^[a-z0-9._-]+\.(wav|json|srt|mid)$/i.test(parts[1]!)) {
    return sendFile(res, resolve(LOCAL_EXPORT_DIR, parts[1]!));
  }
  if (parts.length === 2 && /^[a-z0-9][a-z0-9_-]*$/i.test(parts[0]!) && /^[a-z0-9._-]+\.(wav|json|srt|mid)$/i.test(parts[1]!)) {
    const target = resolve(STUDIO_PROJECTS_DIR, parts[0]!, "audio", parts[1]!);
    if (!target.startsWith(`${STUDIO_PROJECTS_DIR}/`)) return replyText(res, 400, "Invalid path");
    return sendFile(res, target);
  }
  replyText(res, 400, "Invalid export path");
}
