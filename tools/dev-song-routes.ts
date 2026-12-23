/**
 * Vite dev-server routes for Studio 404 Track Desk:
 *  - POST /__songs/save             { file, text }              writes validated `.song` into `songs/`
 *  - POST /__songs/save-midi        ?file=<slug>.mid            writes validated `.mid` into `songs/`
 *  - POST /__voices/save            { levels }                  persists calibrated `level` into `src/choir/cast/<id>.ts`
 *  - POST /__export/save            ?file=<name>&episode=<slug> writes `.json`/`.srt` cues
 *  - POST /__export/save-wav        ?file=<name>&episode=<slug> writes `.wav` stems
 *  - POST /__export/render-band     ?song=<id>&episode=<slug>   renders `stem_band.wav` (48 kHz stereo)
 *  - GET  /__api/songs[/<id>[.mid]] read-only song & MIDI catalog for external apps
 *  - GET  /__api/exports[/<ep>/<f>] read-only 48 kHz WAV stem & cue catalog for external apps
 */
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { handleSaveGlb, handleSaveLayout, handleVideoFinish, handleVideoFrame, handleVideoStart } from "./export-video-routes.ts";
import { handleGetExports, handleGetSongs } from "./song-read-routes.ts";
import { handleRenderBand, handleSaveMidi, handleSaveSong, handleSaveVoices, handleStreamExport } from "./song-route-handlers.ts";

export function devSongRoutes(): Plugin {
  const ours = new Map<string, string>();
  return {
    name: "dev-song-routes",
    apply: "serve",
    handleHotUpdate(ctx) {
      const text = ours.get(ctx.file);
      if (text !== undefined && readFileSync(ctx.file, "utf8") === text) {
        ours.delete(ctx.file);
        return [];
      }
    },
    configureServer(server) {
      server.middlewares.use("/__songs/save-midi", (req, res) => void handleSaveMidi(req, res));
      server.middlewares.use("/__songs/save", (req, res) => void handleSaveSong(req, res, ours));
      server.middlewares.use("/__voices/save", (req, res) => void handleSaveVoices(req, res, ours));
      server.middlewares.use("/__export/render-band", (req, res) => handleRenderBand(req, res));
      server.middlewares.use("/__export/video-start", (req, res) => handleVideoStart(req, res));
      server.middlewares.use("/__export/video-frame", (req, res) => void handleVideoFrame(req, res));
      server.middlewares.use("/__export/video-finish", (req, res) => void handleVideoFinish(req, res));
      server.middlewares.use("/__export/save-layout", (req, res) => void handleSaveLayout(req, res));
      server.middlewares.use("/__export/save-glb", (req, res) => void handleSaveGlb(req, res));
      server.middlewares.use("/__export/save-wav", (req, res) =>
        handleStreamExport(req, res, /^[a-z0-9._-]+\.wav$/i, "Invalid WAV filename"),
      );
      server.middlewares.use("/__export/save", (req, res) =>
        handleStreamExport(req, res, /^[a-z0-9._-]+\.(srt|json)$/i, "Invalid export filename"),
      );
      server.middlewares.use("/__api/songs", (req, res) => handleGetSongs(req, res));
      server.middlewares.use("/__api/exports", (req, res) => handleGetExports(req, res));
    },
  };
}
