import AsyncStorage from '@react-native-async-storage/async-storage';
import {Vibration} from 'react-native';
import {create} from 'zustand';

import {PlaySoundOptions, playSound, SfxHandle} from '~/utils/soundShim';

// Sound and vibration on/off, persisted (same pattern as Yaniv's stores).

const SOUND_KEY = '@sounds';
const VIBRATION_KEY = '@vibration';

interface SettingsState {
  isSoundEnabled: boolean;
  isVibrationEnabled: boolean;
  setIsSoundEnabled: (enabled: boolean) => Promise<void>;
  setIsVibrationEnabled: (enabled: boolean) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>(set => ({
  isSoundEnabled: true,
  isVibrationEnabled: true,
  setIsSoundEnabled: async enabled => {
    set({isSoundEnabled: enabled});
    await AsyncStorage.setItem(SOUND_KEY, JSON.stringify(enabled));
  },
  setIsVibrationEnabled: async enabled => {
    set({isVibrationEnabled: enabled});
    await AsyncStorage.setItem(VIBRATION_KEY, JSON.stringify(enabled));
  },
}));

AsyncStorage.multiGet([SOUND_KEY, VIBRATION_KEY]).then(([sound, vibration]) => {
  const next: Partial<SettingsState> = {};
  if (sound[1] !== null) {
    next.isSoundEnabled = JSON.parse(sound[1]);
  }
  if (vibration[1] !== null) {
    next.isVibrationEnabled = JSON.parse(vibration[1]);
  }
  useSettingsStore.setState(next);
});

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

// Gated by the vibration setting. iOS ignores the pattern's durations and
// plays its standard buzz; Android follows the pattern.
export const vibrate = (pattern: number[]) => {
  if (!useSettingsStore.getState().isVibrationEnabled) {
    return;
  }
  Vibration.vibrate(pattern);
};
