import plan from '../public/production/episode-blocking.json';

export const EPISODE_FPS = plan.fps;
export const EPISODE_SHOTS = plan.shots.map((shot, index) => ({
  ...shot,
  from: Math.round(plan.shots.slice(0, index).reduce((seconds, previous) => seconds + previous.seconds, 0) * EPISODE_FPS),
  duration: Math.round(shot.seconds * EPISODE_FPS),
}));
export const EPISODE_TOTAL = EPISODE_SHOTS.reduce((frames, shot) => frames + shot.duration, 0);
