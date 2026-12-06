import React from 'react';
import {StyleProp, StyleSheet, TouchableOpacity, ViewStyle} from 'react-native';

import {GearIcon} from '~/components/decorations/settingsIcons';

type SettingsButtonProps = {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

// Frosted round gear button, shared by the main menu and the Word Wave bar.
const SettingsButton: React.FC<SettingsButtonProps> = ({onPress, style}) => (
  <TouchableOpacity
    onPress={onPress}
    accessibilityLabel="settings"
    style={[styles.button, style]}>
    <GearIcon size={22} />
  </TouchableOpacity>
);

export const ROUND_BUTTON_SIZE = 40;

const styles = StyleSheet.create({
  button: {
    width: ROUND_BUTTON_SIZE,
    height: ROUND_BUTTON_SIZE,
    borderRadius: ROUND_BUTTON_SIZE / 2,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
});

export default SettingsButton;
