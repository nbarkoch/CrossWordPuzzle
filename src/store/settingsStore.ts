import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeHapticFeedback, {
  HapticFeedbackTypes,
} from 'react-native-haptic-feedback';
import {create} from 'zustand';

import {PlaySoundOptions, playSound, SfxHandle} from '~/utils/soundShim';

// Sound, music and vibration on/off, persisted (same pattern as Yaniv's
// stores). Music has its own switch, separate from sound effects.

const SOUND_KEY = '@sounds';
const MUSIC_KEY = '@music';
const VIBRATION_KEY = '@vibration';

interface SettingsState {
  isSoundEnabled: boolean;
  isMusicEnabled: boolean;
  isVibrationEnabled: boolean;
  setIsSoundEnabled: (enabled: boolean) => Promise<void>;
  setIsMusicEnabled: (enabled: boolean) => Promise<void>;
  setIsVibrationEnabled: (enabled: boolean) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>(set => ({
  isSoundEnabled: true,
  isMusicEnabled: true,
  isVibrationEnabled: true,
  setIsSoundEnabled: async enabled => {
    set({isSoundEnabled: enabled});
    await AsyncStorage.setItem(SOUND_KEY, JSON.stringify(enabled));
  },
  setIsMusicEnabled: async enabled => {
    set({isMusicEnabled: enabled});
    await AsyncStorage.setItem(MUSIC_KEY, JSON.stringify(enabled));
  },
  setIsVibrationEnabled: async enabled => {
    set({isVibrationEnabled: enabled});
    await AsyncStorage.setItem(VIBRATION_KEY, JSON.stringify(enabled));
  },
}));

AsyncStorage.multiGet([SOUND_KEY, MUSIC_KEY, VIBRATION_KEY]).then(
  ([sound, music, vibration]) => {
    const next: Partial<SettingsState> = {};
    if (sound[1] !== null) {
      next.isSoundEnabled = JSON.parse(sound[1]);
    }
    if (music[1] !== null) {
      next.isMusicEnabled = JSON.parse(music[1]);
    }
    if (vibration[1] !== null) {
      next.isVibrationEnabled = JSON.parse(vibration[1]);
    }
    useSettingsStore.setState(next);
  },
);

// Fire-and-forget SFX, gated by the sound setting.
export const playOnce = (
  source: number | string,
  options?: PlaySoundOptions,
): SfxHandle | undefined => {
  if (!useSettingsStore.getState().isSoundEnabled) {
    return undefined;
  }
  return playSound(source, options);
};

// Haptics with the same library and options as Wordle: the Taptic Engine on
// iOS (RN's Vibration ignores durations there and always plays the full
// buzz), and the matching system effects on Android. Gated by the setting.
const HAPTIC_OPTIONS = {
  enableVibrateFallback: false,
  ignoreAndroidSystemSettings: false,
};

const haptic = (type: HapticFeedbackTypes) => {
  if (!useSettingsStore.getState().isVibrationEnabled) {
    return;
  }
  ReactNativeHapticFeedback.trigger(type, HAPTIC_OPTIONS);
};

// A quick tick, for small confirmations like turning vibration on.
export const vibrateTick = () => haptic(HapticFeedbackTypes.effectTick);

// A rewarding pulse when a word is found.
export const vibrateConfirm = () => haptic(HapticFeedbackTypes.confirm);

// A solid click when time runs out.
export const vibrateHeavyClick = () =>
  haptic(HapticFeedbackTypes.effectHeavyClick);
