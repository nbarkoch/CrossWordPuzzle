import React, {useRef} from 'react';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';

import Game from './Game';
import GameOptions from './GameOptions';
import Leaderboard from './Leaderboard';
import MainMenu from './MainMenu';
import Settings from './Settings';
import WordWave from './WordWave';
import {CategorySelection, GameMode, GridSize} from '~/utils/types';
import {StyleSheet, View} from 'react-native';
import {useContentInsets} from '~/utils/safeLayout';
import {trackScreen} from '~/utils/analytics';

export type RootStackParamList = {
  MainMenu: undefined;
  Game: {
    category: CategorySelection;
    mode: GameMode;
    blockSize: GridSize;
    /** When true, restore the saved game for this mode instead of generating a new one. */
    resume?: boolean;
  };
  Settings: undefined;
  GameOptions: {
    mode: GameMode;
  };
  Leaderboard: undefined;
  WordWave: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
export default function Navigation() {
  const insets = useContentInsets();
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const currentScreenRef = useRef<string | undefined>(undefined);

  // Log a screen view whenever the visible screen changes.
  const onScreenChange = () => {
    const screenName = navigationRef.getCurrentRoute()?.name;
    if (screenName && screenName !== currentScreenRef.current) {
      currentScreenRef.current = screenName;
      trackScreen(screenName);
    }
  };

  return (
    <View
      style={[
        styles.safeAreaHorizontal,
        {
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}>
      <View style={[styles.safeAreaContainer, {paddingTop: insets.top}]}>
        <NavigationContainer
          ref={navigationRef}
          onReady={onScreenChange}
          onStateChange={onScreenChange}>
          <Stack.Navigator
            screenOptions={{
              headerShown: false,
              animation: 'fade_from_bottom',
            }}>
            <Stack.Screen name="MainMenu" component={MainMenu} />
            <Stack.Screen name="Game" component={Game} />
            <Stack.Screen name="Settings" component={Settings} />
            <Stack.Screen name="GameOptions" component={GameOptions} />
            <Stack.Screen name="Leaderboard" component={Leaderboard} />
            <Stack.Screen
              name="WordWave"
              component={WordWave}
              options={{gestureEnabled: false}}
            />
          </Stack.Navigator>
        </NavigationContainer>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeAreaContainer: {
    height: '100%',
    width: '100%',
    backgroundColor: '#4A20A4',
  },
  safeAreaHorizontal: {
    height: '100%',
    width: '100%',
    backgroundColor: '#18083d',
  },
});
