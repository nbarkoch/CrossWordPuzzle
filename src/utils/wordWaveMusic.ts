// Word Wave background music: one looping track, started when a run begins.
// No fades: it just plays, pauses, continues, or stops.

import {MusicPlayer} from '~/utils/musicPlayer';

const WORD_WAVE_MUSIC = require('~/assets/sounds/music/word_wave_music.mp3');

// Under the SFX (which play at full volume) so it doesn't get in the way.
const MUSIC_VOLUME = 0.65;

let player: MusicPlayer | null = null;
let isPlaying = false;
let isLoading = false;
let shouldPlay = false;
// Bumped by stop() so a load still in flight is thrown away.
let loadToken = 0;

const load = async () => {
  const token = ++loadToken;
  isLoading = true;

  let next: MusicPlayer | null = null;
  try {
    next = await MusicPlayer.create(WORD_WAVE_MUSIC, {
      volume: MUSIC_VOLUME,
      loop: true,
    });
  } catch (error) {
    console.warn('Failed to load Word Wave music:', error);
  }

  if (token !== loadToken) {
    next?.release();
    return;
  }

  isLoading = false;
  player = next;
  sync();
};

const sync = () => {
  if (!player) {
    if (shouldPlay && !isLoading) {
      load();
    }
    return;
  }

  if (shouldPlay && !isPlaying) {
    player.play();
    isPlaying = true;
  } else if (!shouldPlay && isPlaying) {
    player.pause();
    isPlaying = false;
  }
};

// Play (from the start, or from where it was paused) or pause.
export const setWordWaveMusicPlaying = (play: boolean) => {
  shouldPlay = play;
  sync();
};

// Stop and drop the track; the next play starts it from the beginning.
export const stopWordWaveMusic = () => {
  shouldPlay = false;
  loadToken += 1;
  isLoading = false;
  player?.release();
  player = null;
  isPlaying = false;
};
