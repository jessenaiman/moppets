import { midiBytes } from "../choir/midi.ts";
import type { Piece } from "../choir/music.ts";
import { moppetStore } from "../choir/store.ts";

export { startMidiOutputStreamer } from "./midiOut/streamer.ts";

export function downloadPieceMidi(piece: Piece): void {
  const bytes = midiBytes(piece);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy.buffer], { type: "audio/midi" }));
  const slug = (piece.title || "studio-404").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug || "studio-404"}.mid`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importMidiFromFile(file: File): Promise<void> {
  const buf = await file.arrayBuffer();
  moppetStore.getState().singMidi(new Uint8Array(buf), file.name);
}
