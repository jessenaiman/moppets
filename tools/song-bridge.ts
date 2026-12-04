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
import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import type { Plugin } from "vite";
import { parseSongFile } from "../src/choir/songFile.ts";
import { parseReviewBook } from "../src/choir/songReview.ts";

const SONGS_DIR = resolve("songs");
const REVIEWS_FILE = resolve(SONGS_DIR, "reviews.json");
const CAST_DIR = resolve("src/choir/cast");
const SONG_STAGING_FILE = resolve("src/choir/songStaging.json");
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

      server.middlewares.use("/__songs/save-staging", (req, res) => {
        const replyJson = (code: number, obj: unknown) => {
          res.statusCode = code;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(obj));
        };
        if (req.method !== "POST") return replyJson(405, { error: "POST only" });
        let body = "";
        req.on("data", (c: Buffer) => (body += c));
        req.on("end", () => {
          try {
            const payload = JSON.parse(body) as {
              songTitle?: string;
              performerMarks?: Record<string, { baseX: number; baseZ: number; onRiser: boolean; rotY?: number; foldLayer?: number; heightScale?: number; instrument?: string; topY?: number; sideTickerRig?: boolean }>;
              broadcastMic?: { x: number; z: number; scale: number } | null;
              pullTabStopX?: number | null;
              reset?: boolean;
            };
            const title = (payload.songTitle ?? "").trim();
            if (!title) return replyJson(400, { error: "Missing songTitle" });
            const current = existsSync(SONG_STAGING_FILE)
              ? (JSON.parse(readFileSync(SONG_STAGING_FILE, "utf8")) as Record<string, Record<string, unknown>>)
              : {};
            const entry = { ...(current[title] ?? {}) };
            if (payload.reset) {
              delete entry.performerMarks;
              delete entry.broadcastMic;
              delete entry.pullTabStopX;
            } else {
              if (payload.performerMarks) {
                entry.performerMarks = payload.performerMarks;
              }
              if (payload.broadcastMic) {
                entry.broadcastMic = payload.broadcastMic;
              }
              if (payload.pullTabStopX === null) {
                delete entry.pullTabStopX;
              } else if (typeof payload.pullTabStopX === "number" && Number.isFinite(payload.pullTabStopX)) {
                entry.pullTabStopX = Math.round(payload.pullTabStopX * 100) / 100;
              }
            }
            if (Object.keys(entry).length === 0) {
              delete current[title];
            } else {
              current[title] = entry;
            }
            const nextText = JSON.stringify(current, null, 2) + "\n";
            ours.set(SONG_STAGING_FILE, nextText);
            writeFileSync(SONG_STAGING_FILE, nextText);
            replyJson(200, { ok: true, file: "src/choir/songStaging.json", songTitle: title });
          } catch (e) {
            replyJson(400, { error: e instanceof Error ? e.message : String(e) });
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

      const videoSessions = new Map<
        string,
        {
          proc: ChildProcessWithoutNullStreams;
          wavPath: string;
          outName: string;
          stderr: string[];
          exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
        }
      >();

      server.middlewares.use("/__export/save-wav", (req, res) => {
        const reply = (code: number, msg: string) => (
          (res.statusCode = code),
          res.setHeader("content-type", "text/plain"),
          res.end(msg)
        );
        if (req.method !== "POST") return reply(405, "POST only");
        const url = new URL(req.url ?? "/", "http://x");
        const name = (url.searchParams.get("file") ?? "").trim();
        if (!/^[a-z0-9._-]+\.wav$/i.test(name)) return reply(400, "Invalid WAV filename");
        mkdirSync(EXPORT_DIR, { recursive: true });
        const ws = createWriteStream(`${EXPORT_DIR}/${name}`);
        req.pipe(ws);
        ws.on("finish", () => reply(200, `out/export/${name}`));
        ws.on("error", (e) => reply(500, e instanceof Error ? e.message : String(e)));
      });

      server.middlewares.use("/__export/video-start", (req, res) => {
        const replyJson = (code: number, obj: unknown) => {
          res.statusCode = code;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(obj));
        };
        if (req.method !== "POST") return replyJson(405, { error: "POST only" });
        const url = new URL(req.url ?? "/", "http://x");
        const file = (url.searchParams.get("file") ?? "").trim();
        const wav = (url.searchParams.get("wav") ?? "").trim();
        const rawFps = Number(url.searchParams.get("fps") ?? "30");
        const fps = Number.isFinite(rawFps) && rawFps > 0 && rawFps <= 60 ? rawFps : 30;
        if (!/^[a-z0-9._-]+\.mp4$/i.test(file) || !/^[a-z0-9._-]+\.wav$/i.test(wav)) {
          return replyJson(400, { error: "Invalid mp4 or wav filename" });
        }
        mkdirSync(EXPORT_DIR, { recursive: true });
        const wavPath = `${EXPORT_DIR}/${wav}`;
        const outPath = `${EXPORT_DIR}/${file}`;
        if (!existsSync(wavPath)) return replyJson(404, { error: "Missing wav file" });

        const stderr: string[] = [];
        const proc = spawn("/usr/bin/ffmpeg", [
          "-y",
          "-f",
          "image2pipe",
          "-vcodec",
          "mjpeg",
          "-r",
          String(fps),
          "-i",
          "-",
          "-i",
          wavPath,
          "-c:v",
          "libx264",
          "-preset",
          "medium",
          "-crf",
          "17",
          "-pix_fmt",
          "yuv420p",
          "-r",
          String(fps),
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          "-movflags",
          "+faststart",
          outPath,
        ]);
        proc.stderr.on("data", (d: Buffer) => {
          stderr.push(d.toString("utf8"));
          if (stderr.length > 40) stderr.shift();
        });
        const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
          proc.on("close", (code, signal) => resolve({ code, signal }));
        });
        const sessionId = randomUUID();
        videoSessions.set(sessionId, { proc, wavPath, outName: file, stderr, exited });
        replyJson(200, { sessionId });
      });

      server.middlewares.use("/__export/video-frame", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("POST only");
          return;
        }
        const url = new URL(req.url ?? "/", "http://x");
        const sid = url.searchParams.get("session") ?? "";
        const entry = videoSessions.get(sid);
        if (!entry) {
          res.statusCode = 404;
          res.end("Unknown export session");
          return;
        }
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          const buf = Buffer.concat(chunks);
          if (entry.proc.stdin.destroyed) {
            res.statusCode = 500;
            res.end(`FFmpeg stdin closed: ${entry.stderr.join("")}`);
            return;
          }
          const ok = entry.proc.stdin.write(buf);
          if (ok) {
            res.statusCode = 200;
            res.end("ok");
          } else {
            entry.proc.stdin.once("drain", () => {
              res.statusCode = 200;
              res.end("ok");
            });
          }
        });
      });

      server.middlewares.use("/__reviews", (req, res) => {
        const replyJson = (code: number, obj: unknown) => {
          res.statusCode = code;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(obj));
        };
        if (req.method === "GET") {
          try {
            if (!existsSync(REVIEWS_FILE)) return replyJson(200, { version: 1, reviews: {} });
            const parsed = parseReviewBook(JSON.parse(readFileSync(REVIEWS_FILE, "utf8")));
            return replyJson(200, parsed);
          } catch (e) {
            return replyJson(500, { error: e instanceof Error ? e.message : String(e) });
          }
        }
        if (req.method !== "POST") return replyJson(405, { error: "GET or POST only" });
        let body = "";
        req.on("data", (c: Buffer) => (body += c));
        req.on("end", () => {
          try {
            const book = parseReviewBook(JSON.parse(body));
            const text = JSON.stringify(book, null, 2) + "\n";
            ours.set(REVIEWS_FILE, text);
            writeFileSync(REVIEWS_FILE, text);
            replyJson(200, { ok: true, file: "songs/reviews.json" });
          } catch (e) {
            replyJson(400, { error: e instanceof Error ? e.message : String(e) });
          }
        });
      });

      server.middlewares.use("/__songs/hotdrop-cutout", (req, res) => {
        const replyJson = (code: number, obj: unknown) => {
          res.statusCode = code;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(obj));
        };
        if (req.method !== "POST") return replyJson(405, { error: "POST only" });
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
              castId?: string;
              filename?: string;
              dataBase64?: string;
              mode?: "single" | "sheet-4x2";
              restoreCanon?: boolean;
            };
            const castId = (payload.castId ?? "").trim().toLowerCase();
            if (!/^[a-z0-9-]+$/.test(castId)) {
              return replyJson(400, { error: `Invalid castId "${castId}"` });
            }
            const castDir = resolve("public", "cast", castId);
            if (!existsSync(castDir)) {
              return replyJson(404, { error: `public/cast/${castId} does not exist` });
            }

            const cutoutFile = join(castDir, "cardboard-cutout.webp");
            const cutoutBackup = join(castDir, "cardboard-cutout.canon-backup.webp");
            const sheetFile = join(castDir, "cardboard-acting-4x2.webp");
            const sheetBackup = join(castDir, "cardboard-acting-4x2.canon-backup.webp");
            const sheetJson = join(castDir, "cardboard-acting-4x2.json");
            const sheetJsonBackup = join(castDir, "cardboard-acting-4x2.canon-backup.json");

            if (payload.restoreCanon) {
              let restored = false;
              if (existsSync(cutoutBackup)) {
                copyFileSync(cutoutBackup, cutoutFile);
                unlinkSync(cutoutBackup);
                restored = true;
              }
              if (existsSync(sheetBackup)) {
                copyFileSync(sheetBackup, sheetFile);
                unlinkSync(sheetBackup);
                restored = true;
              }
              if (existsSync(sheetJsonBackup)) {
                copyFileSync(sheetJsonBackup, sheetJson);
                unlinkSync(sheetJsonBackup);
                restored = true;
              }
              return replyJson(200, {
                ok: true,
                castId,
                restored,
                url: `/cast/${castId}/cardboard-cutout.webp`,
                rev: Date.now(),
              });
            }

            const rawB64 = (payload.dataBase64 ?? "").replace(/^data:[^;]+;base64,/, "");
            if (!rawB64) return replyJson(400, { error: "Missing dataBase64" });
            const rawExt = extname(payload.filename ?? "").toLowerCase();
            const safeExt = [".png", ".jpg", ".jpeg", ".webp", ".svg"].includes(rawExt) ? rawExt : ".png";
            const tmpDir = mkdtempSync(join(tmpdir(), "moppet-hotdrop-"));
            const inFile = join(tmpDir, `sketch${safeExt}`);
            writeFileSync(inFile, Buffer.from(rawB64, "base64"));

            const mode =
              payload.mode ?? ((payload.filename ?? "").toLowerCase().includes("4x2") ? "sheet-4x2" : "single");

            if (mode === "sheet-4x2") {
              if (existsSync(sheetFile) && !existsSync(sheetBackup)) copyFileSync(sheetFile, sheetBackup);
              if (existsSync(sheetJson) && !existsSync(sheetJsonBackup)) copyFileSync(sheetJson, sheetJsonBackup);
              execFile(
                "node",
                [resolve("tools/build-cardboard-sheets.mjs"), "--cast", castId, "--action", "acting", "--input", inFile],
                { cwd: resolve(".") },
                (err, _stdout, stderr) => {
                  rmSync(tmpDir, { recursive: true, force: true });
                  if (err) {
                    return replyJson(500, { error: stderr || err.message });
                  }
                  replyJson(200, {
                    ok: true,
                    castId,
                    mode,
                    url: `/cast/${castId}/cardboard-acting-4x2.webp`,
                    rev: Date.now(),
                  });
                },
              );
            } else {
              if (existsSync(cutoutFile) && !existsSync(cutoutBackup)) copyFileSync(cutoutFile, cutoutBackup);
              execFile(
                "node",
                [
                  resolve("tools/flatten-cast-vectorcraft.mjs"),
                  "--only",
                  castId,
                  "--input",
                  inFile,
                  "--out",
                  cutoutFile,
                ],
                { cwd: resolve(".") },
                (err, _stdout, stderr) => {
                  rmSync(tmpDir, { recursive: true, force: true });
                  if (err) {
                    return replyJson(500, { error: stderr || err.message });
                  }
                  replyJson(200, {
                    ok: true,
                    castId,
                    mode,
                    url: `/cast/${castId}/cardboard-cutout.webp`,
                    rev: Date.now(),
                  });
                },
              );
            }
          } catch (e) {
            replyJson(400, { error: e instanceof Error ? e.message : String(e) });
          }
        });
      });

      server.middlewares.use("/__export/video-finish", async (req, res) => {
        const replyJson = (code: number, obj: unknown) => {
          res.statusCode = code;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(obj));
        };
        if (req.method !== "POST") return replyJson(405, { error: "POST only" });
        const url = new URL(req.url ?? "/", "http://x");
        const sid = url.searchParams.get("session") ?? "";
        const entry = videoSessions.get(sid);
        if (!entry) return replyJson(404, { error: "Unknown export session" });
        videoSessions.delete(sid);
        try {
          entry.proc.stdin.end();
          const { code, signal } = await entry.exited;
          try {
            if (existsSync(entry.wavPath)) unlinkSync(entry.wavPath);
          } catch {
            // ignore temp cleanup failure
          }
          if (code !== 0) {
            return replyJson(500, {
              error: `ffmpeg exited ${code ?? signal}: ${entry.stderr.join("")}`,
            });
          }
          replyJson(200, { ok: true, path: `out/export/${entry.outName}` });
        } catch (e) {
          replyJson(500, { error: e instanceof Error ? e.message : String(e) });
        }
      });
    },
  };
}
