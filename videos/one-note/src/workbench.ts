import { EpisodeBlocking, EpisodeBlockingShot } from './EpisodeBlocking';
import { EPISODE_FPS, EPISODE_SHOTS, EPISODE_TOTAL } from './episodeTimeline';

export const WORKBENCH = {
  name: 'Studio 404 · Leave a Little Room · Silent 2:36 blocking',
  fps: EPISODE_FPS, width: 1920, height: 1080, total: EPISODE_TOTAL,
  background: '#15191a',
  shots: EPISODE_SHOTS.map((shot, index) => ({
    id: shot.id, label: `${String(index + 1).padStart(2, '0')} · ${shot.id} · ${shot.setup}`,
    from: shot.from, duration: shot.duration, component: EpisodeBlockingShot,
    cardId: shot.id, cardName: shot.id,
    props: { shotId: shot.id, line: shot.line, action: shot.action },
    schema: [
      { type: 'textarea' as const, key: 'line', label: 'Draft dialogue', default: shot.line },
      { type: 'textarea' as const, key: 'action', label: 'Blocking direction', default: shot.action },
    ],
  })),
  transitions: [], captions: [], overlays: [],
  sfx: [], bgm: [],
  original: EpisodeBlocking,
};
