import React, {useEffect} from 'react';
import {Modal, Pressable, StyleSheet, Text, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import {
  MusicIcon,
  SoundIcon,
  VibrationIcon,
} from '~/components/decorations/settingsIcons';
import {BUBBLE_GOOD_SOUND} from '~/sounds';
import {
  playOnce,
  useSettingsStore,
  vibrateTick,
} from '~/store/settingsStore';

/*
 * Sound, music and vibration toggles, in the same look as the Word Wave scoreboard:
 * a glowing gradient rim around a deep purple card, frosted rows, and
 * toggles that light up cyan when on. Turning one on gives a quick sample.
 */

const CARD_RIM = ['#D58CFF', '#8A5CFF', '#6B48E0', '#B07CFF'];
const CARD_FILL = ['#3A1E8C', '#29136A'];
const BUTTON_FILL = ['#A26BFF', '#6F54FB'];

const TOGGLE_WIDTH = 52;
const TOGGLE_HEIGHT = 30;
const KNOB = 24;
const KNOB_TRAVEL = TOGGLE_WIDTH - KNOB - 6;

type ToggleProps = {
  enabled: boolean;
  onPress: () => void;
  label: string;
};

const Toggle: React.FC<ToggleProps> = ({enabled, onPress, label}) => {
  const progress = useSharedValue(enabled ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(enabled ? 1 : 0, {duration: 180});
  }, [enabled, progress]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      ['rgba(255,255,255,0.16)', '#46D9F5'],
    ),
  }));
  const knobStyle = useAnimatedStyle(() => ({
    transform: [{translateX: progress.value * KNOB_TRAVEL}],
  }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{checked: enabled}}
      hitSlop={8}
      onPress={onPress}>
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.View style={[styles.knob, knobStyle]} />
      </Animated.View>
    </Pressable>
  );
};

type SettingRowProps = {
  icon: React.ReactNode;
  title: string;
  enabled: boolean;
  onPress: () => void;
};

const SettingRow: React.FC<SettingRowProps> = ({
  icon,
  title,
  enabled,
  onPress,
}) => (
  <View style={styles.row}>
    <View style={styles.iconCircle}>{icon}</View>
    <Text allowFontScaling={false} style={styles.rowTitle}>
      {title}
    </Text>
    <Toggle enabled={enabled} onPress={onPress} label={`toggle-${title}`} />
  </View>
);

type SettingsDialogProps = {
  visible: boolean;
  onClose: () => void;
};

const SettingsDialog: React.FC<SettingsDialogProps> = ({visible, onClose}) => {
  const {
    isSoundEnabled,
    isMusicEnabled,
    isVibrationEnabled,
    setIsSoundEnabled,
    setIsMusicEnabled,
    setIsVibrationEnabled,
  } = useSettingsStore();

  const toggleSound = () => {
    const next = !isSoundEnabled;
    setIsSoundEnabled(next);
    if (next) {
      playOnce(BUBBLE_GOOD_SOUND);
    }
  };

  const toggleVibration = () => {
    const next = !isVibrationEnabled;
    setIsVibrationEnabled(next);
    if (next) {
      vibrateTick();
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {/* Swallow taps on the card so they don't close the dialog. */}
        <Pressable onPress={() => {}}>
          <Animated.View
            entering={ZoomIn.springify().damping(16).stiffness(180).mass(0.7)}>
            <LinearGradient
              colors={CARD_RIM}
              start={{x: 0, y: 0}}
              end={{x: 1, y: 1}}
              style={styles.rim}>
              <LinearGradient colors={CARD_FILL} style={styles.card}>
                <Text allowFontScaling={false} style={styles.title}>
                  Settings
                </Text>

                <View style={styles.rows}>
                  <SettingRow
                    icon={<SoundIcon size={22} muted={!isSoundEnabled} />}
                    title="Sound"
                    enabled={isSoundEnabled}
                    onPress={toggleSound}
                  />
                  <SettingRow
                    icon={<MusicIcon size={22} />}
                    title="Music"
                    enabled={isMusicEnabled}
                    onPress={() => setIsMusicEnabled(!isMusicEnabled)}
                  />
                  <SettingRow
                    icon={<VibrationIcon size={22} />}
                    title="Vibration"
                    enabled={isVibrationEnabled}
                    onPress={toggleVibration}
                  />
                </View>

                <Pressable
                  onPress={onClose}
                  style={({pressed}) => pressed && styles.buttonPressed}>
                  <LinearGradient colors={BUTTON_FILL} style={styles.button}>
                    <Text allowFontScaling={false} style={styles.buttonText}>
                      Done
                    </Text>
                  </LinearGradient>
                </Pressable>
              </LinearGradient>
            </LinearGradient>
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,8,56,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  rim: {
    width: 320,
    maxWidth: '100%',
    borderRadius: 30,
    padding: 1.5,
  },
  card: {
    borderRadius: 28.5,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 18,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  rows: {
    gap: 10,
    marginTop: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  rowTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  track: {
    width: TOGGLE_WIDTH,
    height: TOGGLE_HEIGHT,
    borderRadius: TOGGLE_HEIGHT / 2,
    padding: 3,
    justifyContent: 'center',
  },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: '#FFFFFF',
    shadowColor: '#1A0640',
    shadowOpacity: 0.3,
    shadowOffset: {width: 0, height: 1},
    shadowRadius: 2,
    elevation: 2,
  },
  button: {
    marginTop: 18,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{scale: 0.97}],
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
});

export default SettingsDialog;
