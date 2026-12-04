import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { Film } from './Film';
import { FPS, TOTAL } from './timeline';
import { EpisodeBlocking } from './EpisodeBlocking';
import { EPISODE_FPS, EPISODE_TOTAL } from './episodeTimeline';
import { PaperPlanLayer } from './PaperPlanLayer';
import { FuzzDisplayPass } from './FuzzDisplayPass';
import { FinishCut } from './FinishCut';
import { FINISH_FPS, FINISH_TOTAL } from './finishTimeline';

const Root: React.FC = () => React.createElement(React.Fragment, null,
  React.createElement(Composition, { id: 'LeaveRoom', component: FinishCut, durationInFrames: FINISH_TOTAL, fps: FINISH_FPS, width: 1920, height: 1080, defaultProps: { bgm: true, audio: true } }),
  React.createElement(Composition, { id: 'LeaveRoomMasks', component: FinishCut, durationInFrames: FINISH_TOTAL, fps: FINISH_FPS, width: 1920, height: 1080, defaultProps: { audio: false, overlaysOnly: true, matte: true } }),
  React.createElement(Composition, { id: 'OneNote', component: Film, durationInFrames: TOTAL, fps: FPS, width: 1920, height: 1080, defaultProps: { bgm: true } }),
  React.createElement(Composition, { id: 'EpisodeBlocking', component: EpisodeBlocking, durationInFrames: EPISODE_TOTAL, fps: EPISODE_FPS, width: 1920, height: 1080 }),
  React.createElement(Composition, { id: 'PaperPlanLayer', component: PaperPlanLayer, durationInFrames: 480, fps: 30, width: 1920, height: 1080, defaultProps: { matte: false } }),
  React.createElement(Composition, { id: 'FuzzDisplayPass', component: FuzzDisplayPass, durationInFrames: 192, fps: 24, width: 1280, height: 720, defaultProps: { overlayOnly: false, matte: false } }),
);
registerRoot(Root);
