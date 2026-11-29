/**
 * Dev-server bridges for local Studio 404 editing:
 *  - POST /__songs/save        {file, text}       writes a validated `.song` lead sheet into `songs/`
 *  - POST /__songs/save-midi   ?file=<slug>.mid   writes a validated `.mid` (MThd) into `songs/`
 *  - POST /__voices/save       {levels}           persists calibrated per-character `level` into `src/choir/cast/<id>.ts`
 *
 * The app already holds the saved state in memory, so Vite's HMR reload for our own writes is
 * suppressed (preventing audio interruption); external edits still reload normally.
 * Only `vite` dev serves these; static builds download files cleanly instead.
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { parseSongFile } from "../src/choir/songFile.ts";

const SONGS_DIR = resolve("songs");
const CAST_DIR = resolve("src/choir/cast");
const EXPORT_DIR = resolve("out/export");

export function songBridge(): Plugin {
  const ours = new Map<string, string>(); // path → the text we just wrote
  return {
    name: "song-bridge",
    apply: "serve",
    handleHotUpdate(ctx) {
      const text = ours.get(ctx.file);
      if (text !== undefined && readFileSync(ctx.file, "utf8") === text) {
        ours.delete(ctx.file);
        return [];
      }
    },
    configureServer(server) {
      server.middlewares.use("/__songs/save-midi", (req, res) => {
        const reply = (code: number, msg: string) => (
          (res.statusCode = code),
          res.setHeader("content-type", "text/plain"),
          res.end(msg)
        );
        if (req.method !== "POST") return reply(405, "POST only");
        const url = new URL(req.url ?? "/", "http://x");
        const rawFile = (url.searchParams.get("file") ?? "").replace(/[^a-z0-9.-]/gi, "");
        if (!/^[a-z0-9-]+\.mid$/i.test(rawFile)) return reply(400, `"${rawFile}" is not a valid .mid file name`);
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          try {
            const buf = Buffer.concat(chunks);
            if (buf.length < 14 || buf.subarray(0, 4).toString("ascii") !== "MThd") {
              return reply(400, "Body is not a valid Standard MIDI file (missing MThd header).");
            }
            const target = `${SONGS_DIR}/${rawFile}`;
            writeFileSync(target, buf);
            reply(200, `Saved songs/${rawFile} (${buf.length} bytes)`);
          } catch (e) {
            reply(500, e instanceof Error ? e.message : String(e));
          }
        });
      });

      server.middlewares.use("/__songs/save", (req, res) => {
        const reply = (code: number, msg: string) => (
          (res.statusCode = code),
          res.setHeader("content-type", "text/plain"),
          res.end(msg)
        );
        if (req.method !== "POST") return reply(405, "POST only");
        let body = "";
        req.on("data", (c: Buffer) => (body += c));
        req.on("end", () => {
          try {
            const { file, text } = JSON.parse(body) as { file: string; text: string };
            if (!/^[a-z0-9-]+\.song$/.test(file)) return reply(400, `"${file}" is not a song file name`);
            const path = `${SONGS_DIR}/${file}`;
            if (!existsSync(path)) {
              return reply(404, `songs/${file} doesn't exist (a new song is added by hand, see docs/writing-songs.md)`);
            }
            parseSongFile(text, `songs/${file}`); // never write a file the app can't read back
            ours.set(path, text);
            writeFileSync(path, text);
            reply(200, `saved songs/${file}`);
          } catch (e) {
            reply(400, e instanceof Error ? e.message : String(e));
          }
        });
      });

      server.middlewares.use("/__voices/save", (req, res) => {
        const reply = (code: number, msg: string) => (
          (res.statusCode = code),
          res.setHeader("content-type", "text/plain"),
          res.end(msg)
        );
        if (req.method !== "POST") return reply(405, "POST only");
        let body = "";
        req.on("data", (c: Buffer) => (body += c));
        req.on("end", () => {
          try {
            const { levels } = JSON.parse(body) as { levels?: Record<string, number> };
            if (!levels || typeof levels !== "object") return reply(400, "Missing levels object");
            const saved: string[] = [];
            for (const [id, rawLvl] of Object.entries(levels)) {
              if (!/^[a-z0-9-]+$/.test(id) || id === "index" || id === "moppet") continue;
              if (typeof rawLvl !== "number" || !Number.isFinite(rawLvl)) continue;
              const lvl = Number(Math.max(0.25, Math.min(2.4, rawLvl)).toFixed(2));
              const filePath = `${CAST_DIR}/${id}.ts`;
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
            if (!saved.length) return reply(400, "No matching cast files updated.");
            reply(200, `Saved calibrated levels to src/choir/cast/ (${saved.join(", ")})`);
          } catch (e) {
            reply(400, e instanceof Error ? e.message : String(e));
          }
        });
      });

      server.middlewares.use("/__export/save", (req, res) => {
        const reply = (code: number, msg: string) => (
          (res.statusCode = code),
          res.setHeader("content-type", "text/plain"),
          res.end(msg)
        );
        if (req.method !== "POST") return reply(405, "POST only");
        const url = new URL(req.url ?? "/", "http://x");
        const name = (url.searchParams.get("file") ?? "").trim();
        if (!/^[a-z0-9._-]+\.(mp4|webm|srt|json)$/i.test(name)) {
          return reply(400, "Invalid export filename");
        }
        mkdirSync(EXPORT_DIR, { recursive: true });
        const outPath = `${EXPORT_DIR}/${name}`;
        const ws = createWriteStream(outPath);
        req.pipe(ws);
        ws.on("finish", () => reply(200, `out/export/${name}`));
        ws.on("error", (e) => reply(500, e instanceof Error ? e.message : String(e)));
      });
    },
  };
}
