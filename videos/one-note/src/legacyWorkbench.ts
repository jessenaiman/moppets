import { Film, SCENES } from './Film';
import { FPS, PALETTE, SHOTS, TOTAL } from './timeline';

export const LEGACY_WORKBENCH = {
  name: 'ONE NOTE · An original musical short',
  fps: FPS, width: 1920, height: 1080, total: TOTAL,
  background: PALETTE.dark,
  shots: SHOTS.map((shot, index) => ({ ...shot, component: SCENES[index], cardId: shot.id, cardName: shot.label })),
  transitions: [], captions: [], overlays: [],
  sfx: [{ from: 0, duration: TOTAL, src: 'audio/action-effects.wav', volume: 1 }],
  bgm: [{ from: 0, duration: TOTAL, src: 'audio/suno-long.wav', volume: 1 }],
  original: Film,
};
