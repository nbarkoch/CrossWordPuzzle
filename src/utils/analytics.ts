import {
  getAnalytics,
  logEvent,
  logScreenView,
  setAnalyticsCollectionEnabled,
} from '@react-native-firebase/analytics';

// Analytics must never break the game: if Firebase isn't configured, calls
// are skipped instead of crashing.
const withAnalytics = (
  run: (analytics: ReturnType<typeof getAnalytics>) => Promise<unknown>,
) => {
  try {
    run(getAnalytics()).catch(() => {});
  } catch {}
};

// Don't count debug builds, so the numbers are real players only.
export const initAnalytics = () => {
  withAnalytics(analytics => setAnalyticsCollectionEnabled(analytics, !__DEV__));
};

export const trackScreen = (screenName: string) => {
  withAnalytics(analytics =>
    logScreenView(analytics, {
      screen_name: screenName,
      screen_class: screenName,
    }),
  );
};

export const trackWordWaveEnd = () => {
  withAnalytics(analytics => logEvent(analytics, 'word_wave_end'));
};
