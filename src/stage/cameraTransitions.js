import { getProject } from "@theatre/core";

// The lead sheet selects the shots. Each camera move has a reusable Theatre
// sequence in beat units, so changing a lyric or tempo never creates a project.
const looks = {
  wide:        { zoom: 1,    focusYNorm: 0,      depthHaze: 0.18, vignette: 0.24 },
  closeup:     { zoom: 1.28, focusYNorm: 0.02,   depthHaze: 0.42, vignette: 0.48 },
  "two-shot":  { zoom: 1.14, focusYNorm: 0.01,   depthHaze: 0.28, vignette: 0.34 },
  reaction:    { zoom: 1.24, focusYNorm: 0.015,  depthHaze: 0.4,  vignette: 0.44 },
  "low-angle": { zoom: 1.16, focusYNorm: -0.025, depthHaze: 0.32, vignette: 0.38 },
};

const soloLooks = {
  ...looks,
  closeup: { ...looks.closeup, zoom: 1.12, focusYNorm: -0.015 },
  reaction: { ...looks.reaction, zoom: 1.1, focusYNorm: -0.01 },
  "low-angle": { ...looks["low-angle"], zoom: 1.08 },
};

const transitionBeats = 1.4;
const properties = Object.keys(looks.wide);
const presets = Object.keys(looks);

function sheetName(from, to, solo) {
  return `${solo ? "Solo" : "Ensemble"} / ${from} to ${to}`;
}

function makeCameraProject() {
  const sheetsById = {};
  for (const solo of [false, true]) {
    const styles = solo ? soloLooks : looks;
    for (const from of presets) for (const to of presets) {
      const trackData = Object.fromEntries(properties.map(prop => [prop, {
        type: "BasicKeyframedTrack",
        keyframes: [styles[from], styles[to]].map((style, i) => ({
          id: i ? "end" : "start", value: style[prop], position: i * transitionBeats,
          handles: [2 / 3, 1, 1 / 3, 0], connectedRight: true,
        })),
      }]));
      const trackIdByPropPath = Object.fromEntries(properties.map(prop => [JSON.stringify([prop]), prop]));
      sheetsById[sheetName(from, to, solo)] = {
        staticOverrides: { byObject: {} },
        sequence: { type: "PositionalSequence", length: transitionBeats, subUnitsPerUnit: 100,
          tracksByObject: { Camera: { trackData, trackIdByPropPath } } },
      };
    }
  }
  return getProject("Studio 404 Camera", { state: { definitionVersion: "0.4.0", revisionHistory: ["camera-moves-v1"], sheetsById } });
}

let project;
function openMove(name) {
  project ??= makeCameraProject();
  const sheet = project.sheet(name);
  return { sequence: sheet.sequence, camera: sheet.object("Camera", looks.wide) };
}
const moves = new Map();

export function cameraTransition(from, to, solo, elapsedBeats) {
  const name = sheetName(from, to, solo);
  let move = moves.get(name);
  if (!move) { move = openMove(name); moves.set(name, move); }
  move.sequence.position = Math.max(0, Math.min(transitionBeats, elapsedBeats));
  return move.camera.value;
}
