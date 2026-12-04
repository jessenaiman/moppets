import React from 'react';
import { AbsoluteFill, Audio, Easing, Freeze, interpolate, Sequence, staticFile, useCurrentFrame, OffthreadVideo } from 'remotion';
import { CAST, PALETTE as palette, SHOTS, TOTAL } from './timeline';
import { ENSEMBLE } from './ensemble';
import envelopes from '../public/audio/envelopes.json';

const clampOptions = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const smooth = Easing.bezier(0.65, 0, 0.35, 1);
const swift = Easing.bezier(0.3, 0, 0.2, 1);
const overshoot = Easing.bezier(0.34, 1.4, 0.44, 1);
const fall = Easing.bezier(0.5, 0.05, 0.6, 1);
const ramp = (frame: number, start: number, duration: number, easing = swift) => interpolate(frame, [start, start + duration], [0, 1], { ...clampOptions, easing });
const mix = (start: number, end: number, progress: number) => start + (end - start) * progress;
const voiceLevel = (frame: number, actor: number) => envelopes.voices[actor]?.[Math.max(0, Math.min(TOTAL - 1, Math.floor(frame)))] ?? 0;
const textStyle = (size: number, weight = 700): React.CSSProperties => ({ fontFamily: 'Geist, sans-serif', fontSize: size, fontWeight: weight, lineHeight: 1.02, letterSpacing: '-0.055em' });
const Fonts: React.FC = () => <style>{`@font-face{font-family:Geist;src:url('${staticFile('art/geist.woff2')}') format('woff2');font-weight:100 900}*{box-sizing:border-box}`}</style>;

const Stage: React.FC<{ frame: number; light?: string; children?: React.ReactNode; floor?: boolean }> = ({ frame, light = palette.gold, children, floor = true }) => <AbsoluteFill style={{ background: palette.dark, overflow: 'hidden', color: palette.cream, fontFamily: 'Geist, sans-serif' }}>
  <Fonts />
  <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 90% at 72% 25%, ${light}24, transparent 70%), linear-gradient(125deg, #27221d, #121110 72%)` }} />
  <div style={{ position: 'absolute', left: 95, top: 58, color: palette.muted, fontSize: 32, letterSpacing: '0.16em', fontWeight: 600 }}>STUDIO 404<span style={{ marginLeft: 25, opacity: 0.5 }}> / </span><span style={{ marginLeft: 25, color: palette.gold }}>ONE NOTE</span></div>
  <div style={{ position: 'absolute', right: 95, top: 58, fontSize: 32, letterSpacing: '0.1em', color: palette.muted }}>AN ORIGINAL MUSICAL SHORT</div>
  {floor && <div style={{ position: 'absolute', left: -200, right: -200, top: 845, height: 600, transform: 'perspective(700px) rotateX(62deg)', transformOrigin: '50% 0%', background: 'repeating-linear-gradient(90deg, transparent 0px, transparent 210px, #D9A75C0b 212px, transparent 214px), linear-gradient(#66513b22, #121110)', borderTop: '1px solid #D9A75C20' }} />}
  {children}
  <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(ellipse 78% 86% at 50% 45%, transparent 45%, #080706a0 100%)' }} />
  {Array.from({ length: 20 }, (_, index) => <div key={index} style={{ position: 'absolute', left: (index * 439 + 137) % 1920, top: ((index * 613 + 271 - frame * (0.15 + index % 3 * 0.05)) % 1080 + 1080) % 1080, width: 2 + index % 3, height: 2 + index % 3, borderRadius: '50%', background: palette.gold, opacity: 0.11 + index % 4 * 0.025, pointerEvents: 'none' }} />)}
</AbsoluteFill>;

const Actor: React.FC<{ actor: number; size?: number; frame: number; active?: number; style?: React.CSSProperties }> = ({ actor, size = 440, frame, active = 1, style }) => {
  const level = voiceLevel(frame, actor) * active;
  const bob = Math.sin(frame * 0.13 + actor) * 3 * active + level * -12;
  const tilt = Math.sin(frame * 0.08 + actor * 2) * (0.6 + 2 * level) * active;
  return <div style={{ width: size, height: size, position: 'relative', ...style }}>
    <div style={{ position: 'absolute', bottom: 6, left: '15%', width: '70%', height: '7%', background: '#00000085', filter: 'blur(16px)', borderRadius: '50%', transform: `scaleX(${1 - level * 0.12})` }} />
    <div style={{ position: 'absolute', inset: 0, backgroundImage: `url(${staticFile('art/original-cast.png')})`, backgroundSize: '200% 200%', backgroundPosition: CAST[actor].position, backgroundRepeat: 'no-repeat', transformOrigin: '50% 92%', transform: `translateY(${bob}px) rotate(${tilt}deg) scale(${1 + level * 0.016}, ${1 - level * 0.012})`, filter: 'drop-shadow(12px 18px 15px #00000040)' }} />
  </div>;
};

const CastSprite: React.FC<{ name: string; size?: number; frame?: number; style?: React.CSSProperties }> = ({ name, size = 300, frame = 0, style }) => {
  const member = ENSEMBLE.find(character => character.name === name)!;
  const columns = member.atlas === 'a' ? 4 : 5;
  const rows = member.atlas === 'a' ? 4 : 2;
  if (name === 'Gruff') return <div style={{ width: size, height: size, backgroundImage: `url(${staticFile('art/gruff-washtub.png')})`, backgroundSize: 'contain', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', ...style }} />;
  return <div style={{ width: size, height: size, backgroundImage: `url(${staticFile(`art/ensemble-${member.atlas}.png`)})`, backgroundSize: `${columns * 100}% ${rows * 100}%`, backgroundPosition: `${member.cell % columns / (columns - 1) * 100}% ${Math.floor(member.cell / columns) / (rows - 1) * 100}%`, backgroundRepeat: 'no-repeat', transformOrigin: '50% 95%', transform: `rotate(${Math.sin(frame * 0.06 + member.cell) * 0.7}deg)`, ...style }} />;
};

const Wave: React.FC<{ frame: number; actor: number; width?: number }> = ({ frame, actor, width = 560 }) => <div style={{ width, height: 78, display: 'flex', alignItems: 'center', gap: 5 }}>
  {Array.from({ length: 64 }, (_, index) => {
    const level = voiceLevel(frame - (63 - index) * 0.65, actor);
    const center = Math.pow(Math.sin(index / 63 * Math.PI), 0.8);
    const height = Math.max(4, 70 * level * center);
    return <div key={index} style={{ flex: 1, height, borderRadius: 8, background: height > 5 ? CAST[actor].color : '#F4EFE62b' }} />;
  })}
</div>;

const Portrait: React.FC<{ actor: number; frame: number; width?: number; title?: boolean }> = ({ actor, frame, width = 290, title = true }) => <div style={{ width, height: width * 1.22, background: `linear-gradient(150deg, ${CAST[actor].color}35, #28221b 75%)`, border: '1px solid #D9A75C55', borderRadius: 12, overflow: 'hidden', boxShadow: '0 3px 0 #080706, 0 15px 35px #00000045', position: 'relative' }}>
  <div style={{ position: 'absolute', top: width * 0.08, left: width * 0.05 }}><Actor actor={actor} size={width * 0.9} frame={frame} /></div>
  {title && <div style={{ position: 'absolute', bottom: width * 0.08, left: width * 0.09, ...textStyle(width * 0.11, 600), letterSpacing: '-0.025em' }}>{CAST[actor].name}<div style={{ fontSize: width * 0.035, letterSpacing: '0.15em', color: palette.gold, marginTop: width * 0.025 }}>{CAST[actor].part}</div></div>}
</div>;

export const Audition: React.FC<{ headline?: string }> = ({ headline = 'One little\nnote.' }) => {
  const frame = useCurrentFrame();
  const push = ramp(frame, 40, 18, Easing.bezier(0.35, 0, 0.2, 1));
  const lift = ramp(frame, 56, 10, Easing.bezier(0.2, 1.25, 0.3, 1)) * (1 - ramp(frame, 124, 18, Easing.bezier(0.4, 0, 0.3, 1.05)));
  const spotX = interpolate(frame, [4, 10, 13, 19, 22, 28, 34], [380, 380, 1500, 1500, 1050, 1050, 1195], clampOptions);
  const textIn = ramp(frame, 70, 14);
  return <Stage frame={frame}>
    <div style={{ position: 'absolute', inset: 0, opacity: 0.045, transform: 'perspective(1600px) rotateY(-12deg) scale(1.2)' }}>{CAST.map((actor, index) => <div key={actor.name} style={{ position: 'absolute', left: 160 + index * 420, top: 300 }}><Portrait actor={index} frame={0} width={300} /></div>)}</div>
    <div style={{ position: 'absolute', left: spotX - 300, top: -100, width: 600, height: 1100, transform: 'rotate(-17deg)', transformOrigin: '50% 0%', background: 'linear-gradient(#fff0cf12, #fff0cf02)', clipPath: 'polygon(45% 0,55% 0,100% 100%,0 100%)', filter: 'blur(25px)' }} />
    <div style={{ position: 'absolute', left: 1035 - 90 * push, top: 277 - 20 * push - lift * 32, transform: `perspective(1400px) rotateY(${push * -18}deg) rotateX(${push * 4}deg) scale(${1 + push * 0.32})`, transformStyle: 'preserve-3d' }}>
      <div style={{ boxShadow: `0 ${15 + lift * 40}px ${40 + lift * 80}px #00000088`, position: 'relative', transform: `translateZ(${lift * 110}px)` }}>
        <Portrait actor={0} frame={frame} width={390} />
        {[{ start: 68, length: 14 }, { start: 88, length: 20 }].map((lap, index) => frame >= lap.start && frame < lap.start + lap.length + 1 ? <svg key={index} width={398} height={484} style={{ position: 'absolute', left: -4, top: -4, overflow: 'visible' }}><rect x={3} y={3} width={392} height={478} rx={14} fill="none" stroke={palette.gold} strokeWidth={index ? 2 : 4} pathLength={1} strokeDasharray="0.16 1" strokeDashoffset={-ramp(frame, lap.start, lap.length)} /></svg> : null)}
      </div>
    </div>
    <div style={{ position: 'absolute', left: 170, top: 330, opacity: textIn, transform: `translateY(${24 * (1 - textIn)}px)` }}>
      <div style={{ fontSize: 32, letterSpacing: '0.2em', color: palette.gold, marginBottom: 35 }}>IT STARTS WITH</div>
      <div style={{ ...textStyle(148, 650), whiteSpace: 'pre-line' }}>{headline}</div>
      <div style={{ marginTop: 34 }}><Wave frame={frame} actor={0} width={560} /></div>
    </div>
    <div style={{ position: 'absolute', right: 180, bottom: 140, fontSize: 34, color: palette.gold, opacity: ramp(frame, 150, 8) }}>…and somebody answers.</div>
  </Stage>;
};

export const Everybody: React.FC<{ headline?: string }> = ({ headline = 'EVERYBODY IN.' }) => {
  const frame = useCurrentFrame();
  const demote = ramp(frame, 27, 26, Easing.bezier(0.6, 0, 0.18, 1));
  const dealFrame = frame - 14;
  const anticipation = ramp(dealFrame, 26, 10, Easing.out(Easing.quad));
  const camera = ramp(dealFrame, 34, 70, smooth);
  return <Stage frame={frame + SHOTS[1].from}>
    <div style={{ position: 'absolute', left: mix(960, 150, demote), top: mix(460, 155, demote), transform: `translateX(${-50 * (1 - demote)}%) scale(${mix(1, 0.28, demote)})`, transformOrigin: '0 50%', whiteSpace: 'nowrap', ...textStyle(140, 750), color: palette.cream, zIndex: 3 }}>{headline}</div>
    <div style={{ position: 'absolute', left: 150, top: 990, color: palette.gold, opacity: ramp(frame, 138, 12), fontSize: 34, letterSpacing: '0.13em' }}>26 FOUND FRIENDS. EVERYBODY GETS A PART.</div>
    <div style={{ position: 'absolute', inset: 0, perspective: 2000, opacity: ramp(frame, 38, 12) }}>
      <div style={{ position: 'absolute', inset: 0, transform: `rotateX(${mix(40, 6, camera)}deg) rotateY(${mix(-24, 0, camera)}deg) rotateZ(${mix(7, -2, camera)}deg) scale(${mix(1.3, 0.98, camera)})`, transformStyle: 'preserve-3d', transformOrigin: '50% 55%' }}>
        {ENSEMBLE.map((member, index) => {
          const cue = 36 + 50 * (1 - Math.pow(1 - index / (ENSEMBLE.length - 1), 1.6));
          const flight = ramp(dealFrame, cue, 8, Easing.bezier(0.3, 0, 0.2, 1));
          const settle = ramp(dealFrame, cue + 8, 4, Easing.bezier(0.3, 0, 0.25, 1.15));
          const targetX = 165 + index % 7 * 230;
          const targetY = 310 + Math.floor(index / 7) * 150;
          const x = mix(1300 + index % 3 * 3, targetX, flight);
          const y = mix(460 + (16 - index) * 3 + (dealFrame < cue ? anticipation * 48 : 0), targetY, flight);
          const z = dealFrame < cue ? (16 - index) * 3 : (40 + Math.sin(flight * Math.PI) * 110) * (1 - settle);
          return <div key={member.name} style={{ position: 'absolute', left: x, top: y, width: 214, height: 136, borderRadius: 9, transform: `translateZ(${z}px) rotateZ(${(index % 5 - 2) * (1 - flight)}deg)`, background: `linear-gradient(130deg, ${CAST[index % 4].color}45, #26211a)`, border: '1px solid #D9A75C66', boxShadow: `0 ${3 + 22 * (1 - settle)}px ${10 + 30 * (1 - settle)}px #00000070`, overflow: 'hidden' }}>
            <CastSprite name={member.name} size={116} frame={frame} style={{ position: 'absolute', left: 0, top: 0 }} />
            <div style={{ position: 'absolute', left: 112, right: 4, top: 43, fontSize: member.name === 'LeadSinger' ? 18 : 25, fontWeight: 600 }}>{member.name}<div style={{ marginTop: 13, fontSize: 14, letterSpacing: '0.08em', color: palette.gold }}>STUDIO 404</div></div>
          </div>;
        })}
      </div>
    </div>
  </Stage>;
};

const Staff: React.FC<{ frame: number }> = ({ frame }) => <>
  <div style={{ position: 'absolute', left: 130, top: 230, ...textStyle(80, 500), color: palette.gold }}>Find your part.</div>
  <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
    {[0, 1, 2, 3, 4].map(index => <line key={index} x1={150} x2={index === 4 ? 1400 + 80 * ramp(frame, 80, 10) : 1810} y1={500 + index * 55} y2={500 + index * 55} stroke={index === 4 ? palette.gold : '#F4EFE63a'} strokeWidth={index === 4 ? 8 : 2} />)}
    {Array.from({ length: 13 }, (_, index) => {
      const progress = ramp(frame, 6 + index * 4.1, 23, fall);
      const height = (1 - progress) * 150;
      const x = 280 + index * 113;
      const y = 610 - [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 4, 3, 4][index] * 27.5;
      const color = CAST[index % 4].color;
      return <g key={index}>
        <g transform={`translate(${height * 0.22}, ${height * 0.42})`} opacity={height > 1 ? 0.18 : 0} style={{ filter: `blur(${2 + height * 0.09}px)` }}><ellipse cx={x} cy={y} rx={22} ry={15} fill="#000" /><path d={`M ${x + 19} ${y} v -95`} stroke="#000" strokeWidth={6} /></g>
        <g transform={`translate(${-height * 0.34}, ${-height * 0.78})`}><ellipse cx={x} cy={y} rx={22} ry={15} transform={`rotate(-18 ${x} ${y})`} fill={color} /><path d={`M ${x + 19} ${y} v -95`} stroke={color} strokeWidth={6} />{index % 3 === 1 && <path d={`M ${x + 19} ${y - 95} q 55 20 8 58`} stroke={color} strokeWidth={6} fill="none" />}</g>
      </g>;
    })}
  </svg>
</>;

export const Music: React.FC = () => {
  const frame = useCurrentFrame() * 210 / SHOTS[2].duration;
  const pan = 1920 * ramp(frame, 90, 56, smooth);
  const drawn = frame < 80 ? 1250 : frame < 90 ? mix(1250, 1330, ramp(frame, 80, 10)) : frame < 146 ? 1330 + pan : mix(3250, 5050, ramp(frame, 146, 24, smooth));
  const flatten = ramp(frame, 68, 22, smooth);
  const travel = ramp(frame, 0, 90, smooth);
  const performance = ramp(frame, 170, 12);
  return <Stage frame={useCurrentFrame() + SHOTS[2].from} floor={false}>
    <div style={{ width: 3840, height: 1080, position: 'absolute', transform: `translateX(${-pan}px)` }}>
      <div style={{ width: 1920, height: 1080, position: 'absolute', left: 0, transformOrigin: '50% 55%', transform: `perspective(1800px) rotateX(${38 * (1 - flatten)}deg) rotateZ(${-8 * (1 - flatten)}deg) scale(${mix(1.5, 1, travel)}) translateX(${100 * (1 - travel)}px)` }}><Staff frame={frame} /></div>
      <svg width={3840} height={1080} style={{ position: 'absolute', inset: 0, opacity: ramp(frame, 77, 3) }}>
        <path d="M 150 720 H 2880 V 280 H 3600 V 720 H 2880" fill="none" stroke={palette.gold} strokeWidth={8} pathLength={5050} strokeDasharray="5050 5050" strokeDashoffset={5050 - drawn} />
      </svg>
      <div style={{ position: 'absolute', left: 2140, top: 300, width: 650, opacity: ramp(frame, 140, 18), transform: `translateY(${20 * (1 - ramp(frame, 140, 18))}px)` }}><div style={{ fontSize: 32, letterSpacing: '0.2em', color: palette.gold }}>SOMETHING CLICKS.</div><div style={{ ...textStyle(108, 650), marginTop: 35 }}>Found our<br />sound.</div></div>
      <div style={{ position: 'absolute', left: 2885, top: 285, width: 710, height: 430, opacity: performance, overflow: 'hidden', background: 'radial-gradient(ellipse at 50% 40%, #765332, #201a15 75%)' }}>
        <OffthreadVideo src={staticFile('art/performance.mp4')} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    </div>
  </Stage>;
};

const Quartet: React.FC<{ frame: number }> = ({ frame }) => <AbsoluteFill>
  {CAST.map((actor, index) => {
    const cue = [6, 27, 14, 49][index];
    const pop = ramp(frame, cue, 13, overshoot);
    const level = voiceLevel(SHOTS[3].from + frame, index);
    return <div key={actor.name} style={{ position: 'absolute', left: index % 2 * 960 + 6, top: Math.floor(index / 2) * 540 + 6, width: 948, height: 528, borderRadius: 16, overflow: 'hidden', background: index === 2 ? '#344e49' : index === 3 ? '#492b24' : index === 0 ? '#725337' : '#241e1b', border: '1px solid #D9A75C25' }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 60% 30%, ${actor.color}40, transparent 70%)` }} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1.02 + level * 0.015})`, opacity: Math.min(1, pop) }}><OffthreadVideo src={staticFile('art/performance.mp4')} muted style={{ position: 'absolute', width: 2800, height: 1575, maxWidth: 'none', left: 600 - [350, 1100, 1770, 2490][index], top: -420 }} /></div>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, #181614 0%, #181614 40%, #181614b0 51%, transparent 72%)' }} />
      <div style={{ position: 'absolute', left: 55, top: 57, color: palette.gold, fontSize: 32, letterSpacing: '0.08em' }}>0{index + 1} / {actor.part}</div>
      <div style={{ position: 'absolute', left: 55, bottom: 90, ...textStyle(74, 600), color: palette.cream }}>{actor.name}<div style={{ marginTop: 22 }}><Wave actor={index} frame={SHOTS[3].from + frame} width={250} /></div></div>
    </div>;
  })}
</AbsoluteFill>;

export const Mistake: React.FC<{ annotation?: string }> = ({ annotation = 'That’s staying.' }) => {
  const frame = useCurrentFrame();
  const frozen = frame >= 63 && frame < 123;
  const sourceFrame = frame < 63 ? frame : frame < 123 ? 63 : 63 + 2.4 * (frame - 123) * ramp(frame, 123, 22, smooth);
  const ink = ramp(frame, 72, 10) * (1 - ramp(frame, 115, 8));
  return <AbsoluteFill style={{ background: palette.ink, fontFamily: 'Geist, sans-serif' }}>
    <Fonts />
    <Freeze frame={Math.floor(sourceFrame)}><QuartetWithFrame /></Freeze>
    {frozen && <>
      <AbsoluteFill style={{ background: '#00000030' }} />
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}><path d="M 1410 603 C 1680 540 1900 650 1810 914 C 1720 1080 1280 1030 1260 825 C 1230 690 1340 603 1460 602" fill="none" stroke={palette.gold} strokeWidth={10} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - ink} /><path d="M 1200 480 Q 1450 480 1530 625 l -32 -16 m 32 16 l -7 -35" stroke={palette.gold} strokeWidth={6} fill="none" opacity={ink} /></svg>
      <div style={{ position: 'absolute', left: 140, top: 440, padding: '25px 40px', borderRadius: 12, background: palette.cream, color: palette.ink, ...textStyle(100, 650), transform: 'rotate(-3deg)', opacity: ramp(frame, 66, 8) }}>{annotation}</div>
      <div style={{ position: 'absolute', top: 485, left: 720, padding: '14px 24px', fontSize: 32, letterSpacing: '0.13em', color: palette.ink, background: palette.gold }}>Ⅱ HOLD THAT THOUGHT</div>
    </>}
    {frame >= 63 && frame < 66 && <AbsoluteFill style={{ background: palette.cream, opacity: (66 - frame) / 3 * 0.6 }} />}
    {frame >= 137 && <div style={{ position: 'absolute', bottom: 35, left: 600, background: palette.ink, padding: '15px 30px', fontSize: 35, color: palette.gold, letterSpacing: '0.12em', opacity: ramp(frame, 137, 8) }}>MAKE ROOM FOR THE UNEXPECTED.</div>}
  </AbsoluteFill>;
};

const QuartetWithFrame: React.FC = () => <Quartet frame={useCurrentFrame()} />;

export const Backstage: React.FC = () => {
  const frame = useCurrentFrame();
  const dive = ramp(frame, 58, 28, Easing.bezier(0.36, 0, 0.12, 1));
  const diveScale = ramp(frame, 58, 28, Easing.bezier(0.45, -0.18, 0.12, 1));
  const pan = mix(760, -360, ramp(frame, 0, 50, smooth));
  const rotation = frame < 86 ? mix(62, -1.6, dive) : frame < 90 ? mix(-1.6, 0.5, ramp(frame, 86, 4, smooth)) : mix(0.5, 0, ramp(frame, 90, 4, smooth));
  const zoom = frame < 86 ? mix(1, 2.04, diveScale) : mix(2.04, 2, ramp(frame, 86, 8, smooth));
  const pick = ramp(frame, 44, 16);
  const lift = 16 * (pick - ramp(frame, 70, 18, smooth));
  const members = ['Cue', 'Patch', 'Fuzz'];
  return <Stage frame={frame + SHOTS[4].from} floor={false}>
    <div style={{ position: 'absolute', inset: 0, perspective: 1600, perspectiveOrigin: '50% 42%' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d', transform: `translateX(${frame <= 58 ? pan : mix(-360, 0, dive)}px) rotateX(${rotation}deg) scale(${zoom * mix(1, 1.012, ramp(frame, 94, 68, smooth))})` }}>
        <div style={{ position: 'absolute', left: -2800, top: -3200, width: 5600, height: 4100, backfaceVisibility: 'hidden', background: 'radial-gradient(ellipse at 50% 75%, #6b5438, #181614 65%), repeating-linear-gradient(90deg,#D9A75C16 0 1px, transparent 1px 80px)', transform: 'translateZ(-1px)' }} />
        {members.map((name, index) => {
          const target = index === 1;
          const x = (index - 1) * 1146;
          const level = voiceLevel(SHOTS[4].from + frame, index);
          return <div key={name} style={{ position: 'absolute', left: x - 498, top: -280, width: 996, height: 560, background: '#282119', borderRadius: 12, border: '1px solid #D9A75C55', backfaceVisibility: 'hidden', transform: `translateZ(${4 + (target ? lift : 0)}px)`, overflow: 'hidden', boxShadow: `0 ${18 + (target ? lift : 0)}px 50px #0009`, filter: !target ? `brightness(${1 - pick * 0.5})` : undefined }}>
            <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 65% 30%, #D9A75C20, transparent 70%)' }} />
            <div style={{ position: 'absolute', left: 55, top: 80, ...textStyle(53), color: palette.cream }}>{name}</div>
            <div style={{ position: 'absolute', left: 55, top: 155, width: 380, ...textStyle(48, 500), color: palette.gold, whiteSpace: 'pre-line' }}>{index === 0 ? 'I have\na plan.' : index === 1 ? 'That’s applause,\nright?' : 'I have\na solo.'}</div>
            <CastSprite name={name} frame={frame} size={450} style={{ position: 'absolute', right: 40, top: 20, filter: name === 'Fuzz' ? `brightness(${1 + level * 0.3})` : undefined }} />
            {target && <svg width={996} height={560} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: ramp(frame, 98, 20) * 0.55 }}>
              {[0, 1, 2].map(index => <circle key={index} cx={738} cy={252} r={82 + index * 26 + Math.sin(frame * 0.1 - index) * 6} fill="none" stroke={palette.gold} strokeWidth={2} />)}
            </svg>}
            <div style={{ position: 'absolute', left: 55, bottom: 42, fontSize: 22, color: palette.muted, letterSpacing: '0.12em' }}>{target ? 'THE FEEDBACK COMMITTEE' : index === 0 ? 'PLACES. PROBABLY.' : 'THE AMP MAKES THE NOISE.'}</div>
          </div>;
        })}
      </div>
    </div>
    <div style={{ position: 'absolute', left: 95, bottom: 50, fontSize: 30, letterSpacing: '0.12em', color: palette.gold, opacity: 1 - ramp(frame, 58, 28) }}>MEANWHILE, BACKSTAGE…</div>
  </Stage>;
};

export const Repair: React.FC = () => {
  const frame = useCurrentFrame();
  const drive = 180 * ramp(frame, 6, 130, Easing.bezier(0.45, 0, 0.18, 1));
  const caption = ramp(frame, 122, 22);
  return <AbsoluteFill style={{ overflow: 'hidden', background: palette.dark, fontFamily: 'Geist, sans-serif' }}>
    <Fonts />
    <div style={{ position: 'absolute', inset: -100, backgroundImage: `url(${staticFile('art/fuzz-gruff-friends.png')})`, backgroundSize: 'cover', filter: 'blur(5px) saturate(0.7)', transform: `translateX(${-drive * 0.35}px)`, opacity: 0.7 }} />
    <div style={{ position: 'absolute', left: 55 - drive * 0.7, top: -20, width: 2070, height: 1165, boxShadow: '0 30px 80px #0009' }}>
      <OffthreadVideo src={staticFile('art/friends-performance.mp4')} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </div>
    <svg width={2500} height={1080} style={{ position: 'absolute', inset: 0, transform: `translateX(${-drive * 1.4}px)`, filter: 'blur(7px)', opacity: 0.6, pointerEvents: 'none' }}>
      <path d="M -150 1000 C 100 700 300 1400 540 970 S 900 770 1060 1160 M 1200 1160 C 1450 720 1630 1100 1960 970 S 2300 1050 2500 780" stroke="#321d23" strokeWidth={55} fill="none" />
      <path d="M -100 1050 C 280 780 550 1340 900 1100 M 1650 1120 C 1800 820 2150 1200 2400 900" stroke="#171514" strokeWidth={32} fill="none" />
    </svg>
    <AbsoluteFill style={{ background: 'linear-gradient(180deg,#12111099,transparent 24%,transparent 74%,#121110e8)' }} />
    <div style={{ position: 'absolute', left: 100, top: 60, fontSize: 32, color: palette.gold, letterSpacing: '0.14em' }}>BEST FRIENDS. QUESTIONABLE WIRING.</div>
    <div style={{ position: 'absolute', left: 110, bottom: 65, color: palette.cream, ...textStyle(78, 600), opacity: caption, transform: `translateY(${14 * (1 - caption)}px)` }}>Nobody gets unplugged.</div>
  </AbsoluteFill>;
};

export const Curtain: React.FC<{ tagline?: string }> = ({ tagline = 'A little strange. A lot of harmony.' }) => {
  const frame = useCurrentFrame();
  const crane = ramp(frame, 0, 40, Easing.bezier(0.3, 0, 0.2, 1));
  const recede = ramp(frame, 72, 10);
  const shrink = ramp(frame, 46, 34, Easing.inOut(Easing.cubic));
  const brake = Math.sin(ramp(frame, 75, 14) * Math.PI) * 0.06;
  const shift = ramp(frame, 89, 17, Easing.inOut(Easing.cubic));
  const letters = 'MOPPET CHOIR'.split('');
  return <Stage frame={SHOTS[6].from + frame}>
    <div style={{ position: 'absolute', inset: 0, transform: `perspective(1400px) rotateX(${4 * (1 - crane)}deg) scale(${1.06 - crane * 0.06})` }}>
      {ENSEMBLE.map((member, index) => {
        const enter = ramp(frame, 4 + index * 7, 16, overshoot);
        const x = 85 + index % 13 * 137;
        const y = index < 13 ? 165 : 760;
        const direction = index % 2 ? 600 : -600;
        return <div key={member.name} style={{ position: 'absolute', left: x, top: y, transform: `translate(${direction * (1 - enter)}px, ${(index < 13 ? -300 : 300) * (1 - enter)}px) rotate(${(index % 2 ? 8 : -8) * (1 - enter)}deg) scale(${1.12 - 0.12 * enter})`, opacity: Math.min(1, enter) * (1 - recede * 0.15), filter: `saturate(${1 - recede * 0.08})` }}><CastSprite name={member.name} frame={SHOTS[6].from + frame} size={135} /></div>;
      })}
    </div>
    {frame >= 46 && <div style={{ position: 'absolute', left: 960 - 570 * shift, top: 430, transform: `translate(-50%, -50%) scale(${mix(5.4, 1, shrink) * (1 + brake)})`, opacity: ramp(frame, 46, 6), width: 126, height: 126, borderRadius: 63, background: palette.gold, color: palette.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', ...textStyle(80, 650), boxShadow: frame < 89 ? '0 0 60px #D9A75C30' : 'none' }}>m<span style={{ color: palette.cream }}>.</span></div>}
    <div style={{ position: 'absolute', left: 500, top: 373, display: 'flex', ...textStyle(118, 700), color: palette.cream }}>{letters.map((letter, index) => {
      const enter = ramp(frame, 101 + index * 1.5, 8, Easing.out(Easing.cubic));
      return <span key={index} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: enter, transform: `translateX(${8 * (1 - enter)}px)`, filter: enter < 1 ? `blur(${2.5 * (1 - enter)}px)` : undefined }}>{letter}</span>;
    })}</div>
    <div style={{ position: 'absolute', top: 540, left: 0, right: 0, textAlign: 'center', ...textStyle(45, 450), letterSpacing: '-0.025em', color: palette.gold, opacity: ramp(frame, 128, 7) }}>{tagline}</div>
    <div style={{ position: 'absolute', bottom: 100, left: 0, right: 0, textAlign: 'center', fontSize: 32, letterSpacing: '0.19em', color: palette.muted, opacity: ramp(frame, 130, 5) }}>FOUND OBJECTS. FOUND VOICES.</div>
  </Stage>;
};

export const SCENES = [Audition, Everybody, Music, Mistake, Backstage, Repair, Curtain];
export const Film: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => <AbsoluteFill style={{ background: palette.dark, fontFamily: 'Geist, sans-serif' }}>
  <Fonts />
  {SHOTS.map((shot, index) => { const Scene = SCENES[index]; return <Sequence key={shot.id} from={shot.from} durationInFrames={shot.duration}><Scene /></Sequence>; })}
  <Audio src={staticFile('audio/action-effects.wav')} />
  {bgm && <Audio src={staticFile('audio/suno-long.wav')} />}
</AbsoluteFill>;
