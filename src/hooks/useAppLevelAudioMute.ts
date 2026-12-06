import {useEffect} from 'react';
import {AppState} from 'react-native';
import {setGlobalSoundVolume, stopAllPlayingSounds} from '~/utils/soundShim';

// Mutes app audio while the app isn't in the foreground (same as Yaniv).
export function useAppLevelAudioMute() {
  useEffect(() => {
    setGlobalSoundVolume(AppState.currentState === 'active' ? 1 : 0);

    const sub = AppState.addEventListener('change', nextState => {
      setGlobalSoundVolume(nextState === 'active' ? 1 : 0);

      // On backgrounding the AudioContext suspends and a node's onEnded may
      // never fire, so cut any in-flight SFX deterministically.
      if (nextState !== 'active') {
        stopAllPlayingSounds();
      }
    });

    return () => {
      sub.remove();
      setGlobalSoundVolume(1);
    };
  }, []);
}
