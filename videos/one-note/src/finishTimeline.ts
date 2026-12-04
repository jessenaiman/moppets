import board from '../public/production/episode-storyboard-r3.json';

export const FINISH_FPS = 30;
const durations: Record<string, number> = {
  home: 180, status: 120, done: 180, tiny: 120, 'second-fold': 150,
  'answer-slot': 120, trust: 135, sent: 60, receipt: 75, first: 150,
  graze: 165, 'moving-exit': 195, 'room-gone': 75, transmit: 120,
  'four-fixes': 90, 'wrong-end': 180, 'small-note': 180,
  'shelf-answer': 210, 'gruff-waits': 180, 'make-place': 105,
  everybody: 240, 'still-here': 120, 'wrong-chair': 180,
  'leave-room': 510, 'extra-note': 210,
};
export const FINISH_SHOTS = board.shots.reduce<Array<{ id: string; from: number; duration: number; line: string; action: string; setup: string }>>((shots, source) => {
  const previous = shots.at(-1);
  const duration = durations[source.id] ?? source.durationFrames;
  return [...shots, { id: source.id, from: previous ? previous.from + previous.duration : 0, duration, line: source.line, action: source.action, setup: source.setup }];
}, []);
export const FINISH_TOTAL = FINISH_SHOTS.reduce((duration, shot) => duration + shot.duration, 0);
export const shotById = (id: string) => {
  const shot = FINISH_SHOTS.find(candidate => candidate.id === id);
  if (!shot) throw new Error(`Unknown finish shot: ${id}`);
  return shot;
};
