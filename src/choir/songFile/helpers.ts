import type { GestureName } from "../gestures.ts";
import type { CinemaShotPreset, StageMoveTarget } from "../musicTypes.ts";
import type { Sung } from "../songTypes.ts";
import { ROMAN } from "./types.ts";

const MOVE_TARGETS = new Set<StageMoveTarget>(["left", "right", "center", "wide-left", "wide-right", "forward", "back"]);
const CAM_PRESETS = new Set<CinemaShotPreset>(["wide", "two-shot", "closeup", "reaction", "low-angle"]);

export function stripComment(raw: string): string {
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '"') quoted = !quoted;
    else if (raw[i] === "#" && !quoted && (i === 0 || /\s/.test(raw[i - 1]!))) return raw.slice(0, i);
  }
  return raw;
}

export function num(s: string): number {
  const n = Number(s.startsWith(".") ? `0${s}` : s.startsWith("-.") ? `-0${s.slice(1)}` : s);
  if (!Number.isFinite(n)) throw new Error(`"${s}" is not a number`);
  return n;
}

export function parseNotes(text: string): { degrees: number[]; rhythm: number[] } {
  const degrees: number[] = [];
  const rhythm: number[] = [];
  for (const tok of text.trim().split(/\s+/).filter(Boolean)) {
    const [d, b] = tok.split("/");
    degrees.push(num(d!));
    rhythm.push(b === undefined ? 1 : num(b));
  }
  if (!degrees.length) throw new Error("no notes");
  return { degrees, rhythm };
}

export const parseChords = (text: string): [number, number][] =>
  text.split(",").map((c) => {
    const [r, b] = c.trim().split(/\s+/);
    const deg = ROMAN.indexOf((r ?? "").toUpperCase());
    if (deg < 0) throw new Error(`"${r}" is not a chord (I to VII)`);
    return [deg, num(b!)];
  });

export function parseStageDirectives(
  rest: string,
  target: Pick<Sung, "do" | "react" | "take" | "moves" | "cam" | "camFocus">,
): void {
  for (const part of rest.split(";").map((p) => p.trim()).filter(Boolean)) {
    const [k, v, extra] = part.split(/\s+/);
    if (k === "do" || k === "react") target[k] = v as GestureName;
    else if (k === "take" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v ?? "")) target.take = v;
    else if (k === "move" && v && MOVE_TARGETS.has(v as StageMoveTarget))
      (target.moves ??= []).push({ action: "move", target: v as StageMoveTarget, ...(extra ? { beats: num(extra) } : {}) });
    else if (k === "jump" || k === "spin" || k === "dance" || k === "celebrate" || k === "stall")
      (target.moves ??= []).push({ action: k, ...(v ? { beats: num(v) } : {}) });
    else if (k === "cam" && v && CAM_PRESETS.has(v as CinemaShotPreset)) {
      target.cam = v as CinemaShotPreset;
      if (extra) {
        const ids = extra.split("+");
        if (!ids.every((id) => /^[a-z][a-z0-9-]*$/.test(id)) || ids.length !== (v === "two-shot" ? 2 : 1) || v === "wide" || new Set(ids).size !== ids.length || part.split(/\s+/).length !== 3)
          throw new Error(`invalid camera subjects in "${part}"`);
        target.camFocus = ids;
      }
    } else throw new Error(`unknown "${part}"`);
  }
}

export function parsePhrase(text: string, tunes: Map<string, { degrees: number[]; rhythm: number[]; chords?: [number, number][] }>) {
  const m = /^"([^"]*)"\s*=\s*([^;]*)(.*)$/.exec(text.trim());
  if (!m) throw new Error(`expected "words" = notes`);
  const [, words, music, rest] = m;
  const out: Sung & { chords?: [number, number][] } = { words: words!, degrees: [], rhythm: [] };
  const tune = tunes.get(music!.trim());
  if (tune) Object.assign(out, structuredClone(tune));
  else {
    const [n, c] = music!.split("|");
    Object.assign(out, parseNotes(n!));
    if (c !== undefined) out.chords = parseChords(c);
  }
  parseStageDirectives(rest!, out);
  return out;
}
