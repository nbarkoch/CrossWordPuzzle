import React from 'react';
import {
  Image,
  ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {ArrowRight} from './decorations/arrows';
import {CheckMark} from './decorations/check';

// Solid colours per state instead of opacity: Android applies opacity to
// every layer (gradients, borders, shadows) separately, which looks muddy.
const ACTIVE = {
  frame: '#E2CDF8',
  card: ['#FDFBFE', '#EEDCFD'],
  badge: '#E6D3FA',
  tag: '#461d89aa',
};

const DONE = {
  frame: '#e1e0ea',
  card: ['#FDFBFE', '#eaedf5'],
  badge: '#E4F4EA',
  tag: '#6bad86',
};

const CHECK_COLOR = '#6da584';

type MenuButtonProps = {
  onPress: () => void;
  disabled?: boolean;
  tag?: string;
  title: string;
  subtitle: string;
  image: ImageSourcePropType;
};

function MenuButton({
  onPress,
  disabled = false,
  tag,
  title,
  subtitle,
  image,
}: MenuButtonProps) {
  const palette = disabled ? DONE : ACTIVE;
  return (
    <Pressable
      style={({pressed}) => [
        styles.outerBorder,
        {
          opacity: pressed ? 0.9 : 1,
          transform: [{scale: pressed ? 0.97 : 1}],
        },
      ]}
      disabled={disabled}
      onPress={onPress}>
      <View style={[styles.frame, {backgroundColor: palette.frame}]}>
        <View style={styles.card}>
          <View style={styles.cardClip}>
            <LinearGradient style={styles.cardGradient} colors={palette.card}>
              <View style={styles.iconRingS}>
                <View style={styles.iconRingW}>
                  <LinearGradient
                    style={styles.iconRing}
                    colors={['#FBF9FE', '#C9A4F8']}>
                    <View style={styles.iconCircleW}>
                      <LinearGradient
                        colors={['#7E42E3', '#5F2EC3']}
                        style={styles.iconCircle}>
                        <Image
                          resizeMode="cover"
                          style={styles.icon}
                          source={image}
                        />
                      </LinearGradient>
                    </View>
                  </LinearGradient>
                </View>
              </View>
              <View style={styles.textColumn}>
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={styles.title}>
                  {title}
                </Text>
                <Text numberOfLines={2} style={styles.subtitle}>
                  {subtitle}
                </Text>
              </View>
              <View style={styles.arrowColumn}>
                <View
                  style={[
                    styles.arrowCircle,
                    {backgroundColor: palette.badge},
                    disabled && styles.doneCircle,
                  ]}>
                  {disabled ? (
                    <CheckMark size={26} stroke={CHECK_COLOR} />
                  ) : (
                    <ArrowRight size={25} stroke="#5322AD" />
                  )}
                </View>
              </View>
              {tag && (
                <View style={[styles.tag, {backgroundColor: palette.tag}]}>
                  <Text style={styles.tagText}>{tag}</Text>
                </View>
              )}
            </LinearGradient>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outerBorder: {
    padding: 5,
    borderWidth: 1,
    borderColor: '#E2CDF850',
    borderRadius: 25,
  },
  frame: {
    borderRadius: 22,
    overflow: 'hidden',
    padding: 4,
    borderWidth: 1,
    borderColor: '#ffffff92',
  },
  card: {
    backgroundColor: '#FDFBFE',
    borderRadius: 20,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowOffset: {width: 0, height: 4},
    shadowRadius: 2,
    elevation: 2,
  },
  cardClip: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  cardGradient: {
    flexDirection: 'row',
    gap: 10,
    padding: 10,
  },
  iconRingS: {
    borderRadius: 50,
    backgroundColor: '#FDFBFE',
    shadowColor: '#5228a1',
    shadowOpacity: 0.75,
    shadowOffset: {width: 0, height: 1},
    shadowRadius: 1,
    elevation: 2,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: '#9170cd8e',
  },
  iconRingW: {
    borderRadius: 50,
    backgroundColor: '#FDFBFE',
    overflow: 'hidden',
  },
  iconRing: {
    borderRadius: 50,
    padding: 2,
    backgroundColor: '#FDFBFE',
  },
  iconCircleW: {
    borderRadius: 50,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ffffffb2',
  },
  iconCircle: {
    backgroundColor: '#723BD7',
    borderRadius: 50,
    padding: 7,
  },
  icon: {
    width: 80,
    height: 80,
    margin: -8,
  },
  textColumn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 5,
    gap: 5,
  },
  title: {
    fontSize: 22,
    color: '#4C258D',
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 15,
    color: '#6758b1',
    fontWeight: '400',
    lineHeight: 20,
  },
  arrowColumn: {
    paddingEnd: 10,
    paddingVertical: 10,
    alignItems: 'center',
    flexDirection: 'row',
  },
  arrowCircle: {
    borderRadius: 30,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#723BD7',
    shadowOpacity: 0.4,
    shadowOffset: {width: 0, height: 1},
    shadowRadius: 1,
    elevation: 2,
  },
  doneCircle: {
    shadowColor: CHECK_COLOR,
    shadowOpacity: 0.25,
  },
  tag: {
    position: 'absolute',
    top: 8,
    right: 8,
    borderRadius: 20,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  tagText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});

export default MenuButton;
