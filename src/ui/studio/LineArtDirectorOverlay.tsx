/**
 * SVG Lineart Director Cues Overlay (`moppet-choir-v6e.3`).
 *
 * Follows `line-art-animation/references/style.md`:
 *  - Constant `1.35px` open ink strokes (`#1c1c1c` in Daylight/Golden Hour, `#fdfcf8` inverted in Night/Blue Hour).
 *  - Organic slightly hand-curved frame ticks, animated `stroke-dashoffset` beat trail, live lyric cue ribbon,
 *    and mini top-down open-stroke camera frustum plot showing Tabby/Watt/Zap floor blocking.
 *  - Automatically hides during HUD-free Stop-Motion Storyboard Capture.
 */
import { useMemo } from "react";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import type { PlayHudSnapshot } from "../../play/playStudioTypes.ts";
import { useEnsemble, useMoppet } from "../choirStores.ts";

const RIG_META: Record<string, { label: string; fovDeg: number; halfSpanDeg: number }> = {
  "director-follow": { label: "DIRECTOR", fovDeg: 42, halfSpanDeg: 24 },
  "tabletop-overview": { label: "TABLETOP 45°", fovDeg: 36, halfSpanDeg: 30 },
  "cinema-dolly": { label: "DOLLY TRACK", fovDeg: 34, halfSpanDeg: 20 },
  "moppet-eye": { label: "MOPPET 6IN · 50MM", fovDeg: 27, halfSpanDeg: 14 },
};

export function LineArtDirectorOverlay({
  hud,
  visible,
}: {
  readonly hud: PlayHudSnapshot;
  readonly visible: boolean;
}) {
  const piece = useMoppet((s) => s.piece);
  const ensTime = useEnsemble((s) => s.time);
  const ensStatus = useEnsemble((s) => s.status);

  const isDarkBackdrop =
    hud.cinemaLightingPreset === "blue-hour" ||
    hud.cinemaLightingPreset === "night-stage" ||
    hud.cinemaLightingPreset === "blackout-hold";

  const ink = isDarkBackdrop ? "#fdfcf8" : "#1c1c1c";
  const accentInk = isDarkBackdrop ? "#62f7ff" : "#8f321e";
  const paperBg = isDarkBackdrop ? "rgba(16, 14, 20, 0.72)" : "rgba(250, 244, 228, 0.88)";
  const paperBorder = isDarkBackdrop ? "rgba(253, 252, 248, 0.34)" : "rgba(28, 28, 28, 0.38)";

  const bs = beatSeconds(piece);
  const activeTime = ensStatus === "playing" || ensTime > 0.05 ? ensTime : 0;
  const currentBeat = Math.max(0, (activeTime - LEAD_IN) / Math.max(0.1, bs));

  const lyricCue = useMemo(() => {
    const timeline: { sec: number; speaker: string; text: string }[] = [];
    for (const tr of piece.tracks) {
      for (const ev of tr.events) {
        const clean = ev.text.trim();
        if (clean) timeline.push({ sec: LEAD_IN + ev.beat * bs, speaker: tr.id, text: clean });
      }
    }
    timeline.sort((a, b) => a.sec - b.sec);
    if (timeline.length === 0) {
      return { speaker: hud.leaderCastId, text: `${piece.title} · Blocking Ready`, beatFrac: 0 };
    }
    let current = timeline[0]!;
    for (const item of timeline) {
      if (item.sec <= activeTime + 0.2) current = item;
      else break;
    }
    return {
      speaker: current.speaker,
      text: current.text,
      beatFrac: (currentBeat % 4) / 4,
    };
  }, [piece, bs, activeTime, currentBeat, hud.leaderCastId]);

  if (!visible || hud.phase === "MapOverview") return null;

  const rig = RIG_META[hud.cameraRigMode] ?? RIG_META["director-follow"]!;
  // Animated stroke-dashoffset along a ~160px wavy beat ink spline
  const beatDashOffset = Number((160 - ((currentBeat % 4) / 4) * 160).toFixed(1));

  // Normalize MAP-404 coordinates (`[-7..+7], [-5..+5]`) into mini 116x76 blocking sketch box
  const mapX = (wx: number) => 58 + (wx / 7.0) * 44;
  const mapY = (wz: number) => 38 + (wz / 5.0) * 28;
  const lx = mapX(hud.leaderX);
  const ly = mapY(hud.leaderZ);
  const coneHalf = Math.tan((rig.halfSpanDeg * Math.PI) / 180) * 28;

  return (
    <div
      data-testid="lineart-director-overlay"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20 hidden sm:block"
    >
      {/* 1. Open-stroke hand-drawn framing viewfinder corners (clear of top & bottom HUD chrome) */}
      <svg
        viewBox="0 0 1000 562"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <g fill="none" stroke={ink} strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.78}>
          {/* Top-left curved frame bracket */}
          <path d="M 48 118 Q 47 94 74 92" />
          {/* Top-right curved frame bracket */}
          <path d="M 926 92 Q 953 93 952 118" />
          {/* Bottom-left curved frame bracket */}
          <path d="M 48 456 Q 49 480 74 481" />
          {/* Bottom-right curved frame bracket */}
          <path d="M 926 481 Q 951 480 952 456" />
          {/* Center cross-hair rule-of-thirds ticks */}
          <path d="M 492 92 Q 500 94 508 92" />
          <path d="M 48 274 Q 51 281 48 288" />
          <path d="M 952 274 Q 949 281 952 288" />
        </g>
      </svg>

      {/* 2. Bottom-left Lineart Lyric & Beat Ink Trail Card */}
      <div
        data-testid="lineart-beat-cue-card"
        style={{ backgroundColor: paperBg, borderColor: paperBorder, color: ink }}
        className="absolute bottom-20 left-3 flex max-w-[18.5rem] items-center gap-2.5 rounded-lg border px-2.5 py-1.5 backdrop-blur-sm transition-colors duration-200"
      >
        <svg viewBox="0 0 132 32" className="h-7 w-24 shrink-0">
          {/* Open ink baseline curve + beat ticks */}
          <path
            d="M 4 22 Q 36 8 66 20 T 128 16"
            fill="none"
            stroke={ink}
            strokeOpacity={0.3}
            strokeWidth={1.35}
            strokeLinecap="round"
          />
          <path
            d="M 4 22 Q 36 8 66 20 T 128 16"
            fill="none"
            stroke={accentInk}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeDasharray="160"
            strokeDashoffset={beatDashOffset}
          />
          {[16, 48, 82, 114].map((tx, idx) => (
            <path
              key={tx}
              d={`M ${tx} 24 Q ${tx + 0.5} 18 ${tx} 12`}
              fill="none"
              stroke={idx === Math.floor(currentBeat) % 4 ? accentInk : ink}
              strokeWidth={1.35}
              strokeLinecap="round"
            />
          ))}
        </svg>
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5 text-[9px] font-bold tracking-wider uppercase" style={{ color: accentInk }}>
            <span>{rig.label}</span>
            <span>·</span>
            <span>{rig.fovDeg}°</span>
          </div>
          <div className="truncate text-[11px] font-medium">
            <span className="font-bold uppercase">{lyricCue.speaker}:</span> {lyricCue.text}
          </div>
        </div>
      </div>

      {/* 3. Bottom-right Mini Open-Stroke Camera Frustum & Floor Blocking Plot */}
      <div
        data-testid="lineart-frustum-miniplot"
        style={{ backgroundColor: paperBg, borderColor: paperBorder, color: ink }}
        className="absolute right-3 bottom-20 rounded-lg border p-1.5 backdrop-blur-sm transition-colors duration-200"
      >
        <svg viewBox="0 0 116 76" className="h-[4.25rem] w-[6.5rem]">
          {/* Outer stage boundary with slight organic ink bend */}
          <path
            d="M 10 10 Q 58 8 106 10 Q 108 38 106 66 Q 58 68 10 66 Q 8 38 10 10"
            fill="none"
            stroke={ink}
            strokeOpacity={0.45}
            strokeWidth={1.35}
            strokeLinecap="round"
          />
          {/* Camera frustum cone projecting toward leader */}
          <path
            d={`M ${lx - coneHalf} ${Math.min(72, ly + 26)} L ${lx} ${ly} L ${lx + coneHalf} ${Math.min(72, ly + 26)}`}
            fill="none"
            stroke={accentInk}
            strokeWidth={1.35}
            strokeLinecap="round"
            strokeDasharray="3 2.5"
          />
          {/* Cast marks */}
          {hud.actorPositions.map((a) => (
            <circle
              key={a.castId}
              cx={mapX(a.x)}
              cy={mapY(a.z)}
              r={2.8}
              fill="none"
              stroke={ink}
              strokeWidth={1.35}
            />
          ))}
          {/* Director dot */}
          <circle cx={lx} cy={ly} r={3.4} fill={accentInk} />
        </svg>
      </div>
    </div>
  );
}
