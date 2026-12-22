export interface StudioIconProps {
  className?: string;
}

const base = (className = "size-4") => ({
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className,
  "aria-hidden": true as const,
});

/** Studio 404 broadcast vacuum-tube emblem */
export function IconTubeLogo({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <rect x="6" y="4" width="12" height="14" rx="6" stroke="#d9a453" />
      <path d="M9.5 14v-3.5a2.5 2.5 0 0 1 5 0V14" stroke="#f0c16e" />
      <circle cx="12" cy="10.5" r="1.1" fill="#38d49c" stroke="none" />
      <path d="M8 21h8M10 18v3M14 18v3" stroke="#b7a994" />
    </svg>
  );
}

/** Analog tape reel play trigger */
export function IconReelPlay({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <circle cx="12" cy="12" r="9" />
      <polygon points="10,8.2 16.5,12 10,15.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Dual-bar mechanical console pause */
export function IconTapePause({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <rect x="6.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="none" />
      <rect x="13.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Recessed cassette stop key */
export function IconStopBlock({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Jeweled broadcast record pilot lamp */
export function IconRecLamp({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <circle cx="12" cy="12" r="7.5" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Continuous reel-to-reel loop path */
export function IconTapeLoop({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M17 4.5l2.5 2.5L17 9.5" />
      <path d="M4.5 11.5v-1.5a3 3 0 0 1 3-3h12" />
      <path d="M7 19.5L4.5 17 7 14.5" />
      <path d="M19.5 12.5V14a3 3 0 0 1-3 3h-12" />
    </svg>
  );
}

/** Three-line music stave with beamed eighth notes */
export function IconMusicStaff({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 7h18M3 12h18M3 17h18" opacity="0.45" strokeWidth="1.25" />
      <path d="M9.5 15.5V7l8-1.5V14" />
      <circle cx="7.8" cy="16" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="15.8" cy="14.5" r="1.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Three vertical analog mixing-desk faders */
export function IconMixerFaders({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M6 4v16M12 4v16M18 4v16" opacity="0.55" />
      <rect x="4" y="7" width="4" height="3.2" rx="0.8" fill="currentColor" stroke="none" />
      <rect x="10" y="13" width="4" height="3.2" rx="0.8" fill="currentColor" stroke="none" />
      <rect x="16" y="8.5" width="4" height="3.2" rx="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Proscenium theatre curtain arch */
export function IconStageCurtain({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 20V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v15" />
      <path d="M3 5c3.5 0 4.5 3.5 9 3.5S17.5 5 21 5" />
      <path d="M7.5 7.5c0 4.5-1.5 8-4.5 11.5M16.5 7.5c0 4.5 1.5 8 4.5 11.5" />
      <path d="M2 20h20" />
    </svg>
  );
}

/** Classic 5-pin DIN MIDI plug */
export function IconDinMidi({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M10.5 3.2h3v2h-3z" fill="currentColor" stroke="none" />
      <circle cx="7.4" cy="12.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="8.9" cy="15.8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="17" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15.1" cy="15.8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="16.6" cy="12.5" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Framed analog WAV stem pulse */
export function IconStemWave({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 12h2.2l1.8-5 2.4 10 2.6-12.5 2.5 11 1.9-5.5 1.4 2H21" />
    </svg>
  );
}

/** Archival floppy disk / reel save */
export function IconFloppySave({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4z" />
      <path d="M8 4v5h7V4" />
      <rect x="8" y="13" width="8" height="7" rx="0.8" />
    </svg>
  );
}

/** Brass-framed backing band synth keyboard */
export function IconBandSynth({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7.5 12v6M12 12v6M16.5 12v6M3 11.5h18" opacity="0.65" />
      <path d="M6.8 6.5v5M11.3 6.5v5M15.8 6.5v5" strokeWidth="2.4" />
    </svg>
  );
}

/** Export tape cartridge with downward stem arrow */
export function IconExportCart({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M4 15.5v2.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5" />
      <path d="M12 4v10.5M8 11l4 4 4-4" />
    </svg>
  );
}

/** Load cartridge / MIDI import upward arrow */
export function IconLoadTape({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M4 15.5v2.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5" />
      <path d="M12 14.5V4M8 8l4-4 4 4" />
    </svg>
  );
}

/** Rewind spool trim reset */
export function IconTapeReset({ className }: StudioIconProps) {
  return (
    <svg {...base(className)}>
      <path d="M4.5 10.5A8 8 0 1 1 6 16.2" />
      <path d="M4 5.5v5h5" />
    </svg>
  );
}
