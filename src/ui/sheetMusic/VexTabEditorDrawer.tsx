import { useRef } from "react";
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
}

export function VexTabEditorDrawer({ editorKey, activeSource, piece, setSourceOverride, setErrorMsg }: VexTabEditorDrawerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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

  return (
    <div className="flex flex-col gap-1.5 border-b border-[#342b22] bg-[#110e0b] p-2.5">
      <div className="flex items-center justify-between text-[11px] text-[#b7a994]">
        <span className="font-mono font-semibold text-[#f0c16e]">VexTab 7 Source</span>
        <div className="flex gap-1.5">
          <button type="button" onClick={applySource} className="h-6 rounded bg-[#38d49c] px-2.5 text-[11px] font-bold text-[#061811] hover:bg-[#52e0ac] cursor-pointer">
            Run
          </button>
          <button type="button" onClick={() => { setSourceOverride(null); setErrorMsg(null); }} className="h-6 rounded border border-[#413529] bg-[#191511] px-2 text-[11px] text-[#d8cdbc] hover:border-[#d9a453] cursor-pointer">
            Reset
          </button>
        </div>
      </div>
      <textarea ref={textareaRef} key={editorKey} defaultValue={activeSource} rows={6} spellCheck={false} className="w-full rounded-lg border border-[#3a3026] bg-[#0b0907] p-2 font-mono text-xs text-[#f4ecdd]" />
    </div>
  );
}
