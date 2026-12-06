// Sound source refs only — no instances held in memory. Each is decoded once
// into a reusable AudioBuffer cached by soundShim, then reused for every play.

import {preloadSound} from '~/utils/soundShim';

// Word Wave
export const BUBBLE_GOOD_SOUND = require('~/assets/sounds/bubble_good.mp3');
export const BUBBLE_MISS_SOUND = require('~/assets/sounds/bubble_miss.mp3');
export const READY_SOUND = require('~/assets/sounds/ready.mp3');
export const SET_SOUND = require('~/assets/sounds/set.mp3');
export const GO_SOUND = require('~/assets/sounds/go.mp3');
export const TIMES_UP_SOUND = require('~/assets/sounds/times_up.mp3');

// Decode every SFX once up front so the first play has no decode latency.
const ALL_SFX = [
  BUBBLE_GOOD_SOUND,
  BUBBLE_MISS_SOUND,
  READY_SOUND,
  SET_SOUND,
  GO_SOUND,
  TIMES_UP_SOUND,
];

export const preloadAllSounds = (): Promise<void> =>
  Promise.all(ALL_SFX.map(preloadSound)).then(() => {});
