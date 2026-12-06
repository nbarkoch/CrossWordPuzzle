// Fire-and-forget SFX engine backed by `react-native-audio-api`.
//
// Web Audio's intended model for sound effects (MDN AudioBufferSourceNode):
// decode each asset once into a reusable AudioBuffer, then per play create a
// throwaway source node and hold no reference — the node is single-use and
// self-reaps. The only retained memory is the decoded-buffer cache, bounded by
// the number of distinct files, NOT by how often sounds play.
//
// Music streams separately via ~/utils/musicPlayer.

import type {
  AudioBuffer,
  AudioBufferSourceNode,
  AudioContext,
  GainNode,
} from 'react-native-audio-api';

type SoundSource = number | string;

export interface SfxHandle {
  // Stops playback early (e.g. the timer countdown when the turn ends or the
  // component unmounts). No-op once the sound has already finished.
  stop(): void;
}

export interface PlaySoundOptions {
  volume?: number;
  // Playback rate. Pitch correction is off, so this shifts pitch too:
  // 2 is an octave up. Defaults to 1.
  rate?: number;
  // Fired once when the sound finishes. The only stop() caller passes no onEnd,
  // so we don't special-case manual stops.
  onEnd?: () => void;
}

let sharedContext: AudioContext | null = null;
let sessionActivated = false;
let audioApi: typeof import('react-native-audio-api') | null = null;
let globalVolume = 1;

const clampVolume = (v: number): number => Math.max(0, Math.min(1, v));

// ── global volume: app mute on backgrounding / full-screen ads ──────────────

type GlobalVolumeListener = (volume: number) => void;
const globalVolumeListeners = new Set<GlobalVolumeListener>();

export const addGlobalVolumeListener = (
  listener: GlobalVolumeListener,
): (() => void) => {
  globalVolumeListeners.add(listener);
  return () => globalVolumeListeners.delete(listener);
};

export const getGlobalVolume = (): number => globalVolume;

export const setGlobalSoundVolume = (volume: number): void => {
  globalVolume = clampVolume(volume);
  playing.forEach(p => {
    try {
      p.gainNode.gain.value = p.volume * globalVolume;
    } catch {}
  });
  globalVolumeListeners.forEach(listener => {
    try {
      listener(globalVolume);
    } catch {}
  });
};

// ── audio context / session ─────────────────────────────────────────────────

const getAudioApi = (): typeof import('react-native-audio-api') => {
  if (!audioApi) {
    audioApi =
      require('react-native-audio-api') as typeof import('react-native-audio-api');
  }
  return audioApi;
};

const activateSession = (force = false): void => {
  if (sessionActivated && !force) {
    return;
  }
  sessionActivated = true;
  try {
    getAudioApi()
      .AudioManager.setAudioSessionActivity(true)
      .catch(() => {
        sessionActivated = false;
      });
  } catch {
    sessionActivated = false;
  }
};

const getAudioContext = (): AudioContext => {
  if (!sharedContext) {
    activateSession();
    sharedContext = new (getAudioApi().AudioContext)();
  }
  return sharedContext;
};

export {getAudioContext};

// ── decoded-buffer cache (the only retained audio memory) ───────────────────

const bufferCache = new Map<SoundSource, Promise<AudioBuffer>>();

const decodeSource = (source: SoundSource): Promise<AudioBuffer> => {
  let pending = bufferCache.get(source);
  if (!pending) {
    pending = Promise.resolve()
      .then(() => getAudioContext().decodeAudioData(source))
      .catch(error => {
        // Don't poison the cache on failure — let a later play retry.
        bufferCache.delete(source);
        throw error;
      });
    bufferCache.set(source, pending);
  }
  return pending;
};

// Warm the cache without playing (e.g. preloading a player's voice pack).
export const preloadSound = (source: SoundSource): Promise<void> =>
  decodeSource(source).then(
    () => {},
    () => {},
  );

// ── playback ────────────────────────────────────────────────────────────────

interface Playing {
  node: AudioBufferSourceNode;
  gainNode: GainNode;
  volume: number;
}

// In-flight sounds, kept so global mute can update their volume and so we can
// stop them on backgrounding. Bounded by concurrent plays (typically 0–3).
const playing = new Set<Playing>();

// Stops every in-flight SFX. Driven by useAppLevelAudioMute on backgrounding:
// the AudioContext suspends and onEnded may never fire, so cut them directly.
export const stopAllPlayingSounds = (): void => {
  playing.forEach(p => {
    try {
      p.node.stop();
    } catch {}
  });
  playing.clear();
};

export const getAudioDebugStats = (): {
  buffers: number;
  activeNodes: number;
  liveSounds: number;
} => ({
  buffers: bufferCache.size,
  activeNodes: playing.size,
  liveSounds: playing.size,
});

export const playSound = (
  source: SoundSource,
  options: PlaySoundOptions = {},
): SfxHandle => {
  const volume = clampVolume(options.volume ?? 1);
  let entry: Playing | null = null;
  let cancelled = false;

  const detach = () => {
    if (!entry) {
      return;
    }
    playing.delete(entry);
    try {
      entry.node.disconnect();
    } catch {}
    try {
      entry.gainNode.disconnect();
    } catch {}
    entry = null;
  };

  const start = (ctx: AudioContext, buffer: AudioBuffer) => {
    if (cancelled) {
      return;
    }
    // No pitch corrector (it adds latency): a rate other than 1 is meant to
    // shift the pitch, e.g. the Word Wave combo chime. The rate goes in the
    // creation options so the node starts at it; the public type only lists
    // pitchCorrection, but the native side reads playbackRate too.
    const node = ctx.createBufferSource({
      pitchCorrection: false,
      playbackRate: options.rate ?? 1,
    } as {pitchCorrection: boolean});
    node.buffer = buffer;
    const gainNode = ctx.createGain();
    gainNode.gain.value = volume * globalVolume;
    node.connect(gainNode);
    gainNode.connect(ctx.destination);

    entry = {node, gainNode, volume};
    playing.add(entry);

    node.onended = () => {
      detach();
      options.onEnd?.();
    };
    node.start();
  };

  decodeSource(source).then(
    buffer => {
      if (cancelled) {
        return;
      }
      const ctx = getAudioContext();
      if (ctx.state === 'running') {
        start(ctx, buffer);
        return;
      }
      // Build nodes only once rendering runs; queued graph events otherwise block JS.
      activateSession(true);
      ctx.resume().then(
        () => start(ctx, buffer),
        () => options.onEnd?.(),
      );
    },
    () => {
      // Decode failed — report completion so awaiting callers (voices) resolve.
      options.onEnd?.();
    },
  );

  return {
    stop() {
      cancelled = true;
      if (entry) {
        try {
          entry.node.stop();
        } catch {}
        detach();
      }
    },
  };
};
