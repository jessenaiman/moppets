import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const settle = Easing.bezier(0.22, 0.8, 0.3, 1);

export const PaperPlanLayer: React.FC<{ matte?: boolean }> = ({ matte = false }) => {
  const frame = useCurrentFrame();
  const amount = interpolate(frame, [0, 35, 100, 210, 300, 420], [0, 0.04, 0.16, 0.44, 0.85, 1], clamp);
  return <AbsoluteFill style={{ background: 'transparent', perspective: 1600, overflow: 'hidden' }}>
    {Array.from({ length: 28 }, (_, index) => {
      const start = 12 + index * 12;
      const opening = interpolate(frame, [start, start + 28], [0, 1], { ...clamp, easing: settle });
      const x = 760 + ((index * 173) % 920) - amount * 610;
      const y = 750 - index * 19 - amount * (index % 4) * 35;
      const rotation = (index % 7 - 3) * 8;
      return <div key={index} style={{ position: 'absolute', left: x, top: y, width: 410, height: 104, opacity: opening, transformOrigin: index % 2 ? '100% 50%' : '0% 50%', transform: `translateZ(${index * 3}px) rotate(${rotation}deg) rotateY(${(1 - opening) * (index % 2 ? -88 : 88)}deg)`, background: matte ? '#fff' : 'linear-gradient(178deg,#eee5d0,#d8c9a8)', border: matte ? 'none' : '1px solid #aa9369', boxShadow: matte ? 'none' : '0 8px 10px #00000025', color: '#4e5b53' }}>
        {!matte && <svg viewBox="0 0 410 104" style={{ width: '100%', height: '100%' }}>
          <path d="M22 24H220M22 38H190M22 52H228M22 66H160" fill="none" stroke="currentColor" strokeWidth="2" opacity=".65" />
          <path d="M255 23H360V78H255ZM279 23V78M305 23V78M331 23V78M255 49H360" fill="none" stroke="currentColor" strokeWidth="1.4" opacity=".4" />
          <path d="M0 101H410" stroke="#987f57" strokeWidth="3" opacity=".3" />
        </svg>}
      </div>;
    })}
  </AbsoluteFill>;
};
