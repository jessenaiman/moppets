import { handleControl } from "../../choir/controller.ts";
import { resolveStageVoiceColor } from "../../choir/voiceColors.ts";
import { useController, useMoppet } from "../choirStores.ts";
import { BEATBOX_BOT_PADS, BEATBOX_TOP_PADS, PAD_MODE_OPTIONS, STAGE_UTILITY_PADS } from "./launchkeyData.ts";

interface PadCell {
  index: number;
  label: string;
  color: string;
  active: boolean;
  assigned: boolean;
  onPress: () => void;
  title: string;
}

function usePadCells(): PadCell[] {
  const padMode = useController((s) => s.padMode);
  const touched = useController((s) => s.touched);
  const piece = useMoppet((s) => s.piece);
  const voices = useMoppet((s) => s.voices);
  const selected = useMoppet((s) => s.selected);
  const isHot = (i: number) => touched?.what === "pad" && touched.n === i;

  if (padMode === "beatbox") {
    return [...BEATBOX_TOP_PADS, ...BEATBOX_BOT_PADS].map((pad, idx) => ({
      index: idx,
      label: pad.label,
      color: pad.color,
      active: isHot(idx),
      assigned: true,
      title: `Beatbox ${pad.label} (MIDI ${pad.note})`,
      onPress: () => handleControl({ kind: "note", channel: 9, number: pad.note, value: 110, dawPad: idx }),
    }));
  }

  const stageIds = [...new Set([...(piece.stage ?? []), ...piece.tracks.map((t) => t.id)].filter((id) => id !== "band"))];
  const top: PadCell[] = [0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
    const id = stageIds[idx];
    const v = id ? voices.find((x) => x.id === id) : undefined;
    const isSel = v && voices[selected]?.id === v.id;
    const color = id ? resolveStageVoiceColor(id, idx) : "#493d30";
    return {
      index: idx,
      label: v ? v.name.slice(0, 7).toUpperCase() : `P${idx + 1}`,
      color,
      active: Boolean(isSel || isHot(idx)),
      assigned: Boolean(id),
      title: v ? `Select ${v.name}` : `Unassigned pad ${idx + 1}`,
      onPress: () => handleControl({ kind: "note", channel: 0, number: 96 + idx, value: 110, dawPad: idx }),
    };
  });
  const bot: PadCell[] = STAGE_UTILITY_PADS.map((u, i) => ({
    index: 8 + i,
    label: u.label,
    color: u.color,
    active: isHot(8 + i),
    assigned: true,
    title: u.hint,
    onPress: () => handleControl({ kind: "note", channel: 0, number: 112 + i, value: 110, dawPad: 8 + i }),
  }));
  return [...top, ...bot];
}

export function VelocityPadMatrix() {
  const padMode = useController((s) => s.padMode);
  const setPadMode = useController((s) => s.setPadMode);
  const cells = usePadCells();

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#d9a453]">
          RGB Pads · 2×8
        </span>
        <div className="inline-flex rounded-md border border-[#362c22] bg-[#0e0b08] p-0.5">
          {PAD_MODE_OPTIONS.map((p) => (
            <button key={p.id} type="button" aria-pressed={padMode === p.id} onClick={() => setPadMode(p.id)}
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition cursor-pointer ${padMode === p.id ? "bg-[#2a2219] text-[#f0c16e]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-8 gap-1">
        {cells.map((cell) => (
          <button
            key={cell.index}
            type="button"
            data-testid={`launchkey-pad-${cell.index}`}
            title={cell.title}
            onPointerDown={(e) => { e.preventDefault(); cell.onPress(); }}
            style={{
              borderColor: cell.active ? cell.color : `${cell.color}66`,
              backgroundColor: cell.active ? `${cell.color}42` : cell.assigned ? `${cell.color}18` : "transparent",
              boxShadow: cell.active ? `0 0 10px ${cell.color}55, inset 0 0 0 1px ${cell.color}66` : "inset 0 1px 0 rgba(255,255,255,0.06)",
            }}
            className={`flex h-8 items-center justify-center overflow-hidden rounded-[5px] border px-0.5 font-mono text-[10px] font-bold tracking-[-0.04em] text-[#f4ecdd] transition active:scale-95 cursor-pointer ${cell.assigned ? "" : "border-dashed opacity-35"}`}
          >
            {cell.label}
          </button>
        ))}
      </div>
    </div>
  );
}
