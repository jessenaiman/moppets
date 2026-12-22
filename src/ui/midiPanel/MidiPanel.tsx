import { useState } from "react";
import { LaunchkeyControlStrip } from "./LaunchkeyControlStrip.tsx";
import { PitchModStrips } from "./PitchModStrips.tsx";
import { PlayableKeybed25 } from "./PlayableKeybed25.tsx";
import { RotaryKnobBank } from "./RotaryKnobBank.tsx";
import { VelocityPadMatrix } from "./VelocityPadMatrix.tsx";

export function MidiPanel({ recordArmed }: { recordArmed: boolean }) {
  const [octaveOffset, setOctaveOffset] = useState(0);

  return (
    <section
      aria-label="Launchkey Mini MK3 hardware console"
      data-testid="midi-controller-panel"
      className="relative shrink-0 overflow-hidden border-t border-[#4b3d2d] bg-[#16120e] px-3 py-2 shadow-[0_-10px_28px_rgba(0,0,0,0.45)]"
    >
      <div className="desk-brass-seam pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" />
      <div className="flex w-full min-w-0 items-stretch gap-2 xl:gap-2.5">
        <LaunchkeyControlStrip octaveOffset={octaveOffset} setOctaveOffset={setOctaveOffset} />
        <PitchModStrips />
        <div className="flex w-[368px] shrink-0 flex-col justify-between gap-1.5 border-r border-[#342b22] pr-2 xl:w-[424px] xl:pr-2.5">
          <RotaryKnobBank />
          <VelocityPadMatrix />
        </div>
        <PlayableKeybed25 octaveOffset={octaveOffset} recordArmed={recordArmed} />
      </div>
    </section>
  );
}
