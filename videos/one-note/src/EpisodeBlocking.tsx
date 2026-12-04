import React from 'react';
import { AbsoluteFill, Freeze, interpolate, useCurrentFrame } from 'remotion';
import { EPISODE_FPS, EPISODE_SHOTS, EPISODE_TOTAL } from './episodeTimeline';

const marks = [
  { name: 'Gruff', x: 270, height: 360, color: '#8a687f' },
  { name: 'Fuzz', x: 470, height: 169, color: '#bb8495' },
  { name: 'Patch', x: 690, height: 150, color: '#bca676' },
  { name: 'Remi', x: 1080, height: 180, color: '#79a4b2' },
  { name: 'Hype', x: 1260, height: 180, color: '#dbb963' },
  { name: 'Tally', x: 1480, height: 202, color: '#c6c0a1' },
];
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const timecode = (frames: number) => `${Math.floor(frames / EPISODE_FPS / 60)}:${String(Math.floor(frames / EPISODE_FPS) % 60).padStart(2, '0')}`;
const tallyExitStart = EPISODE_SHOTS.find(shot => shot.id === 'trust')!.from;
const tallyReturnStart = EPISODE_SHOTS.find(shot => shot.id === 'still-here')!.from;

export const EpisodeBlocking: React.FC<{ lineOverride?: string; actionOverride?: string }> = ({ lineOverride, actionOverride }) => {
  const frame = useCurrentFrame();
  const shotIndex = EPISODE_SHOTS.findIndex(shot => frame >= shot.from && frame < shot.from + shot.duration);
  const sourceShot = EPISODE_SHOTS[Math.max(0, shotIndex)];
  const shot = { ...sourceShot, line: lineOverride ?? sourceShot.line, action: actionOverride ?? sourceShot.action };
  const local = frame - shot.from;
  const progress = Math.min(1, local / Math.max(1, shot.duration - 1));
  const previousPaper = shotIndex > 0 ? EPISODE_SHOTS[shotIndex - 1].paper : 0;
  const paper = interpolate(progress, [0, 0.8], [previousPaper, shot.paper], clamp);
  const quiet = ['small-note', 'shelf-answer', 'gruff-waits'].includes(shot.id);
  const focus = marks.find(mark => mark.name.toLowerCase() === shot.setup);
  const scale = focus || shot.setup === 'friends' ? 1.55 : shot.setup === 'terminal' ? 1.75 : shot.setup === 'paper' ? 1.22 : 1;
  const focusX = focus?.x ?? (shot.setup === 'friends' ? 425 : 900);
  const offsetX = (960 - focusX) * scale;
  const status = shot.id === 'status' && local >= 40 && local < 90 ? '200 OK' : '404';
  const freeze = shot.id === 'wrong-end' && local >= 15 && local < 82;
  const viewFrame = freeze ? shot.from + 15 : frame;
  const tallyExit = frame >= tallyExitStart && frame < tallyReturnStart ? Math.min(1, (frame - tallyExitStart) / 120) * 320 : 0;

  return <AbsoluteFill style={{ background: '#15191a', color: '#f4efe6', fontFamily: 'sans-serif', overflow: 'hidden' }}>
    <div style={{ position: 'absolute', top: 38, left: 55, right: 55, display: 'flex', justifyContent: 'space-between', fontSize: 25, letterSpacing: 2, color: '#d9a75c' }}>
      <span>STUDIO 404 · SILENT BLOCKING STUDY · NOT FINAL ART</span><span>{timecode(frame)} / {timecode(EPISODE_TOTAL)}</span>
    </div>
    <svg viewBox="0 0 1920 760" style={{ position: 'absolute', top: 110, width: '100%', height: 760 }}>
      <defs><pattern id="floor" width="140" height="90" patternUnits="userSpaceOnUse"><path d="M 140 0 L 0 0 0 90" fill="none" stroke="#d9a75c" strokeOpacity=".09" /></pattern></defs>
      <g transform={`translate(${offsetX} ${quiet ? 0 : -10 * progress}) translate(960 440) scale(${scale}) translate(-960 -440)`}>
        <rect x="100" y="35" width="1720" height="540" rx="8" fill="#202d2f" stroke="#52605b" />
        <rect x="115" y="45" width="80" height="530" fill="#542b31" /><rect x="1720" y="45" width="85" height="530" fill="#542b31" />
        <path d="M100 575 L0 750 H1920 L1820 575Z" fill="url(#floor)" stroke="#52605b" />
        <path d="M250 130H1660M250 145H1660" stroke="#b59f76" strokeOpacity=".4" />
        <rect x="794" y="320" width="212" height="160" rx="12" fill="#736c59" stroke="#d6c19b" strokeWidth="4" />
        <rect x="814" y="338" width="172" height="105" rx="7" fill="#0c1717" />
        <text x="900" y="408" textAnchor="middle" fill={status === '200 OK' ? '#b5df96' : '#8ecac0'} fontSize="40">{status}</text>
        <path d="M810 480L790 578M990 480L1010 578" stroke="#8f826f" strokeWidth="9" />
        <path d="M470 570 Q550 660 720 610 T1090 620 Q1450 680 1680 594" fill="none" stroke="#77847b" strokeWidth="7" />
        {marks.map(mark => {
          const drift = mark.name === 'Tally' ? tallyExit : 0;
          const emphasis = focus?.name === mark.name || (shot.setup === 'friends' && ['Gruff', 'Fuzz'].includes(mark.name));
          return <g key={mark.name} transform={`translate(${mark.x + drift} 575)`} opacity={focus && !emphasis ? 0.42 : 1}>
            <ellipse cx="0" cy="5" rx="58" ry="11" fill="#000" opacity=".35" />
            <path d={`M-37 0V-${mark.height - 26}Q0 -${mark.height + 5} 37 -${mark.height - 26}V0Z`} fill={mark.color} fillOpacity={emphasis ? 0.5 : 0.18} stroke={mark.color} strokeWidth="3" />
            <text x="0" y={-mark.height / 2} textAnchor="middle" fill="#f4efe6" fontSize="25">{mark.name}</text>
          </g>;
        })}
        {Array.from({ length: 22 }, (_, index) => {
          const reveal = Math.max(0, Math.min(1, paper * 1.5 - index * 0.047));
          const left = 670 + ((index * 197) % 790) - paper * 360;
          const top = 490 - index * 17;
          if (quiet && left < 650) return null;
          return <g key={index} transform={`translate(${left} ${top}) rotate(${(index % 5 - 2) * 11}) scale(${reveal} 1)`} opacity={reveal > 0 ? 0.93 : 0}>
            <rect width="265" height="60" fill="#e6dcc6" stroke="#b69b6c" strokeWidth="2" />
            <path d="M16 18H240M16 29H207M16 40H225" stroke="#5a6962" strokeWidth="2" />
          </g>;
        })}
        {shot.id === 'moving-exit' && <g transform={`translate(${740 + Math.min(local, 125) * 1.8} 335)`} stroke="#293f3a" strokeWidth="5" fill="none">
          <circle cy="-28" r="10" /><path d={local > 130 ? 'M0 -18V2L20 2M0 2L-5 15M0 -5L20 -5' : `M0 -18V5M0 5L-15 ${22 + Math.sin(viewFrame / 5) * 9}M0 5L15 ${22 - Math.sin(viewFrame / 5) * 9}M0 -8L20 0`} />
        </g>}
        {shot.id === 'wrong-end' && <g>
          <rect x="1040" y="470" width="160" height="80" fill="#756b52" stroke="#b69b6c" />
          {[0, 1, 2, 3].map(index => <circle key={index} cx={1060 + index * 39} cy="510" r="12" fill="#15191a" stroke="#c4ad80" strokeWidth="3" />)}
          <path d="M1120 452L1083 493" stroke="#d9b747" strokeWidth="10" /><rect x="1071" y="485" width="24" height="25" rx="2" fill="#d2caaf" stroke="#e9dbc1" strokeWidth="2" />
          {freeze && <><ellipse cx="1080" cy="510" rx="95" ry="62" fill="none" stroke="#bd715a" strokeWidth="7" /><text x="1100" y="425" textAnchor="middle" fill="#f4efe6" fontSize="29">ETHERNET. AUDIO SOCKET.</text></>}
        </g>}
        {quiet && <circle cx="470" cy="490" r={18 + Math.min(local, 65) * 0.8} fill="none" stroke="#b5cfac" opacity={Math.max(0, 0.7 - local / 160)} strokeWidth="2" />}
        {['everybody', 'leave-room'].includes(shot.id) && Array.from({ length: 15 }, (_, index) => <circle key={index} cx={270 + index * 94} cy={610 + (index % 2) * 25} r="17" fill="#b59f76" fillOpacity=".4" stroke="#b59f76" />)}
      </g>
    </svg>
    <div style={{ position: 'absolute', left: 60, right: 60, bottom: 64 }}>
      <div style={{ fontSize: 23, color: '#d9a75c', marginBottom: 14 }}>{String(shotIndex + 1).padStart(2, '0')} / {EPISODE_SHOTS.length} · {shot.setup.toUpperCase()} · {shot.seconds}s</div>
      <div style={{ fontSize: 32, lineHeight: 1.28, maxWidth: 1780 }}>{shot.line || shot.action}</div>
      <div style={{ fontSize: 22, marginTop: 17, color: '#b6bcb6' }}>{shot.line ? shot.action : shot.sound}</div>
    </div>
    <div style={{ position: 'absolute', bottom: 0, height: 6, left: 0, width: `${frame / EPISODE_TOTAL * 100}%`, background: '#d9a75c' }} />
  </AbsoluteFill>;
};

export const EpisodeBlockingShot: React.FC<{ shotId?: string; line?: string; action?: string }> = ({ shotId = 'home', line, action }) => {
  const frame = useCurrentFrame();
  const shot = EPISODE_SHOTS.find(candidate => candidate.id === shotId);
  if (!shot) throw new Error(`Unknown episode shot: ${shotId}`);
  return <Freeze frame={shot.from + Math.max(0, Math.min(frame, shot.duration - 1))}>
    <EpisodeBlocking lineOverride={line} actionOverride={action} />
  </Freeze>;
};
