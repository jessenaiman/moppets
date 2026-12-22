import { useRef, useState } from "react";
import { X } from "lucide-react";
import { loadPiece } from "../../choir/ensemble.ts";
import type { Piece } from "../../choir/music.ts";
import { applyVexTabToPiece } from "../../choir/vextabScore.ts";
import { useMoppet } from "../choirStores.ts";

interface VexTabEditorDrawerProps {
  editorKey: string;
  activeSource: string;
  piece: Piece;
  setSourceOverride: (src: string | null) => void;
  setErrorMsg: (msg: string | null) => void;
  onClose: () => void;
}

export function VexTabEditorDrawer({ editorKey, activeSource, piece, setSourceOverride, setErrorMsg, onClose }: VexTabEditorDrawerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [height, setHeight] = useState(116);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  const applySource = () => {
    const text = textareaRef.current?.value ?? activeSource;
    setSourceOverride(text);
    try {
      const { piece: updated } = applyVexTabToPiece(text, piece);
      setErrorMsg(null);
      useMoppet.setState({ piece: updated });
      loadPiece(updated);
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const onGripDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startH: height };
  };
  const onGripMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setHeight(Math.max(100, Math.min(420, dragRef.current.startH + (e.clientY - dragRef.current.startY))));
  };
  const onGripUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <div className="flex flex-col border-b border-[#342b22] bg-[#110e0b]">
      <div className="flex flex-col gap-1.5 px-2.5 pt-2 pb-1">
        <div className="flex items-center justify-between text-[11px] text-[var(--desk-ink-muted)]">
          <span className="font-mono font-semibold text-[#f0c16e]">VexTab 7 Source</span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={applySource} className="h-6 rounded border border-[#d9a453]/70 bg-[#261e14] px-2.5 text-[11px] font-bold text-[#f0c16e] transition hover:border-[#f0c16e] hover:bg-[#332719] cursor-pointer">
              Run
            </button>
            <button type="button" onClick={() => { setSourceOverride(null); setErrorMsg(null); }} className="h-6 rounded border border-[#413529] bg-[#191511] px-2 text-[11px] text-[#d8cdbc] hover:border-[#d9a453] cursor-pointer">
              Reset
            </button>
            <button type="button" onClick={onClose} aria-label="Close VexTab editor" title="Close VexTab editor" className="inline-flex size-[24px] items-center justify-center rounded border border-[#413529] bg-[#191511] text-[var(--desk-ink-muted)] hover:border-[#d9a453] hover:text-[#f4ecdd] cursor-pointer">
              <X className="size-3.5" />
            </button>
          </div>
        </div>
        <textarea ref={textareaRef} key={editorKey} defaultValue={activeSource} spellCheck={false} style={{ height }} className="w-full resize-none rounded-lg border border-[#3a3026] bg-[#0b0907] p-2 font-mono text-xs text-[#f4ecdd]" />
      </div>
      <div role="separator" aria-orientation="horizontal" aria-label="Resize VexTab editor" onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}
        className="flex h-2.5 cursor-ns-resize items-center justify-center hover:bg-[#221c16] select-none">
        <span className="h-0.5 w-10 rounded-full bg-[#5c4934]" />
      </div>
    </div>
  );
}
