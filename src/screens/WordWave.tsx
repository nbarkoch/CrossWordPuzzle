import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  FlatList,
  GestureResponderEvent,
  InteractionManager,
  LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated';
import LinearGradient from 'react-native-linear-gradient';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';

import NavigationBar from '~/components/NavigationBar';
import LoadingAnimation from '~/components/LoadingAnimation';
import WordWaveSelectionLine from '~/components/WordWaveSelectionLine';
import WordWaveWater from '~/components/WordWaveWater';
import WordWaveCountdown, {
  WORD_WAVE_COUNTDOWN_EXITING,
  WORD_WAVE_COUNTDOWN_STEPS,
} from '~/components/WordWaveCountdown';
import WordWaveRevealBurst, {
  RevealBurstItem,
} from '~/components/WordWaveRevealBurst';
import WordWaveHud from '~/components/WordWaveHud';
import WordWaveSelectionPreview from '~/components/WordWaveSelectionPreview';
import WordWaveScorePopup, {
  ScorePopupItem,
} from '~/components/WordWaveScorePopup';
import {RootStackParamList} from './Navigation';
import {
  applyWordWaveTimedRowDrop,
  applyWordWaveTimedSelectionFast,
  createWordWaveBoard,
  createWordWaveSunkRows,
  findWordWaveMoves,
  getMoveForPath,
  getWordFromPath,
  getWordWaveArcadeScore,
  getWordWaveMoveScore,
  getWordWaveSelectionPath,
  getWordWaveTimeBonus,
  isInsideBoard,
  pathContainsPosition,
  WORD_WAVE_MAX_BONUS_SECONDS_PER_WAVE,
  WORD_WAVE_SIZE,
  WordWaveBoard,
  WordWavePosition,
  WordWaveTile,
} from '~/utils/wordWave';
import {
  loadWordWaveBestScore,
  saveWordWaveBestScore,
} from '~/utils/gameStorage';
import {Banner} from '~/components/AdBanner';
import {useContentWidth} from '~/utils/safeLayout';
import {trackWordWaveEnd} from '~/utils/analytics';
import {
  playOnce,
  useSettingsStore,
  vibrateConfirm,
  vibrateHeavyClick,
} from '~/store/settingsStore';
import SettingsDialog from '~/components/dialogs/SettingsDialog';
import {
  setWordWaveMusicPlaying,
  stopWordWaveMusic,
} from '~/utils/wordWaveMusic';
import {
  BUBBLE_GOOD_SOUND,
  BUBBLE_MISS_SOUND,
  GO_SOUND,
  READY_SOUND,
  SET_SOUND,
  TIMES_UP_SOUND,
} from '~/sounds';

const cheat = false;

type WordWaveProps = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'WordWave'>;
};

// Each tile is drawn twice: its face underneath the selection line and its
// letter above it, so the line tints the tile without covering the letter.
type TileLayer = 'face' | 'letter';

type TileProps = {
  layer: TileLayer;
  tile: WordWaveTile;
  row: number;
  col: number;
  cellSize: number;
  selected: boolean;
  hidden: boolean;
  // Below the waterline: scenery only. The last sunk row fades out when a
  // drop pushes a new row under.
  sunk: boolean;
  spawnState?: WordWaveTileSpawnState;
  onSpawnConsumed: (tileId: string) => void;
};

type WordWaveTileSpawnState = {
  startPosition: WordWavePosition;
  delayMs: number;
};

type WordWaveFoundWord = {
  id: string;
  word: string;
  wave: number;
  score: number;
};

type WordWaveRunState = 'ready' | 'playing' | 'ended';

const WORD_WAVE_ROW_DROP_SECONDS = 10;
// Rows that have sunk under the water below the playable board.
const WORD_WAVE_SUNK_ROWS = 2;
const WORD_WAVE_VISIBLE_ROWS = WORD_WAVE_SIZE + WORD_WAVE_SUNK_ROWS;
const WORD_WAVE_TOTAL_WAVES = 10;
const tileSpringConfig = {
  mass: 0.35,
  damping: 14,
  stiffness: 120,
};
const TILE_SPAWN_COLUMN_DELAY_MS = 16;
const TILE_SPAWN_STACK_DELAY_MS = 42;
// Delay between each letter's reveal burst, ordered by its position in the word.
const TILE_REMOVE_STAGGER_MS = 20;
const WORD_WAVE_DROP_INPUT_GRACE_MS = 120;
// How long the "Shuffling..." overlay shows before a dead board is replaced.
const WORD_WAVE_RESHUFFLE_MS = 700;
const WORD_WAVE_PENDING_DROP_PENALTY = 2;
const BACKDROP_TOP = '#46199E';
const BACKDROP_COLORS = [
  BACKDROP_TOP,
  '#34208F',
  '#4529AE',
  '#4A30B8',
  '#2C2C98',
];
const BACKDROP_LOCATIONS = [0, 0.1, 0.42, 0.68, 1];
// Time per countdown step. Longer than the longest voice line ("Set", ~0.73s)
// so each word finishes with a short beat before the next one starts.
const COUNTDOWN_STEP_MS = 850;
// Combo chime: each extra word in the same wave plays the success bubble one
// note higher, climbing a major scale (do-re-mi-fa-sol). It rises at most 4
// times; later words stay on the top note. Resets when a new wave arrives.
const COMBO_SEMITONES = [0, 2, 4, 5, 7];
const getComboRate = (wordsThisWave: number) =>
  2 **
  (COMBO_SEMITONES[Math.min(wordsThisWave, COMBO_SEMITONES.length - 1)] / 12);
// One voice line per countdown step: Ready, Set, Go!
const COUNTDOWN_SOUNDS = [READY_SOUND, SET_SOUND, GO_SOUND];
const SUNK_TILE_EXITING = FadeOut.duration(400);
// Built once: a new transition object on every render makes Reanimated
// re-register the layout animation for each of the ~130 tile views.
const TILE_LAYOUT = LinearTransition.springify()
  .mass(tileSpringConfig.mass)
  .damping(tileSpringConfig.damping)
  .stiffness(tileSpringConfig.stiffness);
const WORD_CHIP_LAYOUT = LinearTransition.duration(300).easing(
  Easing.bezier(0.3, 0.0, 0.1, 1).factory(),
);
const WORD_CHIP_ENTERING = ZoomIn.duration(220);
const WORD_CHIP_EXITING = ZoomOut.duration(160);
const BOARD_LIFT = 14;

const getNewTileSpawnPositions = (
  previousBoard: WordWaveBoard,
  nextBoard: WordWaveBoard,
) => {
  const previousTileIds = new Set(
    previousBoard.flatMap(row => row.map(tile => tile.id)),
  );
  const newTilesByColumn = new Map<
    number,
    {tile: WordWaveTile; row: number; col: number}[]
  >();

  nextBoard.forEach((rowTiles, row) => {
    rowTiles.forEach((tile, col) => {
      if (previousTileIds.has(tile.id)) {
        return;
      }

      const columnTiles = newTilesByColumn.get(col) ?? [];
      columnTiles.push({tile, row, col});
      newTilesByColumn.set(col, columnTiles);
    });
  });

  const spawnPositions = new Map<string, WordWaveTileSpawnState>();

  newTilesByColumn.forEach(columnTiles => {
    const spawnDistance = columnTiles.length;

    columnTiles
      .sort((a, b) => a.row - b.row)
      .forEach(({tile, row, col}, index) => {
        const bottomToTopIndex = columnTiles.length - 1 - index;

        spawnPositions.set(tile.id, {
          startPosition: {
            row: row - spawnDistance,
            col,
          },
          delayMs:
            col * TILE_SPAWN_COLUMN_DELAY_MS +
            bottomToTopIndex * TILE_SPAWN_STACK_DELAY_MS,
        });
      });
  });

  return spawnPositions;
};

// Memoized: the screen re-renders on every timer tick and selection change,
// but only the tiles whose props changed need to.
const Tile = React.memo(function Tile({
  layer,
  tile,
  row,
  col,
  cellSize,
  selected,
  hidden,
  sunk,
  spawnState,
  onSpawnConsumed,
}: TileProps) {
  const startPosition = spawnState?.startPosition;
  const letterTranslateX = useSharedValue(0);
  const letterOpacity = useSharedValue(1);
  const selectionScale = useSharedValue(1);
  const letterAnimatedStyle = useAnimatedStyle(() => ({
    opacity: letterOpacity.value,
    transform: [{translateX: letterTranslateX.value}],
  }));
  const selectionAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{scale: selectionScale.value}],
  }));

  // A spawned tile falls in via a custom *entering* animation, and tiles that
  // shift cells (row drop / gravity) move via *layout* (LinearTransition).
  //
  // Why this and not a hand-driven shared value: Reanimated applies the
  // entering `initialValues` as the view's very first painted frame, so the
  // tile is never drawn at its resting cell before the fall begins — that's the
  // "see the cell for a moment before it mounts" flash, gone. And because both
  // run through the layout-animation pipeline (not the out-of-tree props path),
  // they don't hit the Fabric commit-pause race that used to strand tiles on a
  // new wave. Position itself is committed via left/top in the render below.
  const entering = useMemo(() => {
    if (!spawnState) {
      return undefined;
    }
    const fromY = (spawnState.startPosition.row - row) * cellSize;
    const delayMs = spawnState.delayMs;
    return () => {
      'worklet';
      return {
        initialValues: {opacity: 0, transform: [{translateY: fromY}]},
        animations: {
          opacity: withDelay(delayMs, withTiming(1, {duration: 150})),
          transform: [
            {translateY: withDelay(delayMs, withSpring(0, tileSpringConfig))},
          ],
        },
      };
    };
  }, [spawnState, row, cellSize]);

  useEffect(() => {
    selectionScale.value = withSpring(selected ? 1.05 : 1, {
      mass: 0.3,
      damping: 13,
      stiffness: 260,
    });
  }, [selected, selectionScale]);

  // The entering animation owns the fall now; this just lets the parent forget
  // the tile's spawn bookkeeping once it has settled.
  useEffect(() => {
    // Both layers share the spawn state; only one needs to release it.
    if (!spawnState || layer !== 'letter') {
      return;
    }
    const timer = setTimeout(
      () => onSpawnConsumed(tile.id),
      spawnState.delayMs + 450,
    );
    return () => clearTimeout(timer);
  }, [spawnState, onSpawnConsumed, tile.id, layer]);

  useEffect(() => {
    // Only tiles that spawn during play (they carry a spawn state and fall in
    // from above) slide their letter in. The initial board reveal and "Play
    // Again" have no spawn state, so show the letters immediately instead of
    // replaying a whole-board slide-in the moment the loading screen clears.
    if (!startPosition) {
      letterTranslateX.value = 0;
      letterOpacity.value = 1;
      return;
    }

    letterTranslateX.value = cellSize * 0.28;
    letterOpacity.value = 0;
    letterTranslateX.value = withSpring(0, {
      mass: 0.25,
      damping: 12,
      stiffness: 150,
    });
    letterOpacity.value = withTiming(1, {duration: 140});
  }, [cellSize, letterOpacity, letterTranslateX, startPosition, tile.letter]);

  return (
    <Animated.View
      entering={entering}
      exiting={sunk ? SUNK_TILE_EXITING : undefined}
      layout={TILE_LAYOUT}
      style={[
        styles.tileWrap,
        {
          left: col * cellSize,
          top: row * cellSize,
          width: cellSize,
          height: cellSize,
        },
      ]}
      pointerEvents="none">
      {layer === 'face' ? (
        <Animated.View
          style={[
            styles.tile,
            hidden && styles.tileHidden,
            selectionAnimatedStyle,
          ]}>
          <LinearGradient
            style={styles.tileFill}
            colors={['#F7EEFB', '#FBF6FD', '#F6EFFB']}
          />
        </Animated.View>
      ) : (
        <Animated.View
          style={[
            styles.tileLetterWrap,
            hidden && styles.tileHidden,
            selectionAnimatedStyle,
          ]}>
          <Animated.Text style={[styles.tileLetter, letterAnimatedStyle]}>
            {tile.letter}
          </Animated.Text>
        </Animated.View>
      )}
    </Animated.View>
  );
});

const WordWave: React.FC<WordWaveProps> = ({navigation}) => {
  // The playable board followed by the rows that sank under the water. Kept in
  // one state so a dropped row keeps its tile ids and glides under the surface.
  const [tiles, setTiles] = useState<WordWaveBoard>([]);
  const board = useMemo(() => tiles.slice(0, WORD_WAVE_SIZE), [tiles]);
  const [isBoardLoading, setIsBoardLoading] = useState(true);
  const [generationKey, setGenerationKey] = useState(0);
  const [selection, setSelection] = useState<WordWavePosition[]>([]);
  const [dropSecondsLeft, setDropSecondsLeft] = useState(
    WORD_WAVE_ROW_DROP_SECONDS,
  );
  const [runState, setRunState] = useState<WordWaveRunState>('ready');
  const [readyStepIndex, setReadyStepIndex] = useState(0);
  const [arcadeScore, setArcadeScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);
  const bestScoreRef = useRef(0);
  const [wordsFound, setWordsFound] = useState(0);
  const [currentWave, setCurrentWave] = useState(1);
  const [foundWords, setFoundWords] = useState<WordWaveFoundWord[]>([]);
  const [hintIndex, setHintIndex] = useState(0);
  const [isResolving, setIsResolving] = useState(false);
  // Maps the id of each tile in the word currently being revealed to its
  const [hiddenTileIds, setHiddenTileIds] = useState<Set<string>>(new Set());
  // Reveal bursts play on their own overlay layer so the board can refill while
  // each letter's burst finishes, staggered by its position in the word.
  const [revealBursts, setRevealBursts] = useState<RevealBurstItem[]>([]);
  const [scorePopups, setScorePopups] = useState<ScorePopupItem[]>([]);
  const [pendingRowDrop, setPendingRowDrop] = useState(false);
  const runStateRef = useRef<WordWaveRunState>('ready');
  const currentWaveRef = useRef(1);
  // Words found so far in the current wave; drives the combo chime's pitch.
  const waveComboRef = useRef(0);
  const isResolvingRef = useRef(false);
  // Seconds of time bonus already granted this wave (capped per wave).
  const waveBonusRef = useRef(0);
  // A board with no words left is swapped for a new one behind a short
  // "Shuffling..." overlay; the drop timer and touches hold meanwhile.
  const [isReshuffling, setIsReshuffling] = useState(false);
  const isReshufflingRef = useRef(false);
  const reshuffleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The drop timer holds while the settings dialog is open.
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const isSettingsOpenRef = useRef(false);
  const isDraggingRef = useRef(false);
  const pendingRowDropRef = useRef(false);
  const dropSecondsLeftRef = useRef(WORD_WAVE_ROW_DROP_SECONDS);
  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDropTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const selectionRef = useRef<WordWavePosition[]>([]);
  const startPositionRef = useRef<WordWavePosition | null>(null);
  // Board's top-left on the page, taken when the finger lands on it.
  const boardOriginRef = useRef({x: 0, y: 0});
  const newTileSpawnPositionsRef = useRef<Map<string, WordWaveTileSpawnState>>(
    new Map(),
  );
  const [, setSpawnVersion] = useState(0);
  const {height} = useWindowDimensions();
  const width = useContentWidth();
  // 44 = 22pt each side, so the frame (7pt outside the tiles) clears the
  // screen edge and sits inside the scoreboard's width.
  const boardSize = Math.min(width - 44, height * 0.52, 440);
  const cellSize = boardSize / WORD_WAVE_SIZE;
  // The sunk rows hang below the board without taking layout space, so the
  // words panel stays where it is; the water and the panel sit over them.
  const boardHeight = cellSize * WORD_WAVE_VISIBLE_ROWS;
  // The water is laid out against the whole content area: it spans the full
  // screen width and its still surface sits on the bottom edge of the last
  // playable row.
  const [contentLayout, setContentLayout] = useState({width: 0, height: 0});
  const [boardAreaY, setBoardAreaY] = useState(0);
  const [boardY, setBoardY] = useState(0);
  const waterSurfaceY = boardAreaY + boardY + boardSize;
  const handleContentLayout = useCallback((event: LayoutChangeEvent) => {
    const {width: layoutWidth, height: layoutHeight} = event.nativeEvent.layout;
    setContentLayout({width: layoutWidth, height: layoutHeight});
  }, []);
  const handleBoardAreaLayout = useCallback((event: LayoutChangeEvent) => {
    setBoardAreaY(event.nativeEvent.layout.y);
  }, []);
  const handleBoardLayout = useCallback((event: LayoutChangeEvent) => {
    setBoardY(event.nativeEvent.layout.y);
  }, []);
  // Building a board runs the scoring search dozens of times, which blocks the
  // JS thread long enough to make the screen feel frozen if it happens during
  // the navigation transition. Defer it until interactions settle and show a
  // loading spinner, mirroring the word search loading screen.
  useEffect(() => {
    let cancelled = false;

    setIsBoardLoading(true);

    const interaction = InteractionManager.runAfterInteractions(() => {
      if (cancelled) {
        return;
      }

      const nextBoard = createWordWaveBoard();

      if (cancelled) {
        return;
      }

      newTileSpawnPositionsRef.current = new Map();
      setTiles([...nextBoard, ...createWordWaveSunkRows(WORD_WAVE_SUNK_ROWS)]);
      setIsBoardLoading(false);
    });

    return () => {
      cancelled = true;
      interaction.cancel();
    };
  }, [generationKey]);

  const moves = useMemo(
    () => (board.length > 0 ? findWordWaveMoves(board) : []),
    [board],
  );
  // Every word found this game. A word may only be used once per game, so this
  // set gates hints, selection validity, and acceptance. Resets with foundWords
  // on "Play Again".
  const usedWords = useMemo(
    () => new Set(foundWords.map(item => item.word)),
    [foundWords],
  );
  // For callbacks that build boards: used words are never injected again.
  const usedWordsRef = useRef(usedWords);
  usedWordsRef.current = usedWords;
  const selectedWord = useMemo(
    () => getWordFromPath(board, selection),
    [board, selection],
  );
  const selectedMove = useMemo(
    () => getMoveForPath(board, selection),
    [board, selection],
  );
  const visibleWords = useMemo(() => {
    const seenWords = new Set<string>();

    return moves
      .filter(move => {
        if (move.word.length < 4 || move.word.length > 6) {
          return false;
        }

        // Skip words already used earlier this game and same-board duplicates.
        if (usedWords.has(move.word) || seenWords.has(move.word)) {
          return false;
        }

        seenWords.add(move.word);
        return true;
      })
      .sort(
        (a, b) =>
          getWordWaveMoveScore(b) - getWordWaveMoveScore(a) ||
          b.word.length - a.word.length ||
          a.word.localeCompare(b.word),
      )
      .slice(0, 12);
  }, [moves, usedWords]);
  const renderedTiles = useMemo(
    () =>
      tiles.flatMap((rowTiles, row) =>
        rowTiles.map((tile, col) => ({tile, row, col})),
      ),
    [tiles],
  );
  const renderTileLayer = (layer: TileLayer) =>
    renderedTiles.map(({tile, row, col}) => {
      const position = {row, col};
      const sunk = row >= WORD_WAVE_SIZE;
      const selected = !sunk && pathContainsPosition(selection, position);
      const hidden = hiddenTileIds.has(tile.id);

      return (
        <Tile
          key={`${tile.id}-${layer}`}
          layer={layer}
          tile={tile}
          row={row}
          col={col}
          cellSize={cellSize}
          selected={selected}
          hidden={hidden}
          sunk={sunk}
          spawnState={newTileSpawnPositionsRef.current.get(tile.id)}
          onSpawnConsumed={handleSpawnConsumed}
        />
      );
    });
  const wordsByWave = useMemo(
    () =>
      Array.from({length: WORD_WAVE_TOTAL_WAVES}, (_, index) => {
        const wave = index + 1;
        const words = foundWords.filter(item => item.wave === wave);

        return {
          wave,
          words,
          score: words.reduce((sum, item) => sum + item.score, 0),
        };
      }),
    [foundWords],
  );

  const endRun = useCallback(() => {
    runStateRef.current = 'ended';
    setRunState('ended');
    pendingRowDropRef.current = false;
    setPendingRowDrop(false);
    isDraggingRef.current = false;
    startPositionRef.current = null;
    selectionRef.current = [];
    setSelection([]);
  }, []);

  const resetRun = useCallback(() => {
    runStateRef.current = 'ready';
    currentWaveRef.current = 1;
    waveComboRef.current = 0;
    waveBonusRef.current = 0;
    if (reshuffleTimerRef.current) {
      clearTimeout(reshuffleTimerRef.current);
      reshuffleTimerRef.current = null;
    }
    isReshufflingRef.current = false;
    setIsReshuffling(false);
    pendingRowDropRef.current = false;
    isDraggingRef.current = false;
    isResolvingRef.current = false;
    dropSecondsLeftRef.current = WORD_WAVE_ROW_DROP_SECONDS;
    startPositionRef.current = null;
    selectionRef.current = [];
    newTileSpawnPositionsRef.current = new Map();

    // Rebuild the board off the interaction thread (see the generation effect)
    // so "Play Again" shows the loading spinner instead of freezing.
    setTiles([]);
    setIsBoardLoading(true);
    setGenerationKey(key => key + 1);
    setSelection([]);
    setDropSecondsLeft(WORD_WAVE_ROW_DROP_SECONDS);
    setRunState('ready');
    setReadyStepIndex(0);
    setArcadeScore(0);
    setWordsFound(0);
    setCurrentWave(1);
    setFoundWords([]);
    setHintIndex(0);
    setIsResolving(false);
    setHiddenTileIds(new Set());
    setRevealBursts([]);
    setScorePopups([]);
    setPendingRowDrop(false);
    setIsNewBest(false);
  }, []);

  // Load the persisted personal best once on mount.
  useEffect(() => {
    loadWordWaveBestScore().then(score => {
      bestScoreRef.current = score;
      setBestScore(score);
    });
  }, []);

  useEffect(() => {
    if (runState === 'ended') {
      trackWordWaveEnd();
      // The run-complete dialog opens with the time's up sound.
      playOnce(TIMES_UP_SOUND);
      vibrateHeavyClick();
    }
  }, [runState]);

  // Background music starts with the run (after "Go"), pauses while the
  // settings dialog holds the game, and stops when the run ends, restarts or
  // the screen closes. Backgrounding mutes it through the app-level volume.
  const isMusicEnabled = useSettingsStore(state => state.isMusicEnabled);
  useEffect(() => {
    if (runState !== 'playing') {
      stopWordWaveMusic();
      return;
    }
    setWordWaveMusicPlaying(isMusicEnabled && !isSettingsOpen);
  }, [runState, isMusicEnabled, isSettingsOpen]);
  useEffect(() => stopWordWaveMusic, []);

  // Voice each countdown step as it appears. Waits for the board, the same as
  // the countdown itself, so "Ready" isn't heard behind the loading spinner.
  useEffect(() => {
    if (runState !== 'ready' || isBoardLoading) {
      return;
    }
    const sound = COUNTDOWN_SOUNDS[readyStepIndex];
    if (sound) {
      playOnce(sound);
    }
  }, [readyStepIndex, runState, isBoardLoading]);

  // When a run ends, commit a new personal best if it was beaten.
  useEffect(() => {
    if (runState !== 'ended') {
      return;
    }

    if (arcadeScore > bestScoreRef.current) {
      bestScoreRef.current = arcadeScore;
      setBestScore(arcadeScore);
      setIsNewBest(true);
      saveWordWaveBestScore(arcadeScore);
    } else {
      setIsNewBest(false);
    }
  }, [runState, arcadeScore]);

  const applyPendingRowDrop = useCallback(() => {
    if (pendingDropTimerRef.current) {
      clearTimeout(pendingDropTimerRef.current);
      pendingDropTimerRef.current = null;
    }

    if (currentWaveRef.current >= WORD_WAVE_TOTAL_WAVES) {
      endRun();
      return;
    }

    pendingRowDropRef.current = false;
    setPendingRowDrop(false);
    dropSecondsLeftRef.current = WORD_WAVE_ROW_DROP_SECONDS;
    setDropSecondsLeft(WORD_WAVE_ROW_DROP_SECONDS);
    setHiddenTileIds(new Set());
    setTiles(currentTiles => {
      const currentBoard = currentTiles.slice(0, WORD_WAVE_SIZE);
      const nextBoard = applyWordWaveTimedRowDrop(
        currentBoard,
        usedWordsRef.current,
      );
      newTileSpawnPositionsRef.current = getNewTileSpawnPositions(
        currentBoard,
        nextBoard,
      );
      // The row pushed off the bottom sinks; the deepest sunk row is dropped.
      return [
        ...nextBoard,
        ...currentTiles.slice(
          WORD_WAVE_SIZE - 1,
          WORD_WAVE_SIZE - 1 + WORD_WAVE_SUNK_ROWS,
        ),
      ];
    });
    currentWaveRef.current += 1;
    waveComboRef.current = 0;
    waveBonusRef.current = 0;
    setCurrentWave(currentWaveRef.current);
  }, [endRun]);

  const armPendingRowDrop = useCallback(() => {
    if (pendingRowDropRef.current) {
      return;
    }

    pendingRowDropRef.current = true;
    setPendingRowDrop(true);
    dropSecondsLeftRef.current = 0;
    setDropSecondsLeft(0);
  }, []);

  const applyPendingRowDropAfterInputGrace = useCallback(() => {
    if (pendingDropTimerRef.current) {
      clearTimeout(pendingDropTimerRef.current);
    }

    pendingDropTimerRef.current = setTimeout(() => {
      pendingDropTimerRef.current = null;

      if (
        pendingRowDropRef.current &&
        !isDraggingRef.current &&
        !isResolvingRef.current
      ) {
        applyPendingRowDrop();
      }
    }, WORD_WAVE_DROP_INPUT_GRACE_MS);
  }, [applyPendingRowDrop]);

  useEffect(() => {
    isResolvingRef.current = isResolving;
  }, [isResolving]);

  useEffect(() => {
    runStateRef.current = runState;
  }, [runState]);

  useEffect(() => {
    currentWaveRef.current = currentWave;
  }, [currentWave]);

  useEffect(() => {
    if (runState !== 'ready' || isBoardLoading) {
      return;
    }

    const readyTimer = setInterval(() => {
      setReadyStepIndex(index => {
        if (index >= WORD_WAVE_COUNTDOWN_STEPS - 1) {
          clearInterval(readyTimer);
          runStateRef.current = 'playing';
          setRunState('playing');
          return index;
        }

        return index + 1;
      });
    }, COUNTDOWN_STEP_MS);

    return () => {
      clearInterval(readyTimer);
    };
  }, [runState, isBoardLoading]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        runStateRef.current !== 'playing' ||
        isResolvingRef.current ||
        isReshufflingRef.current ||
        isSettingsOpenRef.current
      ) {
        return;
      }

      if (pendingRowDropRef.current) {
        if (isDraggingRef.current) {
          setArcadeScore(score =>
            Math.max(0, score - WORD_WAVE_PENDING_DROP_PENALTY),
          );
          return;
        }

        applyPendingRowDrop();
        return;
      }

      const nextSeconds = dropSecondsLeftRef.current - 1;

      if (nextSeconds > 0) {
        dropSecondsLeftRef.current = nextSeconds;
        setDropSecondsLeft(nextSeconds);
        return;
      }

      if (isDraggingRef.current) {
        armPendingRowDrop();
        return;
      }

      armPendingRowDrop();
      applyPendingRowDropAfterInputGrace();
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [
    applyPendingRowDrop,
    applyPendingRowDropAfterInputGrace,
    armPendingRowDrop,
  ]);

  useEffect(
    () => () => {
      if (resolveTimerRef.current) {
        clearTimeout(resolveTimerRef.current);
      }
      if (pendingDropTimerRef.current) {
        clearTimeout(pendingDropTimerRef.current);
      }
      if (reshuffleTimerRef.current) {
        clearTimeout(reshuffleTimerRef.current);
      }
    },
    [],
  );

  // Safety net: the engine keeps the board supplied, but if a board ever runs
  // out of fresh words, show "Shuffling..." and replace the whole board with a
  // new one (built without the words already used) so play never stalls.
  useEffect(() => {
    if (
      runState !== 'playing' ||
      isBoardLoading ||
      isResolving ||
      isReshufflingRef.current ||
      board.length === 0 ||
      visibleWords.length > 0
    ) {
      return;
    }

    isReshufflingRef.current = true;
    setIsReshuffling(true);
    isDraggingRef.current = false;
    startPositionRef.current = null;
    selectionRef.current = [];
    setSelection([]);

    reshuffleTimerRef.current = setTimeout(() => {
      reshuffleTimerRef.current = null;
      setTiles(currentTiles => {
        const currentBoard = currentTiles.slice(0, WORD_WAVE_SIZE);
        const nextBoard = createWordWaveBoard(usedWordsRef.current);

        newTileSpawnPositionsRef.current = getNewTileSpawnPositions(
          currentBoard,
          nextBoard,
        );

        return [...nextBoard, ...currentTiles.slice(WORD_WAVE_SIZE)];
      });
      isReshufflingRef.current = false;
      setIsReshuffling(false);
    }, WORD_WAVE_RESHUFFLE_MS);
  }, [board, isBoardLoading, isResolving, runState, visibleWords]);

  const resolveWordSelection = () => {
    const move = getMoveForPath(board, selectionRef.current);

    if (
      !move ||
      isResolving ||
      runStateRef.current !== 'playing' ||
      usedWords.has(move.word)
    ) {
      return;
    }

    isResolvingRef.current = true;
    setIsResolving(true);
    playOnce(BUBBLE_GOOD_SOUND, {rate: getComboRate(waveComboRef.current)});
    waveComboRef.current += 1;
    vibrateConfirm();

    // Time bonus: longer words buy more time before the next row drops. Capped
    // per wave and by the full clock, so the run still always moves on. Once
    // the drop is already due, a find no longer pushes it back.
    const bonusSeconds = pendingRowDropRef.current
      ? 0
      : Math.max(
          0,
          Math.min(
            getWordWaveTimeBonus(move.word.length),
            WORD_WAVE_MAX_BONUS_SECONDS_PER_WAVE - waveBonusRef.current,
            WORD_WAVE_ROW_DROP_SECONDS - dropSecondsLeftRef.current,
          ),
        );

    if (bonusSeconds > 0) {
      waveBonusRef.current += bonusSeconds;
      dropSecondsLeftRef.current += bonusSeconds;
      setDropSecondsLeft(dropSecondsLeftRef.current);
    }

    // Fire a staggered reveal burst over each letter, in word order. These play
    // on an independent overlay layer, so the board can refill right away
    // instead of waiting for the animation to finish.
    const revealStamp = Date.now();
    setRevealBursts(prev => [
      ...prev,
      ...move.path.map((position, index) => ({
        key: `${board[position.row][position.col].id}:${revealStamp}`,
        row: position.row,
        col: position.col,
        delay: index * TILE_REMOVE_STAGGER_MS,
      })),
    ]);
    const centre = move.path.reduce(
      (sum, position) => ({
        x: sum.x + (position.col + 0.5) * cellSize,
        y: sum.y + (position.row + 0.5) * cellSize,
      }),
      {x: 0, y: 0},
    );
    setScorePopups(prev => [
      ...prev,
      {
        key: `popup:${revealStamp}`,
        x: centre.x / move.path.length,
        y: centre.y / move.path.length,
        points: getWordWaveArcadeScore(move.word.length),
        wordLength: move.word.length,
        bonusSeconds,
      },
    ]);
    setHiddenTileIds(
      new Set(move.path.map(position => board[position.row][position.col].id)),
    );
    startPositionRef.current = null;
    selectionRef.current = [];
    setSelection([]);

    requestAnimationFrame(() => {
      resolveTimerRef.current = setTimeout(() => {
        const excludeWords = new Set(usedWordsRef.current);

        excludeWords.add(move.word);

        const wordResult = applyWordWaveTimedSelectionFast(
          board,
          move.path,
          move.word.length,
          excludeWords,
        );

        newTileSpawnPositionsRef.current = getNewTileSpawnPositions(
          board,
          wordResult.board,
        );
        setTiles(currentTiles => [
          ...wordResult.board,
          ...currentTiles.slice(WORD_WAVE_SIZE),
        ]);
        setHiddenTileIds(new Set());
        setArcadeScore(score => score + wordResult.arcadeScore);
        setWordsFound(count => count + 1);
        setHintIndex(0);
        setFoundWords(words => [
          ...words,
          {
            id: `${Date.now()}:${move.word}:${words.length}`,
            word: move.word,
            wave: currentWaveRef.current,
            score: wordResult.arcadeScore,
          },
        ]);
        isResolvingRef.current = false;
        setIsResolving(false);

        if (pendingRowDropRef.current) {
          requestAnimationFrame(applyPendingRowDrop);
        }
      }, 16);
    });
  };

  const setSelectionPath = (path: WordWavePosition[]) => {
    selectionRef.current = path;
    setSelection(path);
  };

  const getPositionFromTouch = (event: GestureResponderEvent) => {
    // Not locationX/Y: on Android they follow the view under the finger.
    const {pageX, pageY} = event.nativeEvent;
    const row = Math.floor((pageY - boardOriginRef.current.y) / cellSize);
    const col = Math.floor((pageX - boardOriginRef.current.x) / cellSize);

    return {row, col};
  };

  const handleBoardTouch = (event: GestureResponderEvent) => {
    if (isResolving || runStateRef.current !== 'playing') {
      return;
    }

    const position = getPositionFromTouch(event);
    const startPosition = startPositionRef.current;

    if (!startPosition) {
      return;
    }

    // Move events fire many times a second; only re-render when the finger
    // has reached a different cell and the path actually changed.
    const nextPath = getWordWaveSelectionPath(startPosition, position);
    const currentPath = selectionRef.current;
    const unchanged =
      nextPath.length === currentPath.length &&
      nextPath.every(
        (cell, index) =>
          cell.row === currentPath[index].row &&
          cell.col === currentPath[index].col,
      );

    if (!unchanged) {
      setSelectionPath(nextPath);
    }
  };

  const handleSelectionRelease = () => {
    isDraggingRef.current = false;

    if (isResolving || runStateRef.current !== 'playing') {
      return;
    }

    const move = getMoveForPath(board, selectionRef.current);

    if (move && !isResolving && !usedWords.has(move.word)) {
      resolveWordSelection();
    } else {
      // Letting go of a real drag that isn't an acceptable word. A plain tap
      // (a single letter) stays silent.
      if (selectionRef.current.length > 1) {
        playOnce(BUBBLE_MISS_SOUND);
      }
      startPositionRef.current = null;
      selectionRef.current = [];
      setSelection([]);

      if (pendingRowDropRef.current) {
        applyPendingRowDrop();
      }
    }
  };

  const handleSpawnConsumed = useCallback((tileId: string) => {
    if (!newTileSpawnPositionsRef.current.has(tileId)) {
      return;
    }

    const nextSpawnPositions = new Map(newTileSpawnPositionsRef.current);
    nextSpawnPositions.delete(tileId);
    newTileSpawnPositionsRef.current = nextSpawnPositions;
    setSpawnVersion(version => version + 1);
  }, []);

  const handleBurstDone = useCallback((key: string) => {
    setRevealBursts(prev => prev.filter(burst => burst.key !== key));
  }, []);

  const handlePopupDone = useCallback((key: string) => {
    setScorePopups(prev => prev.filter(popup => popup.key !== key));
  }, []);

  const highlightMove = (path: WordWavePosition[]) => {
    setSelectionPath(path);
  };

  const highlightNextMove = () => {
    const nextMove = visibleWords[hintIndex % visibleWords.length];

    if (!nextMove) {
      setSelectionPath([]);
      return;
    }

    setSelectionPath(nextMove.path);
    setHintIndex(index => index + 1);
  };

  const openSettings = useCallback(() => {
    isSettingsOpenRef.current = true;
    setIsSettingsOpen(true);
  }, []);
  const closeSettings = useCallback(() => {
    isSettingsOpenRef.current = false;
    setIsSettingsOpen(false);
  }, []);

  const hasWord = selectedWord.length > 0;
  // A move that forms an already-used word is not acceptable — treat it as
  // invalid so the selection line reflects it and release rejects it.
  const isSelectionValid =
    Boolean(selectedMove) && !usedWords.has(selectedWord);
  const isSelectionUsed = Boolean(selectedMove) && usedWords.has(selectedWord);

  return (
    <View style={styles.container}>
      <NavigationBar
        title="Word Wave"
        onBack={() => navigation.goBack()}
        onSettings={openSettings}
      />
      <LinearGradient
        // Deep indigo-violet throughout: darkest behind the scoreboard,
        // a touch brighter around the board, cooling to blue under the water.
        colors={BACKDROP_COLORS}
        locations={BACKDROP_LOCATIONS}
        onLayout={handleContentLayout}
        style={styles.content}>
        <WordWaveHud
          secondsLeft={dropSecondsLeft}
          totalSeconds={WORD_WAVE_ROW_DROP_SECONDS}
          dropPending={pendingRowDrop}
          running={runState === 'playing'}
          score={arcadeScore}
          wave={currentWave}
          totalWaves={WORD_WAVE_TOTAL_WAVES}
        />

        <View style={styles.boardArea} onLayout={handleBoardAreaLayout}>
          <View style={styles.selectionPreviewSlot} pointerEvents="none">
            <View style={styles.selectionPreviewArea}>
              {hasWord && (
                <WordWaveSelectionPreview
                  word={selectedWord}
                  valid={isSelectionValid}
                  used={isSelectionUsed}
                  points={getWordWaveArcadeScore(selectedWord.length)}
                  maxWidth={boardSize}
                />
              )}
            </View>
          </View>
          <View
            onLayout={handleBoardLayout}
            style={[
              styles.boardShadowContainer,
              {width: boardSize, height: boardSize},
            ]}>
            <View style={[styles.gridFrame, {height: boardHeight + 14}]} />
            <View
              style={[styles.gridContainer, {height: boardHeight}]}
              pointerEvents="none">
              {renderTileLayer('face')}
              {/* Between the faces and the letters: tints tiles, not letters. */}
              <WordWaveSelectionLine
                selection={selection}
                cellSize={cellSize}
                valid={isSelectionValid}
              />
              {renderTileLayer('letter')}
            </View>
            {/* Only the playable rows take touches; the sunk rows sit below. */}
            <View
              onStartShouldSetResponder={event => {
                const {pageX, pageY, locationX, locationY} = event.nativeEvent;
                boardOriginRef.current = {
                  x: pageX - locationX,
                  y: pageY - locationY,
                };

                if (
                  isResolvingRef.current ||
                  isReshufflingRef.current ||
                  runStateRef.current !== 'playing'
                ) {
                  return false;
                }

                isDraggingRef.current = true;
                return true;
              }}
              onMoveShouldSetResponder={() => true}
              onTouchStart={() => {
                if (
                  !isResolvingRef.current &&
                  !isReshufflingRef.current &&
                  runStateRef.current === 'playing'
                ) {
                  isDraggingRef.current = true;
                }
              }}
              onResponderGrant={event => {
                if (isResolving || runStateRef.current !== 'playing') {
                  return;
                }

                // A word starts only on the board.
                const touched = getPositionFromTouch(event);
                const position = isInsideBoard(touched) ? touched : null;

                isDraggingRef.current = Boolean(position);
                startPositionRef.current = position;
                setSelectionPath(position ? [position] : []);
              }}
              onResponderMove={handleBoardTouch}
              onResponderRelease={handleSelectionRelease}
              onResponderTerminate={handleSelectionRelease}
              style={[
                styles.touchLayer,
                {width: boardSize, height: boardSize},
              ]}>
              {revealBursts.map(burst => (
                <WordWaveRevealBurst
                  key={burst.key}
                  item={burst}
                  cellSize={cellSize}
                  onDone={handleBurstDone}
                />
              ))}
              {scorePopups.map(popup => (
                <WordWaveScorePopup
                  key={popup.key}
                  item={popup}
                  cellSize={cellSize}
                  boardWidth={boardSize}
                  onDone={handlePopupDone}
                />
              ))}
            </View>
            {(isBoardLoading || isReshuffling) && (
              <View
                style={[styles.boardLoadingOverlay, {height: boardSize}]}
                pointerEvents="none">
                <LoadingAnimation
                  label={isReshuffling ? 'Shuffling...' : undefined}
                />
              </View>
            )}
          </View>
        </View>

        {contentLayout.height > 0 && (
          <WordWaveWater
            surfaceY={waterSurfaceY}
            width={contentLayout.width}
            depth={contentLayout.height - waterSurfaceY}
            cellSize={cellSize}
          />
        )}

        <View style={styles.wordsPanel}>
          <View style={styles.wordsHeader}>
            <Text style={styles.panelLabel}>Words To Reveal</Text>
            {cheat && (
              <Pressable
                disabled={visibleWords.length === 0}
                onPress={highlightNextMove}
                style={({pressed}) => [
                  styles.hintButton,
                  visibleWords.length === 0 && styles.hintButtonDisabled,
                  pressed && styles.clearButtonPressed,
                ]}>
                <Text style={styles.hintButtonText}>Highlight</Text>
              </Pressable>
            )}
          </View>
          <ScrollView
            contentContainerStyle={styles.wordsWrap}
            showsVerticalScrollIndicator={false}>
            {visibleWords.length === 0 ? (
              <Text style={styles.wordsEmpty}>No words available</Text>
            ) : (
              visibleWords.map(move => (
                <Animated.View
                  key={move.word}
                  layout={WORD_CHIP_LAYOUT}
                  entering={WORD_CHIP_ENTERING}
                  exiting={WORD_CHIP_EXITING}>
                  <Pressable
                    onPress={() => highlightMove(move.path)}
                    disabled={!cheat}
                    style={({pressed}) => [
                      styles.wordChip,
                      selectedWord === move.word && styles.wordChipSelected,
                      pressed && styles.wordChipPressed,
                    ]}>
                    <Text style={styles.wordChipText}>{move.word}</Text>
                  </Pressable>
                </Animated.View>
              ))
            )}
          </ScrollView>
        </View>
        {runState === 'ready' && !isBoardLoading && (
          <>
            <Animated.View
              pointerEvents="none"
              entering={FadeIn}
              exiting={FadeOut}
              style={styles.readyOverlay}
            />
            <Animated.View
              pointerEvents="none"
              exiting={WORD_WAVE_COUNTDOWN_EXITING}
              style={styles.readyGrid}>
              <WordWaveCountdown stepIndex={readyStepIndex} />
            </Animated.View>
          </>
        )}
      </LinearGradient>

      <Modal
        visible={runState === 'ended'}
        transparent
        animationType="fade"
        onRequestClose={resetRun}>
        <View style={styles.summaryBackdrop}>
          <Animated.View
            entering={ZoomIn.springify().damping(14).stiffness(160).mass(0.7)}
            style={styles.summaryDialog}>
            <Text style={styles.summaryTitle}>Run Complete</Text>
            {isNewBest && (
              <Text style={styles.summaryNewBest}>🎉 New Best Score!</Text>
            )}
            <View style={styles.summaryStatsRow}>
              <View style={styles.summaryStat}>
                <Text style={styles.summaryValue}>{arcadeScore}</Text>
                <Text style={styles.summaryLabel}>Score</Text>
              </View>
              <View style={styles.summaryStat}>
                <Text
                  style={[
                    styles.summaryValue,
                    isNewBest && styles.summaryValueHighlight,
                  ]}>
                  {bestScore}
                </Text>
                <Text style={styles.summaryLabel}>Best</Text>
              </View>
              <View style={styles.summaryStat}>
                <Text style={styles.summaryValue}>{wordsFound}</Text>
                <Text style={styles.summaryLabel}>Words</Text>
              </View>
            </View>
            <FlatList
              data={wordsByWave}
              keyExtractor={item => `wave-${item.wave}`}
              style={styles.summaryList}
              contentContainerStyle={styles.summaryListContent}
              renderItem={({item}) => (
                <View style={styles.waveSummaryRow}>
                  <View style={styles.waveSummaryHeader}>
                    <Text style={styles.waveSummaryTitle}>
                      Wave {item.wave}
                    </Text>
                    <Text style={styles.waveSummaryScore}>{item.score}</Text>
                  </View>
                  <Text style={styles.waveSummaryWords}>
                    {item.words.length > 0
                      ? item.words.map(word => word.word).join(', ')
                      : '-'}
                  </Text>
                </View>
              )}
            />
            <View style={styles.summaryActions}>
              <Pressable
                onPress={resetRun}
                style={({pressed}) => [
                  styles.summaryButton,
                  pressed && styles.clearButtonPressed,
                ]}>
                <Text style={styles.summaryButtonText}>Play Again</Text>
              </Pressable>
              <Pressable
                onPress={() => navigation.goBack()}
                style={({pressed}) => [
                  styles.summaryButton,
                  styles.summaryButtonSecondary,
                  pressed && styles.clearButtonPressed,
                ]}>
                <Text style={styles.summaryButtonText}>Home</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </Modal>

      <SettingsDialog visible={isSettingsOpen} onClose={closeSettings} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKDROP_TOP,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingTop: 10,
    paddingBottom: 14,
  },
  selectionPreviewSlot: {
    height: 60,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    marginTop: -8,
  },
  // The free strip between the scoreboard and the board frame (the board is
  // lifted into the bottom of the slot).
  selectionPreviewArea: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
    height: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardArea: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardShadowContainer: {
    position: 'relative',
    // Lifted into the word preview slot's spare room so more deep water sits
    // behind the words panel; the panel adds the same back to stay in place.
    marginTop: -BOARD_LIFT,
  },
  // Heights are set inline: both reach down over the sunk rows.
  gridFrame: {
    position: 'absolute',
    top: -7,
    left: -7,
    right: -7,
    backgroundColor: '#DECCF8',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: '#B99DEF',
    shadowColor: '#2D126D',
    shadowOpacity: 0.3,
    shadowOffset: {width: 0, height: 6},
    shadowRadius: 10,
    elevation: 8,
  },
  gridContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
    borderRadius: 21,
    borderWidth: 1,
    backgroundColor: '#d4c4ea',
    borderColor: '#cdb8eb',
    shadowColor: '#410747',
    shadowOpacity: 0.3,
    shadowOffset: {width: 0, height: 6},
    shadowRadius: 10,
    elevation: 5,
  },
  touchLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  boardLoadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    borderRadius: 21,
    overflow: 'hidden',
  },
  tileWrap: {
    position: 'absolute',
    padding: 1.5,
  },
  tile: {
    flex: 1,
    borderRadius: 5,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7F1F9',
    borderTopWidth: 2,
    borderBottomWidth: 1,
    borderTopColor: '#FBF8FE',
    borderBottomColor: '#EEE3F9',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderLeftColor: '#FBF8FE',
    borderRightColor: '#EEE3F9',
  },
  tileFill: {
    ...StyleSheet.absoluteFill,
  },
  // Same box as the tile face (borders included) so the letter stays centred
  // exactly where it was when it lived inside the face.
  tileLetterWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 2,
    borderBottomWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'transparent',
  },
  tileHidden: {
    opacity: 0,
  },
  tileLetter: {
    color: '#3a1e74',
    fontSize: 28,
    fontWeight: '800',
  },
  clearButtonPressed: {
    opacity: 0.86,
    transform: [{scale: 0.98}],
  },
  wordsPanel: {
    width: '100%',
    maxWidth: 440,
    flex: 1,
    minHeight: 96,
    padding: 12,
    borderBottomWidth: 1,
    borderColor: 'white',
    marginBottom: Banner.height - 5,
  },
  wordsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  panelLabel: {
    color: '#fcfcfc',
    fontSize: 13,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  hintButton: {
    borderRadius: 14,
    backgroundColor: '#A44DF6',
    borderWidth: 2,
    borderColor: '#B96EFA',
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  hintButtonDisabled: {
    opacity: 0.35,
  },
  hintButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  wordsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 12,
    paddingBottom: 4,
  },
  wordsEmpty: {
    color: '#DDF4FF',
    fontSize: 13,
    fontWeight: '700',
    paddingTop: 12,
  },
  wordChip: {
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  wordChipSelected: {
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  wordChipPressed: {
    opacity: 0.85,
    transform: [{scale: 0.97}],
  },
  wordChipText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  readyOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(58,30,116,0.2)',
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  readyGrid: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    bottom: 100 + Banner.height,
  },
  summaryBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(32,12,74,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  summaryDialog: {
    width: '100%',
    maxWidth: 390,
    maxHeight: '82%',
    borderRadius: 28,
    backgroundColor: '#F8F1FF',
    padding: 16,
  },
  summaryTitle: {
    color: '#3a1e74',
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  summaryNewBest: {
    color: '#C026D3',
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  summaryValueHighlight: {
    color: '#C026D3',
  },
  summaryStatsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  summaryStat: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: '#E9DAFB',
    paddingVertical: 10,
    alignItems: 'center',
  },
  summaryValue: {
    color: '#3a1e74',
    fontSize: 22,
    fontWeight: '900',
  },
  summaryLabel: {
    color: '#6A4AA4',
    fontSize: 11,
    fontWeight: '900',
    marginTop: 2,
    textTransform: 'uppercase',
  },
  summaryList: {
    marginTop: 12,
  },
  summaryListContent: {
    gap: 8,
    paddingBottom: 2,
  },
  waveSummaryRow: {
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    padding: 10,
  },
  waveSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waveSummaryTitle: {
    color: '#3a1e74',
    fontSize: 13,
    fontWeight: '900',
  },
  waveSummaryScore: {
    color: '#6F54FB',
    fontSize: 13,
    fontWeight: '900',
  },
  waveSummaryWords: {
    color: '#543B82',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
  },
  summaryActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  summaryButton: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: '#6F54FB',
    borderBottomWidth: 4,
    borderBottomColor: '#4630C4',
    paddingVertical: 12,
    alignItems: 'center',
  },
  summaryButtonSecondary: {
    backgroundColor: '#9D7ED7',
    borderBottomColor: '#7457AE',
  },
  summaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
});

export default WordWave;
