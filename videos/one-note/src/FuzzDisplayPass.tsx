import React from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import tracking from '../analysis/flow-production/ff03-planar-masking/lcd-track.json';

export const FuzzDisplayPass: React.FC<{ overlayOnly?: boolean; matte?: boolean }> = ({ overlayOnly = false, matte = false }) => {
  const frame = useCurrentFrame();
  const observation = tracking.frames[Math.min(frame, tracking.frames.length - 1)];
  const polygon = observation.polygon;
  const pixels = polygon?.map(point => [point[0] * tracking.width, point[1] * tracking.height]);
  const center = pixels ? pixels.reduce((total, point) => [total[0] + point[0] / pixels.length, total[1] + point[1] / pixels.length], [0, 0]) : [0, 0];
  const display = frame < 24 ? '404' : frame < 72 ? 'PLAY' : '...';
  return <AbsoluteFill style={{ background: 'transparent' }}>
    {!overlayOnly && <OffthreadVideo src={staticFile('art/production/video/selected/ff03.mp4')} muted style={{ width: '100%', height: '100%' }} />}
    {observation.accepted && pixels && <svg width={tracking.width} height={tracking.height} viewBox={`0 0 ${tracking.width} ${tracking.height}`} style={{ position: 'absolute', inset: 0 }}>
      <defs><clipPath id="fuzz-display-active"><polygon points={pixels.map(point => point.join(',')).join(' ')} /></clipPath></defs>
      <g clipPath="url(#fuzz-display-active)">
        <polygon points={pixels.map(point => point.join(',')).join(' ')} fill={matte ? '#fff' : '#233c24'} />
        {!matte && <>
          <text x={center[0]} y={center[1] + 7} fontSize="21" fontFamily="monospace" fontWeight="700" letterSpacing="3" textAnchor="middle" fill="#b6ef8d">{display}</text>
          {Array.from({ length: 9 }, (_, index) => <path key={index} d={`M${center[0] - 60} ${center[1] - 14 + index * 4}h120`} stroke="#a6d989" strokeOpacity=".045" />)}
        </>}
      </g>
    </svg>}
  </AbsoluteFill>;
};
