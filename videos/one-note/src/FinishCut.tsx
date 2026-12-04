import React from 'react';
import { AbsoluteFill, Audio, Easing, Freeze, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import assets from '../public/production/finish-assets.json';
import openingTrack from '../public/production/masks/opening/lcd-track.json';
import statusTrack from '../public/production/masks/status/lcd-track.json';
import listeningTrack from '../public/production/masks/listening/lcd-track.json';
import envelopes from '../public/production/finish-envelopes.json';
import { FINISH_SHOTS, FINISH_TOTAL, shotById } from './finishTimeline';
import { gait } from './ink/gait';

const C = { ink: '#292922', paper: '#eee2c9', dark: '#171511', gold: '#d7ae6c', teal: '#78b5a6', red: '#ac4938' };
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const smooth = Easing.bezier(0.65, 0, 0.35, 1);
const swift = Easing.bezier(0.3, 0, 0.2, 1);
const landing = Easing.bezier(0.34, 1.4, 0.44, 1);
const ramp = (frame: number, start: number, duration: number, easing = swift) => interpolate(frame, [start, start + duration], [0, 1], { ...clamp, easing });
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
const metric = (size: number, weight = 600): React.CSSProperties => ({ fontFamily: 'Geist, sans-serif', fontSize: size, fontWeight: weight, lineHeight: 1.05, letterSpacing: '-.035em' });
type Point = number[];
type Tracking = { fps: number; frames: Array<{ accepted: boolean; polygon: Point[] | null }> };

const Fonts = () => <style>{`@font-face{font-family:Geist;src:url('${staticFile('art/geist.woff2')}') format('woff2');font-weight:100 900}*{box-sizing:border-box}`}</style>;
const Photo: React.FC<{ src: string; style?: React.CSSProperties }> = ({ src, style }) => <Img src={staticFile(src)} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', ...style }} />;
const Movie: React.FC<{ src: string; seconds: number; style?: React.CSSProperties }> = ({ src, seconds, style }) => <Freeze frame={Math.max(0, Math.round(seconds * 30))}><OffthreadVideo src={staticFile(src)} muted style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', ...style }} /></Freeze>;
const Vignette = () => <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(ellipse 85% 90% at 50% 45%, transparent 55%, #100b0960 100%)' }} />;

const Display: React.FC<{ track: Tracking; seconds: number; level?: number; text?: string; matte?: boolean }> = ({ track, seconds, level = 0, text = '', matte = false }) => {
  const observation = track.frames[Math.max(0, Math.min(track.frames.length - 1, Math.floor(seconds * track.fps)))];
  if (!observation?.accepted || !observation.polygon) return null;
  const points = observation.polygon.map(point => [point[0] * 1920, point[1] * 1080]);
  const left = Math.min(...points.map(point => point[0]));
  const right = Math.max(...points.map(point => point[0]));
  const top = Math.min(...points.map(point => point[1]));
  const bottom = Math.max(...points.map(point => point[1]));
  const polygon = points.map(point => point.join(',')).join(' ');
  const clipId = `lcd-${Math.round(left)}-${Math.round(top)}`;
  return <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
    <defs><clipPath id={clipId}><polygon points={polygon} /></clipPath></defs>
    <g clipPath={`url(#${clipId})`}>
      <polygon points={polygon} fill={matte ? 'white' : '#1b3423'} />
      {!matte && <>
        <rect x={left} y={top} width={right - left} height={bottom - top} fill="#a4e794" opacity={0.06 + level * 0.28} />
        {text ? <text x={(left + right) / 2} y={bottom - (bottom - top) * 0.22} textAnchor="middle" fontFamily="monospace" fontWeight="700" fontSize={(bottom - top) * 0.75} fill="#c9f3a6">{text}</text> : Array.from({ length: 9 }, (_, index) => {
          const height = (bottom - top) * (0.12 + level * (0.25 + ((index * 7) % 5) * 0.1));
          return <rect key={index} x={left + (right - left) * (0.06 + index * 0.1)} y={(top + bottom - height) / 2} width={(right - left) * 0.06} height={height} fill="#b5ed94" opacity={0.45 + level * 0.5} />;
        })}
        {Array.from({ length: 5 }, (_, index) => <path key={index} d={`M${left} ${top + (bottom - top) * index / 5}H${right}`} stroke="#050f08" strokeWidth="1" opacity=".22" />)}
      </>}
    </g>
  </svg>;
};

const Screen: React.FC<{ frame: number; matte?: boolean }> = ({ frame, matte = false }) => {
  const status = frame < 32 ? '404' : frame < 74 ? '200 OK' : '404';
  return <svg viewBox="0 0 640 360" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
    <defs><clipPath id="crt-plane"><path d="M426 58L552 54L550 164L423 162Z" /></clipPath></defs>
    <g clipPath="url(#crt-plane)">
      <rect x="418" y="50" width="142" height="120" fill={matte ? '#fff' : '#10251f'} />
      {!matte && <>
        <text x="487" y="118" textAnchor="middle" fontFamily="monospace" fontSize={status.length > 3 ? 25 : 40} fill="#9bddb0" fontWeight="700">{status}</text>
        {Array.from({ length: 28 }, (_, index) => <path key={index} d={`M420 ${52 + index * 4}H558`} stroke="#07130f" strokeWidth="1" opacity=".32" />)}
      </>}
    </g>
  </svg>;
};

const Wave: React.FC<{ frame: number }> = ({ frame }) => <svg viewBox="0 0 800 100" style={{ width: 800, height: 100 }}>
  {Array.from({ length: 64 }, (_, index) => {
    const sample = frame - (63 - index) * 1.6;
    const level = envelopes.hype[Math.floor(sample - 24)] ?? 0;
    const height = Math.max(4, 78 * level * Math.pow(Math.sin(index / 63 * Math.PI), 0.8));
    return <rect key={index} x={index * 12.5} y={(100 - height) / 2} width="6" height={height} rx="3" fill={height > 4 ? C.teal : '#9d8d713f'} />;
  })}
</svg>;

const ReceiptHero: React.FC<{ frame: number }> = ({ frame }) => {
  const push = ramp(frame, 40, 18, Easing.bezier(0.35, 0, 0.2, 1));
  const rise = ramp(frame, 56, 10, Easing.bezier(0.2, 1.25, 0.3, 1)) * (1 - ramp(frame, 124, 18, Easing.bezier(0.4, 0, 0.3, 1.05)));
  const search = interpolate(frame, [6, 10, 13, 19, 22, 28, 34], [300, 300, 1500, 1500, 1000, 1000, 1240], clamp);
  return <AbsoluteFill>
    <Photo src={assets.hype} />
    <AbsoluteFill style={{ background: '#0c0b09', opacity: 0.38 + push * 0.2 }} />
    <div style={{ position: 'absolute', left: search - 390, top: -400, width: 780, height: 1800, background: 'linear-gradient(#f8cf8f36, #f8cf8f03)', clipPath: 'polygon(46% 0,54% 0,100% 100%,0 100%)', transform: 'rotate(-13deg)', filter: 'blur(20px)' }} />
    <div style={{ position: 'absolute', left: 1110 - push * 40, top: 300 - rise * 56, width: 410, height: 460, transform: `perspective(1400px) rotateY(${push * 34}deg) rotateX(${push * 8}deg) scale(${1 + push * 0.25})`, transformStyle: 'preserve-3d', transformOrigin: '50% 50%' }}>
      <div style={{ position: 'absolute', inset: 0, background: C.paper, boxShadow: `0 ${18 + rise * 70}px ${25 + rise * 80}px #0009`, border: '1px solid #cbb78e', color: C.ink, padding: '50px 38px', transform: `translateZ(${rise * 110}px)` }}>
        <div style={{ fontFamily: 'monospace', fontSize: 26, letterSpacing: '.12em', borderBottom: '2px dashed #6c614d', paddingBottom: 27 }}>STUDIO 404</div>
        <div style={{ ...metric(76, 800), marginTop: 45 }}>DONE.</div>
        <svg viewBox="0 0 280 110" style={{ marginTop: 34 }}><path d="M10 22H260M10 39H225M10 56H247M10 73H185M10 90H230" stroke="#655d49" strokeWidth="3" opacity=".4" /><path d="M200 80l17 15 33-42" fill="none" stroke={C.teal} strokeWidth="8" /></svg>
        {[{ from: 68, duration: 14 }, { from: 88, duration: 20 }].map((lap, index) => frame >= lap.from && frame <= lap.from + lap.duration ? <svg key={index} viewBox="0 0 410 460" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}><rect x="0" y="0" width="410" height="460" fill="none" stroke={C.gold} strokeWidth={index ? 2 : 4} pathLength="1" strokeDasharray=".16 1" strokeDashoffset={-ramp(frame, lap.from, lap.duration)} /></svg> : null)}
      </div>
    </div>
    <div style={{ position: 'absolute', left: 170, bottom: 116, color: C.paper, opacity: ramp(frame, 15, 12) }}><Wave frame={frame} /><div style={{ fontFamily: 'monospace', fontSize: 32, color: C.gold }}>LOCAL RECORDING</div></div>
  </AbsoluteFill>;
};

const Impact: React.FC<{ frame: number; at: number; x?: number; y?: number }> = ({ frame, at, x = 970, y = 890 }) => {
  const amount = ramp(frame, at, 5, landing);
  const fade = 1 - ramp(frame, at + 6, 9);
  if (frame < at || fade <= 0) return null;
  return <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
    <g transform={`translate(${x} ${y}) scale(${amount})`} stroke={C.paper} strokeWidth="6" fill="none" opacity={fade}>{Array.from({ length: 11 }, (_, index) => {
      const angle = index * Math.PI * 2 / 11;
      return <path key={index} d={`M${Math.cos(angle) * 36} ${Math.sin(angle) * 36}L${Math.cos(angle) * (125 + index % 3 * 24)} ${Math.sin(angle) * (125 + index % 3 * 24)}`} />;
    })}<path d="M-125-55l-45-19m285 125 45 28m-46-150 30-35" stroke={C.red} strokeWidth="12" /></g>
  </svg>;
};

const ConnectedPaper: React.FC<{ frame: number; intensity?: number; matte?: boolean }> = ({ frame, intensity = 1, matte = false }) => {
  const reach = 670 * ramp(frame, 0, 150, Easing.linear) * intensity;
  return <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
    <defs><clipPath id="feeding-paper"><path d={`M1510 680L1540 760L${1540 - reach} 1020L${1435 - reach} 1020L1440 770L1410 680Z`} /></clipPath></defs>
    <g clipPath="url(#feeding-paper)"><rect x="400" y="675" width="1200" height="405" fill={matte ? '#fff' : C.paper} />{!matte && Array.from({ length: 22 }, (_, index) => <g key={index} transform={`translate(0 ${index * 34 + frame % 34})`}><path d="M450 690L1560 690" stroke="#947e59" strokeWidth="2" /><path d="M610 707H1410" stroke="#7d8068" strokeWidth="3" strokeDasharray="16 10" opacity=".5" /></g>)}</g>
  </svg>;
};

const walk = gait({ kind: 'walk', period: 1.15, stride: 24 });
const InkActor: React.FC<{ seconds: number; x: number; ground: number; seated?: number; red?: boolean }> = ({ seconds, x, ground, seated = 0, red = false }) => {
  const pose = walk.pose(seconds / walk.period, 1 - seated);
  const hip = [pose.hip[0], pose.hip[1] + seated * 15];
  return <g transform={`translate(${x - 80} ${ground - 240}) scale(2)`} fill="none" stroke={C.ink} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    {pose.feet.map((foot, index) => <g key={index}><path d={`M${hip[0] - 1} ${hip[1]}Q${foot.knee[0] - 2} ${foot.knee[1]} ${foot.ankle[0] - 1.5} ${foot.ankle[1] - 1}M${hip[0] + 2} ${hip[1]}Q${foot.knee[0] + 2} ${foot.knee[1]} ${foot.ankle[0] + 1.5} ${foot.ankle[1] - 1}`} /><path d={`M${foot.ankle[0] - 2} ${foot.ankle[1]}q6-2 9 2h-10`} fill={C.ink} transform={`rotate(${-foot.pitch} ${foot.ankle[0]} ${foot.ankle[1]})`} /></g>)}
    <path d={`M33 ${43 + pose.bob + seated * 15}Q40 ${40 + pose.bob + seated * 15} 48 ${44 + pose.bob + seated * 15}L${Math.max(48, pose.feet[pose.front].knee[0])} ${86 + seated * 7}L30 89Z`} fill={C.paper} />
    <ellipse cx="41" cy={33 + pose.bob + seated * 15} rx="5" ry="7" fill={C.paper} />
    <path d={`M35 ${42 + pose.bob + seated * 15}l12 1-1 5-13-2Z`} fill={red ? C.red : C.teal} />
    <path d={`M35 ${48 + pose.bob + seated * 15}Q${31 - (pose.feet[0].ankle[0] - 40) * 0.3} 65 36 78M47 ${48 + pose.bob + seated * 15}Q${55 + (pose.feet[0].ankle[0] - 40) * 0.3} 66 48 77`} />
  </g>;
};

const PaperSurface: React.FC<{ children?: React.ReactNode; width?: number }> = ({ children, width = 1920 }) => <div style={{ position: 'absolute', width, height: 1080, background: 'linear-gradient(110deg,#eee4cc,#d8c7a6)', color: C.ink, boxShadow: '0 25px 90px #0008', transformStyle: 'preserve-3d' }}>
  <svg width={width} height="1080" style={{ position: 'absolute', inset: 0 }}>{Array.from({ length: Math.ceil(width / 240) }, (_, index) => <g key={index}><path d={`M${index * 240} 15V1065`} stroke="#ad9875" strokeWidth="2" strokeDasharray="7 9" />{Array.from({ length: 10 }, (_, row) => <circle key={row} cx={index * 240 + 16} cy={40 + row * 108} r="5" fill="#65523c" opacity=".3" />)}</g>)}</svg>
  {children}
</div>;

const Instruction: React.FC<{ label: string; x: number; y: number; height: number }> = ({ label, x, y, height }) => <div style={{ position: 'absolute', left: x, top: y, ...metric(88, 700), whiteSpace: 'nowrap' }}>
  {height > 1 && <div style={{ position: 'absolute', inset: 0, transform: `translate(${height * 0.22}px,${height * 0.42}px) scale(${1 + height * 0.0011})`, filter: `blur(${2 + height * 0.09}px)`, color: '#000', opacity: Math.min(0.22, 0.08 + height * 0.0026) }}>{label}</div>}
  <div style={{ transform: `translate(${-height * 0.34}px,${-height * 0.78}px)`, color: C.ink }}>{label}</div>
</div>;

const Graze: React.FC<{ frame: number }> = ({ frame }) => {
  const labels = ['BEGIN HERE', 'CHECK HERE', 'MOVE HERE', 'BEGIN HERE', 'CHECK HERE', 'MOVE HERE'];
  return <AbsoluteFill style={{ background: C.dark, overflow: 'hidden', perspective: 1600 }}>
    {[0, 1, 2].map(segment => {
      const local = frame - segment * 50;
      if (local < -8 || local > 58 && segment !== 2) return null;
      const opacity = segment === 0 ? 1 - ramp(frame, 50, 8) : ramp(local, -8, 8) * (segment === 2 ? 1 : 1 - ramp(local, 50, 8));
      const travel = local / 50;
      const settle = ramp(frame, 148, 35, smooth);
      return <AbsoluteFill key={segment} style={{ opacity, perspective: 1600 }}>
        <div style={{ position: 'absolute', inset: 0, transform: `translate(${-180 * travel * (1 - settle)}px,${110 * travel * (1 - settle)}px) rotateX(${mix(57 - segment * 8, 0, settle)}deg) rotateY(${mix(-18 + segment * 7, 0, settle)}deg) rotateZ(${mix(-4 + segment * 2 + travel, 0, settle)}deg) scale(${mix(1.75, 1, settle)})`, transformOrigin: '50% 50%', transformStyle: 'preserve-3d' }}>
          <PaperSurface>{labels.map((label, index) => {
            const fall = ramp(local, 4 + index * 6, 17, Easing.bezier(0.5, 0.05, 0.6, 1));
            return <Instruction key={index} label={label} x={170 + index % 2 * 820} y={180 + Math.floor(index / 2) * 240} height={(1 - fall) * (120 + index % 3 * 30)} />;
          })}<svg width="1920" height="1080" style={{ position: 'absolute', inset: 0 }}><path d="M336 760H984" fill="none" stroke={C.ink} strokeWidth="8" /><path d="M850 300H1450V580H850Z" fill="none" stroke={C.red} strokeWidth="4" strokeDasharray="10 8" /></svg></PaperSurface>
        </div>
      </AbsoluteFill>;
    })}
  </AbsoluteFill>;
};

const LineCarry: React.FC<{ frame: number }> = ({ frame }) => {
  const camera = 1920 * ramp(frame, 56, 56, smooth);
  const total = 4944;
  const drawn = frame < 46 ? 648 * ramp(frame, 4, 36, Easing.out(Easing.cubic)) : frame < 56 ? mix(648, 1144, ramp(frame, 46, 10)) : frame < 112 ? 1144 + camera : mix(3064, total, ramp(frame, 112, 24, smooth));
  const sections = [[336, 760, 2880, 760], [2880, 760, 2880, 280], [2880, 280, 3600, 280], [3600, 280, 3600, 760], [3600, 760, 2880, 760]];
  let remaining = drawn;
  let tip = [336, 760];
  for (const [startX, startY, endX, endY] of sections) {
    const length = Math.hypot(endX - startX, endY - startY);
    if (remaining <= length) { tip = [mix(startX, endX, remaining / length), mix(startY, endY, remaining / length)]; break; }
    remaining -= length;
  }
  const walkingSeconds = Math.min(frame / 30, 4.4);
  const seated = ramp(frame, 132, 20, smooth);
  return <AbsoluteFill style={{ overflow: 'hidden', background: C.paper }}><div style={{ position: 'absolute', width: 3840, height: 1080, transform: `translateX(${-camera}px)` }}>
    <PaperSurface width={3840}>
      <Instruction label="BEGIN HERE" x={170} y={180} height={0} />
      <Instruction label="CHECK HERE" x={990} y={180} height={0} />
      <Instruction label="MOVE HERE" x={170} y={420} height={0} />
      <svg width="3840" height="1080" style={{ position: 'absolute', inset: 0 }}>
        <path d="M336 760H2880V280H3600V760H2880" fill="none" stroke={C.ink} strokeWidth="8" pathLength={total} strokeDasharray={`${drawn} ${total}`} />
        {frame < 142 && <circle cx={tip[0]} cy={tip[1]} r={8 * (1 - ramp(frame, 136, 6))} fill={C.red} />}
        <path d="M2920 805H3520" stroke={C.ink} strokeWidth="3" opacity={ramp(frame, 140, 16)} />
        {frame >= 136 && <g opacity={ramp(frame, 140, 20)}><InkActor seconds={walkingSeconds} x={2990 + walk.speed * 2 * walkingSeconds} ground={795} seated={seated} red /><InkActor seconds={walkingSeconds} x={3150 + walk.speed * 2 * walkingSeconds} ground={795} seated={seated} /></g>}
      </svg>
    </PaperSurface>
  </div></AbsoluteFill>;
};

const TallyWalk: React.FC<{ frame: number; panel?: boolean }> = ({ frame, panel = false }) => {
  const seconds = Math.max(0, frame - 65) / 30;
  const go = frame < 65 ? 0 : 1;
  const pose = walk.pose(seconds / walk.period, go);
  const x = 1210 + walk.speed * 4.7 * seconds;
  const bob = pose.bob * 4.7;
  return <AbsoluteFill style={{ overflow: 'hidden' }}>
    <Photo src={assets.tallyEmpty} />
    <div style={{ position: 'absolute', left: x - 170, top: 824, width: 340, height: 35, borderRadius: '50%', background: '#06040280', filter: 'blur(12px)' }} />
    <div style={{ position: 'absolute', left: x - 234, top: 225 + bob, width: 500, height: 645, clipPath: 'inset(0 0 25% 0)' }}><Photo src={assets.tallyAlpha} style={{ objectFit: 'contain' }} /></div>
    <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      <g transform={`translate(${x - 40 * 4.7} ${833 - 120 * 4.7}) scale(4.7)`}>{pose.feet.map((foot, index) => <g key={index} strokeLinecap="round"><path d={`M40 83Q${foot.knee[0]} ${foot.knee[1]} ${foot.ankle[0]} ${foot.ankle[1]}`} stroke="#17130e" strokeWidth="6" fill="none" /><path d={`M40 83Q${foot.knee[0]} ${foot.knee[1]} ${foot.ankle[0]} ${foot.ankle[1]}`} stroke="#aa8b54" strokeWidth="3.5" fill="none" /><circle cx={foot.knee[0]} cy={foot.knee[1]} r="3" fill="#c9b17a" /><path d={`M${foot.ankle[0] - 2} ${foot.ankle[1]}l10 1m-3-3 4 3-3 2`} stroke="#bba477" strokeWidth="2.5" /></g>)}</g>
      {!panel && <ellipse cx={x + 20} cy={425 + bob} rx="19" ry="9" fill="#f46338" opacity={0.06 + 0.12 * ramp(frame, 5, 12)} />}
    </svg>
  </AbsoluteFill>;
};

const Quad: React.FC<{ frame: number }> = ({ frame }) => {
  const panels = [
    <div style={{ width: 1920, height: 1080, position: 'absolute', transform: `scale(${1 + 0.025 * ramp(frame, 6, 6)})`, transformOrigin: '53% 45%' }}><Photo src={assets.hype} /><div style={{ position: 'absolute', right: 160, top: 210, width: 260, height: 340, background: C.paper, color: C.ink, display: 'grid', placeItems: 'center', ...metric(55, 800), transform: `rotateY(${180 * ramp(frame, 37, 10)}deg)` }}>DONE.</div></div>,
    <TallyWalk frame={frame + 65 - 25} panel />,
    <AbsoluteFill><Photo src={assets.dial} /><div style={{ position: 'absolute', left: '51%', top: '77%', width: 27, height: 27, borderRadius: '50%', background: C.gold, opacity: 0.3 * ramp(frame, 14, 4) * (1 - ramp(frame, 44, 4)) }} /></AbsoluteFill>,
    <AbsoluteFill><Photo src={assets.patch} /><div style={{ position: 'absolute', inset: 0, background: '#ad915e', mixBlendMode: 'screen', opacity: 0.07 * ramp(frame, 33, 4) * (1 - ramp(frame, 56, 4)) }} /></AbsoluteFill>,
  ];
  return <AbsoluteFill style={{ background: '#1d1913' }}>{panels.map((panel, index) => <div key={index} style={{ position: 'absolute', left: index % 2 * 960 + 4, top: Math.floor(index / 2) * 540 + 4, width: 952, height: 532, overflow: 'hidden', boxShadow: '0 0 0 3px #70614c' }}><div style={{ width: 1920, height: 1080, transform: 'scale(.5)', transformOrigin: '0 0', position: 'relative' }}>{panel}</div></div>)}</AbsoluteFill>;
};

const sourceAt = (frame: number) => frame <= 45 ? 0.3 + frame / 30 : frame <= 112 ? 1.8 : 1.8 + 4 * (() => { const amount = Math.min(1, (frame - 112) / 22); return amount ** 3 * (amount * (amount * 6 - 15) + 10); })();
const WrongEnd: React.FC<{ frame: number }> = ({ frame }) => {
  const fade = 1 - ramp(frame, 104, 8);
  return <AbsoluteFill>
    <Movie src={assets.wrongEnd} seconds={sourceAt(frame)} />
    {frame >= 54 && frame < 112 && <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: fade }}>
      <defs><filter id="marker-rough"><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="2" seed="11" result="noise" /><feDisplacementMap in="SourceGraphic" in2="noise" scale="4" /></filter></defs>
      <g fill="none" stroke={C.paper} strokeWidth="10" strokeLinecap="round" filter="url(#marker-rough)">
        <path d="M850 300C1040 242 1330 275 1380 420C1410 540 1290 647 1110 627C920 610 804 488 832 372C845 330 864 313 886 302" pathLength="1" strokeDasharray="1 1" strokeDashoffset={1 - ramp(frame, 54, 10)} />
        <path d="M1510 212Q1490 337 1320 410" pathLength="1" strokeDasharray="1 1" strokeDashoffset={1 - ramp(frame, 64, 6)} />
        <path d="M1320 410L1375 397M1320 410L1343 359" pathLength="1" strokeDasharray="1 1" strokeDashoffset={1 - ramp(frame, 70, 3)} />
      </g>
    </svg>}
  </AbsoluteFill>;
};

type Card = { name: string; src: string };
const fallbackCards: Card[] = [
  { name: 'Fuzz', src: 'art/storyboard-r3/listening-two-shot-v2.png' }, { name: 'Gruff', src: assets.gruff },
  { name: 'Tally', src: assets.tallyAlpha }, { name: 'Hype', src: assets.hype }, { name: 'Remi', src: assets.dial },
  { name: 'Talkback', src: assets.patch }, { name: 'A little chair', src: assets.chair }, { name: 'A place', src: assets.seat },
];
const editorialCards: Card[] = assets.portraits.length ? assets.portraits : fallbackCards;
const Deck: React.FC<{ frame: number; title: string }> = ({ frame, title }) => {
  const demote = ramp(frame, 27, 26, Easing.bezier(0.6, 0, 0.18, 1));
  const local = frame - 70;
  const camera = ramp(local, 30, 80, smooth);
  const orbit = interpolate(local, [0, 28], [-30, 26], clamp) * (1 - camera);
  const anticipation = ramp(local, 26, 10, Easing.out(Easing.quad));
  return <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 75% 45%,#423b2c,#171511 70%)', perspective: 1700, overflow: 'hidden', color: C.paper }}>
    <div style={{ position: 'absolute', left: mix(960, 120, demote), top: mix(445, 100, demote), ...metric(160, 750), transform: `translateX(${-50 * (1 - demote)}%) scale(${mix(1, .27, demote)})`, transformOrigin: '0 50%', whiteSpace: 'nowrap', zIndex: 10 }}>{title}</div>
    <div style={{ position: 'absolute', inset: 0, opacity: ramp(frame, 65, 10), transformStyle: 'preserve-3d', transform: `rotateY(${orbit}deg) rotateX(${mix(43, 8, camera)}deg) rotateZ(${mix(8, -3, camera)}deg) scale(${mix(1.6, 1, camera)})`, transformOrigin: '74% 60%' }}>
      <div style={{ position: 'absolute', left: 110, top: 245, width: 1660, height: 670, background: '#dccdaf', boxShadow: '0 40px 90px #0008', border: '14px solid #a58a5e', opacity: camera }} />
      {editorialCards.map((card, index) => {
        const count = editorialCards.length;
        const cue = count === 26 ? 36 + 4 * index - .0792 * index * (index - 1) : 36 + index * 6;
        const flight = ramp(local, cue, 8, swift);
        const settle = ramp(local, cue + 8, 4, Easing.bezier(.3, 0, .25, 1.15));
        const columns = count > 10 ? 7 : 4;
        const width = count > 10 ? 215 : 360;
        const height = count > 10 ? 145 : 250;
        const targetX = 150 + index % columns * (width + 15);
        const targetY = 285 + Math.floor(index / columns) * (height + 13);
        const inPile = local < cue;
        const x = inPile ? 1310 - (index === 0 ? anticipation * 30 : 0) : mix(1310, targetX, flight);
        const y = inPile ? 580 + (count - index) * 3 + anticipation * 48 : mix(580, targetY, flight);
        const z = inPile ? (count - index) * 3 : (80 + Math.sin(flight * Math.PI) * 110) * (1 - settle);
        return <div key={card.name} style={{ position: 'absolute', left: x, top: y, width, height, background: '#30281c', border: '2px solid #d4bb8e', borderRadius: 7, overflow: 'hidden', transform: `translateZ(${z}px) rotate(${(index % 5 - 2) * (1 - flight)}deg) scale(${1 + Math.sin(flight * Math.PI) * .06})`, boxShadow: `0 ${2 + 30 * (1 - settle)}px ${5 + 45 * (1 - settle)}px #0007` }}>
          <Photo src={card.src} style={{ height: '78%' }} /><div style={{ position: 'absolute', bottom: 8, left: 12, right: 6, fontSize: count > 10 ? 25 : 34, fontWeight: 650 }}>{card.name}</div>
        </div>;
      })}
    </div>
  </AbsoluteFill>;
};

const Ensemble: React.FC<{ frame: number }> = ({ frame }) => {
  const crane = ramp(frame, 0, 40);
  const push = ramp(frame, 36, 360, smooth);
  return <AbsoluteFill style={{ background: C.dark, overflow: 'hidden', perspective: 1800 }}>
    <div style={{ position: 'absolute', inset: 0, transform: `rotateX(${4 * (1 - crane)}deg) scale(${1.06 - .06 * crane + .015 * push})` }}><Photo src={assets.ensemble} /></div>
    {editorialCards.slice(0, 8).map((card, index) => {
      const progress = ramp(frame, 4 + index * 3, 12, landing);
      const recede = ramp(frame, 105, 30);
      const x = 120 + index % 4 * 440;
      const y = index < 4 ? 65 : 830;
      const direction = index % 2 ? 1 : -1;
      return <div key={card.name} style={{ position: 'absolute', left: x + direction * (1 - progress) * 700, top: y + (index < 4 ? -1 : 1) * (1 - progress) * 250, width: 350, height: 170, opacity: 1 - recede, border: '2px solid #d4bb8e', borderRadius: 5, background: C.dark, overflow: 'hidden', boxShadow: '0 9px 20px #0008', transform: `rotate(${direction * (1 - progress) * 17}deg)` }}><Photo src={card.src} /></div>;
    })}
  </AbsoluteFill>;
};

const CableMark: React.FC<{ scale?: number; spin?: number }> = ({ scale = 1, spin = 0 }) => <svg viewBox="0 0 120 120" style={{ width: 120, height: 120, overflow: 'visible', transform: `scale(${scale}) rotate(${spin}deg)` }}><path d="M36 24C-9 48 28 104 64 88C106 70 86 12 59 24C27 39 41 71 67 69" fill="none" stroke={C.gold} strokeWidth="13" strokeLinecap="round" /><path d="M66 69h20v-10h13v24H86V73H66Z" fill={C.gold} /><path d="M29 24h18v-11h10v28H47V30H29Z" fill={C.paper} /></svg>;
const Lockup: React.FC<{ frame: number; title: string }> = ({ frame, title }) => {
  const local = Math.min(131, Math.max(0, frame - 45));
  const time = local / 131;
  const scale = mix(5.4, 1, ramp(time, .02, .26, Easing.inOut(Easing.cubic))) * (1 + Math.sin(ramp(time, .26, .11) * Math.PI) * .06);
  const spin = -150 * ramp(time, 0, .3, Easing.out(Easing.cubic));
  const shift = -360 * ramp(time, .34, .13, Easing.inOut(Easing.cubic));
  return <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 40%,#32281c,#14120f 70%)', overflow: 'hidden', color: C.paper }}>
    <div style={{ position: 'absolute', left: 900 + shift, top: 430 }}><CableMark scale={scale} spin={spin} /></div>
    <div style={{ position: 'absolute', left: 715, top: 438, display: 'flex', alignItems: 'center', ...metric(88, 700) }}>{[...'STUDIO 404'].map((letter, index) => {
      const progress = ramp(time, .46 + index * .024, .10, Easing.out(Easing.cubic));
      return <span key={index} style={{ opacity: progress, whiteSpace: 'pre', transform: `translateX(${(1 - progress) * 32}px)`, filter: progress < 1 ? `blur(${(1 - progress) * 5}px)` : undefined }}>{letter}</span>;
    })}</div>
    <div style={{ position: 'absolute', top: 625, left: 100, right: 100, textAlign: 'center', ...metric(48, 500), letterSpacing: '.04em', color: C.gold, opacity: ramp(time, .72, .12) }}>{title}</div>
  </AbsoluteFill>;
};

export const FinishShot: React.FC<{ shotId: string; title?: string; overlaysOnly?: boolean; matte?: boolean }> = ({ shotId, title, overlaysOnly = false, matte = false }) => {
  const frame = useCurrentFrame();
  const shot = shotById(shotId);
  const globalFrame = shot.from + frame;
  const listeningSeconds = Math.min(5.93, (globalFrame - shotById('small-note').from) / 30);
  const note = Math.max(0, 1 - Math.max(0, globalFrame - 3027) / 70) * ramp(globalFrame, 3027, 3);
  const overlay = shotId === 'home' ? <Display track={openingTrack} seconds={Math.min(5.9, frame / 30)} matte={matte} /> : shotId === 'status' ? <><Screen frame={frame} matte={matte} /><Display track={statusTrack} seconds={Math.min(3.9, frame / 30)} text={frame < 74 ? '' : '...'} matte={matte} /></> : ['small-note', 'shelf-answer'].includes(shotId) ? <Display track={listeningTrack} seconds={listeningSeconds} level={note} text={shotId === 'small-note' && frame < 65 ? '' : undefined} matte={matte} /> : null;
  if (overlaysOnly) return <AbsoluteFill style={{ background: 'transparent' }}>{overlay}{shotId === 'tiny' && <Impact frame={frame} at={110} />}{shotId === 'answer-slot' && <ConnectedPaper frame={frame + 100} matte={matte} />}</AbsoluteFill>;
  let content: React.ReactNode;
  switch (shotId) {
    case 'home': content = <Movie src={assets.opening} seconds={Math.min(5.9, frame / 30)} />; break;
    case 'status': content = <Movie src={assets.status} seconds={Math.min(3.93, frame / 30)} />; break;
    case 'done': content = <ReceiptHero frame={frame} />; break;
    case 'tiny': content = <><Photo src={assets.dial} /><Impact frame={frame} at={110} /></>; break;
    case 'second-fold': content = <><Photo src={assets.fold} /><ConnectedPaper frame={frame} intensity={.6} /></>; break;
    case 'answer-slot': content = <><Photo src={assets.moderate} /><ConnectedPaper frame={frame + 100} /></>; break;
    case 'trust': content = <TallyWalk frame={frame} />; break;
    case 'sent': content = <><Photo src={assets.hype} /><div style={{ position: 'absolute', left: 950, top: 275, width: 280, height: 400, transform: `rotateY(${180 * ramp(frame, 80, 30)}deg)`, opacity: ramp(frame, 50, 15), background: C.paper, boxShadow: '0 15px 30px #0007', backfaceVisibility: 'visible' }} /></>; break;
    case 'receipt': content = <Photo src={assets.receipt} />; break;
    case 'first': content = <Photo src={assets.patch} />; break;
    case 'graze': content = <Graze frame={frame} />; break;
    case 'moving-exit': content = <LineCarry frame={frame} />; break;
    case 'room-gone': content = <Photo src={assets.arch} />; break;
    case 'transmit': content = <><Photo src={assets.ensemble} /><div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 82% 38%,#8bd2b132,transparent 30%)', opacity: ramp(frame, 0, 5) * (1 - ramp(frame, 90, 15)) }} /></>; break;
    case 'four-fixes': content = <Quad frame={frame} />; break;
    case 'wrong-end': content = <WrongEnd frame={frame} />; break;
    case 'small-note':
    case 'shelf-answer': content = <Movie src={assets.listening} seconds={listeningSeconds} />; break;
    case 'gruff-waits': content = <Photo src={assets.gruff} />; break;
    case 'make-place': content = <Photo src={assets.seat} />; break;
    case 'everybody': content = <Deck frame={frame} title={title ?? 'MAKE ROOM'} />; break;
    case 'still-here': content = <Photo src={assets.tallyReturn} />; break;
    case 'wrong-chair': content = <Photo src={assets.chair} />; break;
    case 'leave-room': content = <Ensemble frame={frame} />; break;
    case 'extra-note': content = frame < 45 ? <Movie src={assets.listening} seconds={5.5} /> : <Lockup frame={frame} title={title ?? 'Leave a little room.'} />; break;
    default: throw new Error(`Unimplemented production shot: ${shotId}`);
  }
  return <AbsoluteFill style={{ background: C.dark, overflow: 'hidden' }}><Fonts />{content}{overlay}<Vignette /></AbsoluteFill>;
};

export const FinishCut: React.FC<{ bgm?: boolean; audio?: boolean; overlaysOnly?: boolean; matte?: boolean }> = ({ bgm = true, audio = true, overlaysOnly = false, matte = false }) => <AbsoluteFill style={{ background: overlaysOnly ? 'transparent' : C.dark }}>
  {FINISH_SHOTS.map(shot => <Sequence key={shot.id} from={shot.from} durationInFrames={shot.duration} name={shot.id}><FinishShot shotId={shot.id} overlaysOnly={overlaysOnly} matte={matte} /></Sequence>)}
  {audio && !overlaysOnly && <Audio src={staticFile(bgm ? 'audio/episode-final/mix-bgm.wav' : 'audio/episode-final/mix-no-bgm.wav')} />}
</AbsoluteFill>;

export const FINISH_DURATION = FINISH_TOTAL;
