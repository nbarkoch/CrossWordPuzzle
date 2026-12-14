import {
  WORD_WAVE_COMMON_WORDS,
  WORD_WAVE_CORE_WORD_COUNT,
  WORD_WAVE_WORDS,
} from '~/data/wordWaveWords';

export const WORD_WAVE_SIZE = 7;
export const WORD_WAVE_MIN_WORD_LENGTH = 3;
const WORD_WAVE_PLANNED_MIN_WORD_LENGTH = 4;
const WORD_WAVE_PLAYABLE_MIN_WORD_LENGTH = 4;
const WORD_WAVE_PLAYABLE_MAX_WORD_LENGTH = 6;
// The findable words should touch at least this many of the 9 board zones
// (3x3), so they are spread out rather than clustered in one place.
const WORD_WAVE_MIN_SPREAD_AFTER_REFILL = 6;
// Upper bound on how many times a single word-clear rerolls the cheap fast
// refill looking for a healthier board. Kept small so even the worst beat stays
// frame-affordable — we never fall back to the heavy deep refill inline.
const WORD_WAVE_FAST_REFILL_MAX_TRIES = 24;
// When the hidden placements leave fewer than WORD_WAVE_RESCUE_BELOW_WORDS
// words after this many rolls (or fewer than 3 at any point), the refill may
// also use rescue placements, which can hand out an easier word in the gap.
const WORD_WAVE_RESCUE_AFTER_TRIES = 10;
const WORD_WAVE_RESCUE_BELOW_WORDS = 5;
const WORD_WAVE_HUNGRY_EXTRA_TRIES = 16;
// Word supply: after every refill / row drop the board should offer at least
// this many fresh (not yet used) 4-6 letter words, and a brand-new board this
// many. Plenty of words hidden at once keeps the search relaxed: wherever the
// player looks there is something to find.
const WORD_WAVE_TARGET_AVAILABLE_WORDS = 10;
const WORD_WAVE_TARGET_INITIAL_WORDS = 14;
// How many recently injected words are kept out of the next injections, so the
// same handful of words doesn't keep coming back.
const WORD_WAVE_RECENT_WORD_MEMORY = 60;
// Extra seconds on the wave clock per found word, by length, and the most a
// single wave can be extended (so every run still ends).
const WORD_WAVE_TIME_BONUS_BY_LENGTH: Record<number, number> = {
  4: 1,
  5: 2,
  6: 3,
  7: 4,
};
export const WORD_WAVE_MAX_BONUS_SECONDS_PER_WAVE = 6;

export type WordWaveTile = {
  id: string;
  letter: string;
};

export type WordWaveBoard = WordWaveTile[][];

export type WordWavePosition = {
  row: number;
  col: number;
};

export type WordWaveMove = {
  word: string;
  path: WordWavePosition[];
  direction: WordWaveDirection;
};

export type WordWaveRefillResult = {
  board: WordWaveBoard;
  moves: WordWaveMove[];
  attempts: number;
  injectedWord?: string;
  repairedCount?: number;
};

export type WordWaveTimedPlayerLevel = 'bad' | 'medium' | 'good';

export type WordWaveTimedWordResult = {
  board: WordWaveBoard;
  repairedCount: number;
  pressureScore: number;
  arcadeScore: number;
};

export type WordWaveTimedSelectionResult = WordWaveTimedWordResult & {
  refillAttempts: number;
};

type BoardSlot = WordWaveTile | null;
type BoardSlots = BoardSlot[][];
type WordWaveScoreContext = {
  freshPositions?: Set<string>;
  removedRows?: Set<number>;
  removedCols?: Set<number>;
};
type ScoredWordWaveCandidate = {
  board: WordWaveBoard;
  quality: ReturnType<typeof scoreWordWaveBoard>;
};
type WordWaveInjectionOption = {
  word: string;
  path: WordWavePosition[];
  score: number;
};
export type WordWaveDirection = {
  dx: number;
  dy: number;
};

const WORD_WAVE_DIRECTIONS: WordWaveDirection[] = [
  {dx: 0, dy: -1},
  {dx: 1, dy: -1},
  {dx: 1, dy: 0},
  {dx: 1, dy: 1},
  {dx: 0, dy: 1},
  {dx: -1, dy: 1},
  {dx: -1, dy: 0},
  {dx: -1, dy: -1},
];

const normalizeWord = (word: string) => word.replace(/[^a-z]/gi, '').toUpperCase();

const toWordBank = (words: string[]) =>
  Array.from(
    new Set(
      words.map(normalizeWord).filter(
        word =>
          word.length >= WORD_WAVE_MIN_WORD_LENGTH &&
          word.length <= WORD_WAVE_SIZE,
      ),
    ),
  );

const WORD_WAVE_AWKWARD_WORDS = new Set([
  'ABBA',
  'AGAS',
  'GAGA',
  'HAGS',
  'JEFE',
  'JEFES',
  'SAES',
  'SHAG',
  'SHAGS',
  'TATE',
  'THANE',
]);

const isPlayableWordWaveWord = (word: string) =>
  word.length >= WORD_WAVE_PLAYABLE_MIN_WORD_LENGTH &&
  word.length <= WORD_WAVE_PLAYABLE_MAX_WORD_LENGTH &&
  !WORD_WAVE_AWKWARD_WORDS.has(word);

// Two tiers. The puzzle THINKS in well-known 4-6 letter words (WORD_BANK drives
// seeding, injection, hints and the word-supply guarantee), so everything it
// shows is a word players know. It ACCEPTS any real 3-7 letter dictionary word
// the player finds (VALIDATION_WORDS), so a legitimate find is never rejected.
// 3-letter words are a bonus the player may take; the generator never aims for
// them.
//
// WORD_WAVE_COMMON_WORDS is ordered most familiar first, so a word's index in
// WORD_BANK is its familiarity rank (0 = most familiar).
const CORE_WORDS = new Set(
  toWordBank(WORD_WAVE_COMMON_WORDS.slice(0, WORD_WAVE_CORE_WORD_COUNT)),
);
const WORD_BANK = toWordBank(WORD_WAVE_COMMON_WORDS).filter(
  isPlayableWordWaveWord,
);
const WORD_RANK = new Map(WORD_BANK.map((word, index) => [word, index]));
const CORE_BANK = WORD_BANK.filter(word => CORE_WORDS.has(word));
const VALIDATION_WORDS = new Set([
  ...WORD_BANK,
  ...toWordBank(WORD_WAVE_WORDS).filter(
    word =>
      word.length >= WORD_WAVE_MIN_WORD_LENGTH &&
      !WORD_WAVE_AWKWARD_WORDS.has(word),
  ),
]);

// A new word is "obvious" (handed out in the just-emptied cells) when at least
// half its letters are freshly dropped tiles. Two or more fresh tiles in one
// straight word always run along the gap (down the cleared column, or across
// the new top row), so short words may use one fresh tile and only 5-6 letter
// words may use two.
const isObviousFreshShare = (freshCells: number, length: number) =>
  freshCells >= 2 && freshCells * 2 >= length;

// 0..1, 1 = most familiar. Core words always score above the rest.
const getWordFamiliarity = (word: string) => {
  const rank = WORD_RANK.get(word);

  if (rank === undefined) {
    return 0;
  }

  return CORE_WORDS.has(word)
    ? 0.5 + 0.5 * (1 - rank / CORE_BANK.length)
    : 0.5 * (1 - rank / WORD_BANK.length);
};

// Seeds come mostly from the core (most familiar) words.
const pickSeedWord = () => {
  const pool = Math.random() < 0.85 ? CORE_BANK : WORD_BANK;

  return pool[Math.floor(Math.random() * pool.length)];
};
const WORDS_BY_LENGTH = WORD_BANK.reduce((groups, word) => {
  const words = groups.get(word.length) ?? [];

  words.push(word);
  groups.set(word.length, words);

  return groups;
}, new Map<number, string[]>());

// PATTERN_INDEX.get(length)[index].get(letter) lists every bank word of that
// length with that letter at that index. Lets the injector find words that fit
// the letters already on the board without scanning the whole bank.
const PATTERN_INDEX = new Map<number, Map<string, string[]>[]>();

WORDS_BY_LENGTH.forEach((words, length) => {
  const byIndex = Array.from({length}, () => new Map<string, string[]>());

  words.forEach(word => {
    for (let index = 0; index < length; index += 1) {
      const list = byIndex[index].get(word[index]) ?? [];

      list.push(word);
      byIndex[index].set(word[index], list);
    }
  });
  PATTERN_INDEX.set(length, byIndex);
});

const SAMPLE_STRIDES = [7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];

// Up to `limit` bank words matching `pattern` (null = any letter). Every fitting
// word is a candidate, but the pick leans hard towards familiar words: each
// match is keyed by its familiarity plus a little noise, so a core word beats
// an uncommon one and similar-familiarity words take turns (no fixed winners).
const findMatchingWords = (
  pattern: (string | null)[],
  limit: number,
  exclude?: Set<string>,
) => {
  const byIndex = PATTERN_INDEX.get(pattern.length);
  let candidates = WORDS_BY_LENGTH.get(pattern.length);

  if (!byIndex || !candidates) {
    return [];
  }

  for (let index = 0; index < pattern.length; index += 1) {
    const letter = pattern[index];

    if (letter) {
      const list = byIndex[index].get(letter) ?? [];

      if (list.length < candidates.length) {
        candidates = list;
      }
    }
  }

  const matches: Array<{word: string; key: number}> = [];

  for (const word of candidates) {
    if (exclude?.has(word)) {
      continue;
    }

    let fits = true;

    for (let index = 0; index < pattern.length; index += 1) {
      const letter = pattern[index];

      if (letter && word[index] !== letter) {
        fits = false;
        break;
      }
    }

    if (fits) {
      matches.push({
        word,
        key: getWordFamiliarity(word) + Math.random() * 0.3,
      });
    }
  }

  return matches
    .sort((a, b) => b.key - a.key)
    .slice(0, limit)
    .map(match => match.word);
};

// Words injected lately. Kept out of upcoming injections for variety.
const recentInjectedWords: string[] = [];
const recentInjectedSet = new Set<string>();

const rememberInjectedWord = (word: string) => {
  if (recentInjectedSet.has(word)) {
    return;
  }

  recentInjectedWords.push(word);
  recentInjectedSet.add(word);

  if (recentInjectedWords.length > WORD_WAVE_RECENT_WORD_MEMORY) {
    recentInjectedSet.delete(recentInjectedWords.shift() as string);
  }
};

const getInjectionExclusions = (exclude?: Set<string>) =>
  exclude && exclude.size > 0
    ? new Set([...recentInjectedSet, ...exclude])
    : recentInjectedSet;

export const getWordWaveTimeBonus = (wordLength: number) =>
  WORD_WAVE_TIME_BONUS_BY_LENGTH[Math.min(7, wordLength)] ?? 0;

const LETTER_BAG = 'EEEEEEEEAAAARRRIIIOOOTTNNSSLLCCDDPPMMGGUUBBFFHHWWYYVK';
const MAX_WORD_LENGTH = Math.max(...WORD_BANK.map(word => word.length));
const WORDS = new Set(WORD_BANK);
const PREFIXES = new Set<string>();

WORD_BANK.forEach(word => {
  for (let i = 1; i <= word.length; i += 1) {
    PREFIXES.add(word.slice(0, i));
  }
});

let nextTileId = 1;

const createTile = (letter: string): WordWaveTile => ({
  id: `wave-${nextTileId++}`,
  letter,
});

// Filler letters follow how often each letter appears in the core words, so a
// tile nobody's word uses yet is likely to help a word later (S, E, A, R, T...
// fit far more words than V, K or W).
const FILL_LETTERS = (() => {
  const counts = new Map<string, number>();

  CORE_BANK.forEach(word => {
    for (const letter of word) {
      counts.set(letter, (counts.get(letter) ?? 0) + 1);
    }
  });

  const letters: string[] = [];

  counts.forEach((count, letter) => {
    for (let i = 0; i < Math.round((count / 160) ** 1.5); i += 1) {
      letters.push(letter);
    }
  });

  return letters.join('');
})();

const randomLetter = () =>
  FILL_LETTERS[Math.floor(Math.random() * FILL_LETTERS.length)];

const shuffle = <T>(items: T[]) => {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
};

const positionsEqual = (a: WordWavePosition, b: WordWavePosition) =>
  a.row === b.row && a.col === b.col;

const positionKey = ({row, col}: WordWavePosition) => `${row}:${col}`;
const directionKey = ({dx, dy}: WordWaveDirection) => `${dx}:${dy}`;
const isDiagonalDirection = ({dx, dy}: WordWaveDirection) => dx !== 0 && dy !== 0;
const isHorizontalDirection = ({dx, dy}: WordWaveDirection) =>
  dy === 0 && dx !== 0;
const isVerticalDirection = ({dx, dy}: WordWaveDirection) =>
  dx === 0 && dy !== 0;

const calculateDirection = (
  start: WordWavePosition,
  end: WordWavePosition,
): WordWaveDirection => {
  const dx = end.col - start.col;
  const dy = start.row - end.row;
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;

  if (angle >= 337.5 || angle < 22.5) {
    return {dx: 1, dy: 0};
  }
  if (angle >= 22.5 && angle < 67.5) {
    return {dx: 1, dy: -1};
  }
  if (angle >= 67.5 && angle < 112.5) {
    return {dx: 0, dy: -1};
  }
  if (angle >= 112.5 && angle < 157.5) {
    return {dx: -1, dy: -1};
  }
  if (angle >= 157.5 && angle < 202.5) {
    return {dx: -1, dy: 0};
  }
  if (angle >= 202.5 && angle < 247.5) {
    return {dx: -1, dy: 1};
  }
  if (angle >= 247.5 && angle < 292.5) {
    return {dx: 0, dy: 1};
  }

  return {dx: 1, dy: 1};
};

export const isInsideBoard = ({row, col}: WordWavePosition) =>
  row >= 0 && row < WORD_WAVE_SIZE && col >= 0 && col < WORD_WAVE_SIZE;

const maxStepsForDirection = (
  start: WordWavePosition,
  direction: WordWaveDirection,
) => {
  const maxStepsX =
    direction.dx > 0
      ? WORD_WAVE_SIZE - 1 - start.col
      : direction.dx < 0
        ? start.col
        : Number.POSITIVE_INFINITY;

  const maxStepsY =
    direction.dy > 0
      ? WORD_WAVE_SIZE - 1 - start.row
      : direction.dy < 0
        ? start.row
        : Number.POSITIVE_INFINITY;

  return Math.min(Math.abs(maxStepsX), Math.abs(maxStepsY));
};

// An edge the start already sits on can't be crossed: slide along it instead.
const slideAlongEdge = (from: number, to: number) => {
  const last = WORD_WAVE_SIZE - 1;

  return (from === 0 && to < 0) || (from === last && to > last) ? from : to;
};

// The finger may be off the board: it still aims the path, which stops at the
// edge.
export const getWordWaveSelectionPath = (
  start: WordWavePosition,
  finger: WordWavePosition,
) => {
  if (!isInsideBoard(start)) {
    return [];
  }

  const end = {
    row: slideAlongEdge(start.row, finger.row),
    col: slideAlongEdge(start.col, finger.col),
  };

  if (positionsEqual(start, end)) {
    return [start];
  }

  const direction = calculateDirection(start, end);
  const requestedSteps = Math.max(
    Math.abs(end.col - start.col),
    Math.abs(end.row - start.row),
  );
  const steps = Math.min(requestedSteps, maxStepsForDirection(start, direction));
  const path: WordWavePosition[] = [];

  for (let step = 0; step <= steps; step += 1) {
    path.push({
      row: start.row + direction.dy * step,
      col: start.col + direction.dx * step,
    });
  }

  return path;
};

const isStraightWordWavePath = (path: WordWavePosition[]) => {
  if (path.length <= 1) {
    return true;
  }

  const dx = path[1].col - path[0].col;
  const dy = path[1].row - path[0].row;

  if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (dx === 0 && dy === 0)) {
    return false;
  }

  for (let i = 2; i < path.length; i += 1) {
    if (
      path[i].col - path[i - 1].col !== dx ||
      path[i].row - path[i - 1].row !== dy
    ) {
      return false;
    }
  }

  return true;
};

export const getWordWaveDictionary = () => WORD_BANK;

const getPathForWordPlacement = (
  row: number,
  col: number,
  direction: WordWaveDirection,
  word: string,
) => {
  const path: WordWavePosition[] = [];

  for (let index = 0; index < word.length; index += 1) {
    const position = {
      row: row + direction.dy * index,
      col: col + direction.dx * index,
    };

    if (!isInsideBoard(position)) {
      return null;
    }

    path.push(position);
  }

  return path;
};

const canPlaceWord = (
  slots: BoardSlots,
  word: string,
  path: WordWavePosition[],
) =>
  path.every((position, index) => {
    const slot = slots[position.row][position.col];
    return !slot || slot.letter === word[index];
  });

const placeWord = (
  slots: BoardSlots,
  word: string,
  path: WordWavePosition[],
) => {
  path.forEach((position, index) => {
    if (!slots[position.row][position.col]) {
      slots[position.row][position.col] = createTile(word[index]);
    }
  });
};

const ALL_PLACEMENTS = Array.from({length: WORD_WAVE_SIZE}, (_, row) =>
  Array.from({length: WORD_WAVE_SIZE}, (__, col) =>
    WORD_WAVE_DIRECTIONS.map(direction => ({row, col, direction})),
  ).flat(),
).flat();
const PLACEMENT_STRIDES = SAMPLE_STRIDES.filter(
  stride => ALL_PLACEMENTS.length % stride !== 0,
);

// Every cell x direction once, in a random order, without allocating a
// shuffled copy per word (this runs hundreds of times per board).
function* randomPlacements() {
  const total = ALL_PLACEMENTS.length;
  const stride =
    PLACEMENT_STRIDES[Math.floor(Math.random() * PLACEMENT_STRIDES.length)];
  const start = Math.floor(Math.random() * total);

  for (let step = 0; step < total; step += 1) {
    yield ALL_PLACEMENTS[(start + step * stride) % total];
  }
}

const tryPlaceWordAnywhere = (slots: BoardSlots, word: string) => {
  for (const placement of randomPlacements()) {
    const path = getPathForWordPlacement(
      placement.row,
      placement.col,
      placement.direction,
      word,
    );

    if (path && canPlaceWord(slots, word, path)) {
      placeWord(slots, word, path);
      return true;
    }
  }

  return false;
};

const createSeededBoard = (excludeWords?: Set<string>) => {
  const slots: BoardSlots = Array.from({length: WORD_WAVE_SIZE}, () =>
    Array.from({length: WORD_WAVE_SIZE}, () => null),
  );
  let placed = 0;
  let attempts = 0;

  // The seed pools hold thousands of entries, so sample random words (no full
  // shuffle per board) and stop as soon as the board is seeded or we've tried
  // enough candidates. Without the caps, a full board turns every remaining
  // word into a failing full-board placement search and creation grinds to a
  // halt.
  while (placed < 14 && attempts < 300) {
    const word = pickSeedWord();

    attempts += 1;

    if (excludeWords?.has(word)) {
      continue;
    }

    if (tryPlaceWordAnywhere(slots, word)) {
      placed += 1;
    }
  }

  return fillRandomSlots(slots);
};

// Fresh (not yet used) playable words on the board, one entry per word.
const getAvailableWords = (moves: WordWaveMove[], excludeWords?: Set<string>) =>
  getUniqueMovesByWord(moves).filter(
    move =>
      move.word.length >= WORD_WAVE_PLAYABLE_MIN_WORD_LENGTH &&
      move.word.length <= WORD_WAVE_PLAYABLE_MAX_WORD_LENGTH &&
      !excludeWords?.has(move.word),
  );

export const countWordWaveAvailableWords = (
  board: WordWaveBoard,
  excludeWords?: Set<string>,
) => getAvailableWords(findWordWaveMoves(board), excludeWords).length;

// Builds a new board. `excludeWords` (words already used this game) are never
// seeded and don't count towards the word supply, so a mid-game reshuffle still
// hands the player plenty of fresh words.
export const createWordWaveBoard = (
  excludeWords?: Set<string>,
): WordWaveBoard => {
  let bestBoard: WordWaveBoard | undefined;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const board = createSeededBoard(excludeWords);
    const quality = scoreWordWaveBoard(board);
    const available = getAvailableWords(quality.moves, excludeWords).length;
    // Never prefer a board that starves the player over one that doesn't.
    const score =
      quality.score -
      Math.max(0, WORD_WAVE_TARGET_INITIAL_WORDS - available) * 2000;

    if (score > bestScore) {
      bestBoard = board;
      bestScore = score;
    }

    if (
      available >= WORD_WAVE_TARGET_INITIAL_WORDS &&
      isBoardQualityPlayable(quality)
    ) {
      return board;
    }
  }

  return bestBoard as WordWaveBoard;
};

export const getWordFromPath = (
  board: WordWaveBoard,
  path: WordWavePosition[],
) => path.map(({row, col}) => board[row]?.[col]?.letter ?? '').join('');

export const areWordWavePositionsAdjacent = (
  a: WordWavePosition,
  b: WordWavePosition,
) => {
  const rowDistance = Math.abs(a.row - b.row);
  const colDistance = Math.abs(a.col - b.col);

  return (
    rowDistance <= 1 &&
    colDistance <= 1 &&
    (rowDistance > 0 || colDistance > 0)
  );
};

export const isValidWordWaveSelection = (
  board: WordWaveBoard,
  path: WordWavePosition[],
) => {
  const seen = new Set<string>();

  if (path.length < WORD_WAVE_MIN_WORD_LENGTH) {
    return false;
  }

  if (!isStraightWordWavePath(path)) {
    return false;
  }

  for (let i = 0; i < path.length; i += 1) {
    const current = path[i];

    if (
      !isInsideBoard(current) ||
      seen.has(positionKey(current))
    ) {
      return false;
    }

    seen.add(positionKey(current));
  }

  // Accept any valid dictionary word, not just the common generation words.
  return VALIDATION_WORDS.has(getWordFromPath(board, path));
};

export const findWordWaveMoves = (
  board: WordWaveBoard,
  limit = Number.POSITIVE_INFINITY,
): WordWaveMove[] => {
  const moves: WordWaveMove[] = [];
  const seenMoves = new Set<string>();

  for (let row = 0; row < WORD_WAVE_SIZE; row += 1) {
    for (let col = 0; col < WORD_WAVE_SIZE; col += 1) {
      for (const direction of WORD_WAVE_DIRECTIONS) {
        let word = '';
        const path: WordWavePosition[] = [];

        for (let step = 0; step < MAX_WORD_LENGTH; step += 1) {
          if (moves.length >= limit) {
            return moves.sort((a, b) => a.word.localeCompare(b.word));
          }

          const position = {
            row: row + direction.dy * step,
            col: col + direction.dx * step,
          };

          if (!isInsideBoard(position)) {
            break;
          }

          word += board[position.row][position.col].letter;
          path.push(position);

          if (!PREFIXES.has(word)) {
            break;
          }

          const pathKey = path.map(positionKey).join('|');

          if (
            word.length >= WORD_WAVE_MIN_WORD_LENGTH &&
            WORDS.has(word) &&
            !seenMoves.has(`${word}:${pathKey}`)
          ) {
            seenMoves.add(`${word}:${pathKey}`);
            moves.push({word, path: [...path], direction});
          }
        }
      }
    }
  }

  return moves.sort((a, b) => a.word.localeCompare(b.word));
};

export const getWordWaveMoveScore = (move: WordWaveMove) => {
  const diagonalBonus = isDiagonalDirection(move.direction) ? 180 : 0;
  const deepBonus = move.path.some(position => position.row >= 3) ? 140 : 0;
  const centerBonus = getMoveCenterScore(move) * 90;
  const areaBonus = getMoveAreaScore(move) * 28;
  const topBandPenalty = isTopBandMove(move) ? 220 : 0;
  const edgePenalty = touchesEdge(move) ? 55 : 0;
  const shortPenalty = move.word.length <= 3 ? 260 : 0;

  return (
    move.word.length * move.word.length * 120 +
    diagonalBonus +
    deepBonus +
    centerBonus +
    areaBonus -
    topBandPenalty -
    edgePenalty -
    shortPenalty
  );
};

const getUniqueMovesByWord = (moves: WordWaveMove[]) => {
  const usedWords = new Set<string>();

  return moves.filter(move => {
    if (usedWords.has(move.word)) {
      return false;
    }

    usedWords.add(move.word);
    return true;
  });
};

const getLocationBucketKey = ({row, col}: WordWavePosition) =>
  `${Math.floor((row * 3) / WORD_WAVE_SIZE)}:${Math.floor(
    (col * 3) / WORD_WAVE_SIZE,
  )}`;

const getEdgeDistance = ({row, col}: WordWavePosition) =>
  Math.min(row, col, WORD_WAVE_SIZE - 1 - row, WORD_WAVE_SIZE - 1 - col);

const getMoveCenterScore = (move: WordWaveMove) => {
  const averageDistance =
    move.path.reduce((sum, position) => sum + getEdgeDistance(position), 0) /
    move.path.length;

  return averageDistance / Math.floor(WORD_WAVE_SIZE / 2);
};

const touchesEdge = (move: WordWaveMove) =>
  move.path.some(position => getEdgeDistance(position) === 0);

const isTopBandMove = (move: WordWaveMove) =>
  move.path.every(position => position.row <= 1);

const isSameClearedLaneMove = (
  move: WordWaveMove,
  context?: WordWaveScoreContext,
) => {
  if (!context) {
    return false;
  }

  if (
    isHorizontalDirection(move.direction) &&
    move.path.some(position => context.removedRows?.has(position.row))
  ) {
    return true;
  }

  return (
    isVerticalDirection(move.direction) &&
    move.path.some(position => context.removedCols?.has(position.col))
  );
};

const getFreshCellOverlap = (
  move: WordWaveMove,
  context?: WordWaveScoreContext,
) =>
  move.path.filter(position => context?.freshPositions?.has(positionKey(position)))
    .length;

const getMoveAreaScore = (move: WordWaveMove) => {
  const rows = move.path.map(position => position.row);
  const cols = move.path.map(position => position.col);
  const rowSpan = Math.max(...rows) - Math.min(...rows) + 1;
  const colSpan = Math.max(...cols) - Math.min(...cols) + 1;
  const bucketCount = new Set(move.path.map(getLocationBucketKey)).size;

  return rowSpan + colSpan + bucketCount;
};

const getMixedMoveScore = (
  move: WordWaveMove,
  context?: WordWaveScoreContext,
) => {
  const freshOverlap = getFreshCellOverlap(move, context);
  const existingOverlap = move.path.length - freshOverlap;

  if (freshOverlap === 0 || existingOverlap === 0) {
    return 0;
  }

  return (
    move.word.length * 16 +
    Math.min(freshOverlap, existingOverlap) * 24 +
    getMoveAreaScore(move) * 10 +
    (isDiagonalDirection(move.direction) ? 36 : 0) +
    (move.path.some(position => position.row >= 3) ? 30 : 0)
  );
};

const getCellUsagePenalty = (moves: WordWaveMove[]) => {
  const usage = new Map<string, number>();

  moves.forEach(move => {
    move.path.forEach(position => {
      const key = positionKey(position);
      usage.set(key, (usage.get(key) ?? 0) + 1);
    });
  });

  return Array.from(usage.values()).reduce(
    (penalty, count) => penalty + Math.max(0, count - 2) ** 2,
    0,
  );
};

const getMoveCoverage = (moves: WordWaveMove[]) => {
  const coveredCells = new Set<string>();
  const goodCoveredCells = new Set<string>();
  const longCoveredCells = new Set<string>();
  const deepGoodCoveredCells = new Set<string>();

  moves.forEach(move => {
    move.path.forEach(position => {
      const key = positionKey(position);
      coveredCells.add(key);

      if (move.word.length >= 4) {
        goodCoveredCells.add(key);

        if (position.row >= 3) {
          deepGoodCoveredCells.add(key);
        }
      }

      if (move.word.length >= 5) {
        longCoveredCells.add(key);
      }
    });
  });

  const allCells = Array.from({length: WORD_WAVE_SIZE}, (_, row) =>
    Array.from({length: WORD_WAVE_SIZE}, (__, col) => ({row, col})),
  ).flat();
  const unreachableCells = allCells.filter(
    position => !coveredCells.has(positionKey(position)),
  ).length;
  const garbageCells = allCells.filter(
    position => !goodCoveredCells.has(positionKey(position)),
  ).length;
  const deepGarbageCells = allCells.filter(
    position => position.row >= 3 && !goodCoveredCells.has(positionKey(position)),
  ).length;
  const longGarbageCells = allCells.filter(
    position => !longCoveredCells.has(positionKey(position)),
  ).length;

  return {
    coveredCells: coveredCells.size,
    goodCoveredCells: goodCoveredCells.size,
    longCoveredCells: longCoveredCells.size,
    deepGoodCoveredCells: deepGoodCoveredCells.size,
    unreachableCells,
    garbageCells,
    deepGarbageCells,
    longGarbageCells,
  };
};

const scoreWordWaveBoard = (
  board: WordWaveBoard,
  context?: WordWaveScoreContext,
) => {
  const moves = findWordWaveMoves(board);
  const uniqueMoves = getUniqueMovesByWord(moves);
  const uniqueWords = uniqueMoves.length;
  const longWords = uniqueMoves.filter(move => move.word.length >= 5).length;
  const veryLongWords = uniqueMoves.filter(move => move.word.length >= 6).length;
  const diagonalMoves = uniqueMoves.filter(move =>
    isDiagonalDirection(move.direction),
  ).length;
  const axisMoves = uniqueMoves.length - diagonalMoves;
  const innerMoves = uniqueMoves.filter(move =>
    move.path.some(position => position.row >= 2 && position.row <= 5),
  ).length;
  const deepFreshMoves = uniqueMoves.filter(move => {
    const freshOverlap = getFreshCellOverlap(move, context);

    return (
      freshOverlap > 0 &&
      move.path.some(position => position.row >= 3) &&
      !isHorizontalDirection(move.direction)
    );
  }).length;
  const lengthDepthScore = uniqueMoves.reduce(
    (sum, move) => sum + Math.max(0, move.word.length - 3) ** 2,
    0,
  );
  const mixedMoves = uniqueMoves.filter(move => getMixedMoveScore(move, context) > 0)
    .length;
  const mixedMoveScore = uniqueMoves.reduce(
    (sum, move) => sum + getMixedMoveScore(move, context),
    0,
  );
  const areaScore = uniqueMoves.reduce(
    (sum, move) => sum + getMoveAreaScore(move),
    0,
  );
  const topBandMoves = uniqueMoves.filter(isTopBandMove).length;
  const topBandHorizontalMoves = uniqueMoves.filter(
    move => isTopBandMove(move) && isHorizontalDirection(move.direction),
  ).length;
  const freshDominatedMoves = uniqueMoves.filter(move => {
    const freshOverlap = getFreshCellOverlap(move, context);
    return freshOverlap > 0 && freshOverlap / move.path.length >= 0.5;
  }).length;
  const freshAxisMoves = uniqueMoves.filter(move => {
    const freshOverlap = getFreshCellOverlap(move, context);
    return freshOverlap > 0 && !isDiagonalDirection(move.direction);
  }).length;
  const sameClearedLaneMoves = uniqueMoves.filter(move =>
    isSameClearedLaneMove(move, context),
  ).length;
  const locationBucketCount = new Set(
    uniqueMoves.flatMap(move => move.path.map(getLocationBucketKey)),
  ).size;
  const directionCount = new Set(uniqueMoves.map(move => directionKey(move.direction)))
    .size;
  const centralityScore = uniqueMoves.reduce(
    (sum, move) => sum + getMoveCenterScore(move),
    0,
  );
  const averageLength =
    uniqueMoves.reduce((sum, move) => sum + move.word.length, 0) /
    Math.max(1, uniqueMoves.length);
  const shortWords = uniqueMoves.filter(move => move.word.length <= 3).length;
  const edgeWords = uniqueMoves.filter(touchesEdge).length;
  const easyWords = uniqueMoves.filter(
    move =>
      move.word.length <= 4 &&
      !isDiagonalDirection(move.direction) &&
      touchesEdge(move),
  ).length;
  const repeatedCellPenalty = getCellUsagePenalty(uniqueMoves);
  const coverage = getMoveCoverage(uniqueMoves);
  const diagonalBalancePenalty =
    uniqueMoves.length > 0
      ? Math.abs(diagonalMoves / uniqueMoves.length - 0.45) * 120
      : 0;
  const axisOnlyPenalty = axisMoves > 0 && diagonalMoves === 0 ? 220 : 0;
  const score =
    uniqueWords * 10 +
    longWords * 24 +
    veryLongWords * 34 +
    lengthDepthScore * 34 +
    diagonalMoves * 24 +
    innerMoves * 12 +
    deepFreshMoves * 36 +
    mixedMoves * 42 +
    mixedMoveScore * 3 +
    areaScore * 8 +
    coverage.goodCoveredCells * 52 +
    coverage.longCoveredCells * 32 +
    coverage.deepGoodCoveredCells * 68 +
    directionCount * 32 +
    locationBucketCount * 28 +
    centralityScore * 18 +
    averageLength * 18 -
    shortWords * 360 -
    edgeWords * 16 -
    easyWords * 84 -
    topBandMoves * 54 -
    topBandHorizontalMoves * 170 -
    freshDominatedMoves * 44 -
    freshAxisMoves * 28 -
    sameClearedLaneMoves * 260 -
    coverage.unreachableCells * 90 -
    coverage.garbageCells * 260 -
    coverage.deepGarbageCells * 420 -
    coverage.longGarbageCells * 34 -
    repeatedCellPenalty * 16 -
    diagonalBalancePenalty -
    axisOnlyPenalty;

  return {
    moves,
    usesRefillContext: Boolean(context?.freshPositions?.size),
    uniqueWords,
    longWords,
    veryLongWords,
    diagonalMoves,
    innerMoves,
    deepFreshMoves,
    mixedMoves,
    mixedMoveScore,
    areaScore,
    directionCount,
    locationBucketCount,
    shortWords,
    edgeWords,
    easyWords,
    topBandMoves,
    topBandHorizontalMoves,
    freshDominatedMoves,
    freshAxisMoves,
    sameClearedLaneMoves,
    ...coverage,
    repeatedCellPenalty,
    score,
  };
};

const isBoardQualityPlayable = (quality: ReturnType<typeof scoreWordWaveBoard>) =>
  quality.uniqueWords >= 10 &&
  quality.longWords >= 3 &&
  quality.veryLongWords >= 1 &&
  quality.diagonalMoves >= 2 &&
  quality.innerMoves >= 5 &&
  (!quality.usesRefillContext || quality.mixedMoves >= 1) &&
  quality.directionCount >= 4 &&
  quality.locationBucketCount >= 6 &&
  quality.shortWords <= Math.ceil(quality.uniqueWords * 0.3) &&
  quality.easyWords <= Math.ceil(quality.uniqueWords * 0.32) &&
  quality.topBandHorizontalMoves <= Math.max(1, Math.floor(quality.uniqueWords * 0.18)) &&
  quality.freshDominatedMoves <= Math.max(2, Math.floor(quality.uniqueWords * 0.25)) &&
  quality.freshAxisMoves <= Math.max(3, Math.floor(quality.uniqueWords * 0.35)) &&
  quality.sameClearedLaneMoves <= Math.max(2, Math.floor(quality.uniqueWords * 0.25)) &&
  quality.repeatedCellPenalty <= quality.uniqueWords * 2;

const createCollapsedSlots = (
  board: WordWaveBoard,
  removedPath: WordWavePosition[],
): BoardSlots => {
  const removed = new Set(removedPath.map(positionKey));
  const slots: BoardSlots = Array.from({length: WORD_WAVE_SIZE}, () =>
    Array.from({length: WORD_WAVE_SIZE}, () => null),
  );

  for (let col = 0; col < WORD_WAVE_SIZE; col += 1) {
    const survivors: WordWaveTile[] = [];

    for (let row = WORD_WAVE_SIZE - 1; row >= 0; row -= 1) {
      if (!removed.has(`${row}:${col}`)) {
        survivors.push(board[row][col]);
      }
    }

    for (let index = 0; index < survivors.length; index += 1) {
      slots[WORD_WAVE_SIZE - 1 - index][col] = survivors[index];
    }
  }

  return slots;
};

const fillRandomSlots = (slots: BoardSlots): WordWaveBoard =>
  slots.map(row => row.map(tile => tile ?? createTile(randomLetter())));

const cloneSlots = (slots: BoardSlots): BoardSlots =>
  slots.map(row => [...row]);

const cloneBoardWithTile = (
  board: WordWaveBoard,
  position: WordWavePosition,
  letter: string,
) =>
  board.map((row, rowIndex) =>
    row.map((tile, colIndex) =>
      rowIndex === position.row && colIndex === position.col
        ? {...tile, letter}
        : tile,
    ),
  );

const getFreshPositions = (slots: BoardSlots) => {
  const freshPositions = new Set<string>();

  slots.forEach((row, rowIndex) => {
    row.forEach((tile, colIndex) => {
      if (!tile) {
        freshPositions.add(positionKey({row: rowIndex, col: colIndex}));
      }
    });
  });

  return freshPositions;
};

const getRefillScoreContext = (
  slots: BoardSlots,
  removedPath: WordWavePosition[],
): WordWaveScoreContext => ({
  freshPositions: getFreshPositions(slots),
  removedRows: new Set(removedPath.map(position => position.row)),
  removedCols: new Set(removedPath.map(position => position.col)),
});

const findInjectionPath = (slots: BoardSlots, word: string) => {
  const placements = shuffle(
    Array.from({length: WORD_WAVE_SIZE}, (_, row) =>
      Array.from({length: WORD_WAVE_SIZE}, (__, col) =>
        WORD_WAVE_DIRECTIONS.map(direction => ({row, col, direction})),
      ).flat(),
    ).flat(),
  );

  for (const placement of placements) {
    const path = getPathForWordPlacement(
      placement.row,
      placement.col,
      placement.direction,
      word,
    );

    if (
      path &&
      canPlaceWord(slots, word, path) &&
      path.some(position => slots[position.row][position.col] === null)
    ) {
      return path;
    }
  }

  return null;
};

const injectWord = (slots: BoardSlots, usedWords = new Set<string>()) => {
  const words = shuffle([...WORD_BANK].sort((a, b) => b.length - a.length));

  for (const word of words) {
    if (usedWords.has(word)) {
      continue;
    }

    const path = findInjectionPath(slots, word);

    if (!path) {
      continue;
    }

    placeWord(slots, word, path);
    return word;
  }

  return undefined;
};

const getInjectionOptionScore = (
  option: Omit<WordWaveInjectionOption, 'score'>,
  slots: BoardSlots,
) => {
  const freshCells = option.path.filter(position => !slots[position.row][position.col])
    .length;
  const existingCells = option.path.length - freshCells;
  const deepCells = option.path.filter(position => position.row >= 3).length;
  const direction = {
    dx: option.path[1]?.col - option.path[0].col || 0,
    dy: option.path[1]?.row - option.path[0].row || 0,
  };
  const move = {word: option.word, path: option.path, direction};
  // Vertical words survive every later collapse that doesn't hit them (their
  // tiles always drop together), so they keep the board supplied; rows and
  // diagonals break whenever only some of their columns sink.
  const diagonalBonus = isDiagonalDirection(direction) ? 40 : 0;
  const verticalBonus = isVerticalDirection(direction) ? 600 : 0;
  // Words that read naturally (left to right, top to bottom) are friendlier
  // than backwards or upwards ones.
  const forwardBonus =
    direction.dy === 1 || (direction.dy === 0 && direction.dx === 1) ? 80 : 0;
  const topBandPenalty = isTopBandMove(move) ? 220 : 0;
  const horizontalPenalty = isHorizontalDirection(direction) ? 60 : 0;
  const shortPenalty = option.word.length <= 3 ? 90 : 0;
  const areaScore = getMoveAreaScore(move);
  // A refilled word that lives almost entirely in the just-emptied cells is a
  // gift: the player watches a whole new word drop straight into the gap. Push
  // fresh-dominated placements down hard so the injector favours words that
  // weave through letters already on the board instead of spelling themselves
  // out in the fresh column(s).
  const freshRatio =
    option.path.length > 0 ? freshCells / option.path.length : 0;
  const freshDominancePenalty = freshRatio > 0.5 ? (freshRatio - 0.5) * 1600 : 0;

  return (
    getWordFamiliarity(option.word) * 900 +
    option.word.length * option.word.length * 16 +
    freshCells * 18 +
    existingCells * 72 +
    deepCells * 45 +
    areaScore * 24 +
    diagonalBonus +
    verticalBonus +
    forwardBonus -
    topBandPenalty -
    horizontalPenalty -
    shortPenalty -
    freshDominancePenalty
  );
};

const getSmartInjectionOptions = (
  slots: BoardSlots,
  context: WordWaveScoreContext,
  limit = 96,
  excludeWords?: Set<string>,
  // Rescue mode: when the anchored injections can't keep the board supplied,
  // allow words that sit mostly (or fully) in the fresh cells, anywhere.
  relaxed = false,
) => {
  const options: WordWaveInjectionOption[] = [];
  const exclusions = getInjectionExclusions(excludeWords);
  const getMatchingWordsForPath = (path: WordWavePosition[]) =>
    findMatchingWords(
      path.map(position => slots[position.row][position.col]?.letter ?? null),
      relaxed ? 4 : 3,
      exclusions,
    );

  for (let row = 0; row < WORD_WAVE_SIZE; row += 1) {
    for (let col = 0; col < WORD_WAVE_SIZE; col += 1) {
      for (const direction of WORD_WAVE_DIRECTIONS) {
        for (
          let length = WORD_WAVE_PLAYABLE_MAX_WORD_LENGTH;
          length >= WORD_WAVE_PLANNED_MIN_WORD_LENGTH;
          length -= 1
        ) {
          const path = getPathForWordPlacement(row, col, direction, 'A'.repeat(length));

          if (!path) {
            continue;
          }

          const freshCells = path.filter(position => !slots[position.row][position.col])
            .length;

          if (
            freshCells === 0 ||
            (!relaxed &&
              // Reject placements that would drop a mostly-new word into the
              // gap (a new row across the top, a word down the cleared
              // column). At least half the letters must already be on the
              // board, so the new word weaves through tiles the player has
              // been looking at.
              isObviousFreshShare(freshCells, length))
          ) {
            continue;
          }

          const matchingWords = getMatchingWordsForPath(path);

          matchingWords.forEach(word => {
            const option = {word, path};
            options.push({
              ...option,
              score: getInjectionOptionScore(option, slots),
            });
          });
        }
      }
    }
  }

  return options.sort((a, b) => b.score - a.score).slice(0, limit);
};

const createSmartCandidateSlots = (
  collapsedSlots: BoardSlots,
  options: WordWaveInjectionOption[],
  maxInjectedWords = 5,
) => {
  const slots = cloneSlots(collapsedSlots);
  const usedWords = new Set<string>();
  const headOptions = options.slice(0, Math.min(28, options.length));
  const firstOption = shuffle(headOptions)[0];

  if (firstOption && canPlaceWord(slots, firstOption.word, firstOption.path)) {
    placeWord(slots, firstOption.word, firstOption.path);
    usedWords.add(firstOption.word);
  }

  options.some(option => {
    if (usedWords.size >= maxInjectedWords) {
      return true;
    }

    if (usedWords.has(option.word) || !canPlaceWord(slots, option.word, option.path)) {
      return false;
    }

    placeWord(slots, option.word, option.path);
    usedWords.add(option.word);
    return false;
  });

  return slots;
};

const injectUntilPlayable = (slots: BoardSlots) => {
  const injectedWords: string[] = [];
  const usedWords = new Set<string>();

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const injectedWord = injectWord(slots, usedWords);

    if (!injectedWord) {
      break;
    }

    injectedWords.push(injectedWord);
    usedWords.add(injectedWord);

    const board = fillRandomSlots(slots.map(row => [...row]));

    if (findWordWaveMoves(board).length >= 4) {
      return injectedWords;
    }
  }

  return injectedWords;
};

const addRefillCandidate = (
  candidates: ScoredWordWaveCandidate[],
  candidate: ScoredWordWaveCandidate,
  limit = 24,
) => {
  candidates.push(candidate);
  candidates.sort(
    (a, b) => getStaticRefillForecastScore(b) - getStaticRefillForecastScore(a),
  );

  if (candidates.length > limit) {
    candidates.length = limit;
  }
};

const getStaticRefillForecastScore = (candidate: ScoredWordWaveCandidate) => {
  const uniqueMoves = getUniqueMovesByWord(candidate.quality.moves);
  const rowCoverage = new Set(
    uniqueMoves.flatMap(move => move.path.map(position => position.row)),
  ).size;
  const colCoverage = new Set(
    uniqueMoves.flatMap(move => move.path.map(position => position.col)),
  ).size;
  const deepMoves = uniqueMoves.filter(move =>
    move.path.some(position => position.row >= 3),
  ).length;
  const topHeavyMoves = uniqueMoves.filter(
    move =>
      isTopBandMove(move) ||
      (move.path.some(position => position.row <= 1) &&
        !move.path.some(position => position.row >= 3)),
  ).length;
  const longDeepMoves = uniqueMoves.filter(
    move =>
      move.word.length >= 5 &&
      move.path.some(position => position.row >= 3),
  ).length;
  const diagonalRatio =
    candidate.quality.diagonalMoves / Math.max(1, uniqueMoves.length);
  const scarcityPenalty = Math.max(0, 10 - uniqueMoves.length) * 740;
  const directionPenalty = Math.max(0, 5 - candidate.quality.directionCount) * 260;
  const deepPenalty = Math.max(0, 7 - deepMoves) * 280;
  const coveragePenalty = Math.max(0, 5 - rowCoverage) * 190 +
    Math.max(0, 5 - colCoverage) * 190;
  const garbagePenalty =
    candidate.quality.garbageCells * 520 +
    candidate.quality.deepGarbageCells * 820 +
    candidate.quality.unreachableCells * 260;
  const topHeavyPenalty = topHeavyMoves * 120;
  const sameLanePenalty = candidate.quality.sameClearedLaneMoves * 1250;
  const topHorizontalPenalty = candidate.quality.topBandHorizontalMoves * 240;
  const freshDominatedPenalty = candidate.quality.freshDominatedMoves * 150;
  const shortWordPenalty = candidate.quality.shortWords * 520;
  const diagonalPenalty = Math.abs(diagonalRatio - 0.45) * 500;

  return (
    candidate.quality.score +
    uniqueMoves.length * 180 +
    deepMoves * 85 +
    longDeepMoves * 260 +
    candidate.quality.mixedMoves * 160 +
    candidate.quality.mixedMoveScore * 4 +
    candidate.quality.areaScore * 10 +
    candidate.quality.goodCoveredCells * 260 +
    candidate.quality.longCoveredCells * 120 +
    candidate.quality.deepGoodCoveredCells * 280 +
    rowCoverage * 95 +
    colCoverage * 95 -
    scarcityPenalty -
    directionPenalty -
    deepPenalty -
    coveragePenalty -
    garbagePenalty -
    topHeavyPenalty -
    sameLanePenalty -
    topHorizontalPenalty -
    freshDominatedPenalty -
    shortWordPenalty -
    diagonalPenalty
  );
};

const selectBestRefillCandidate = (
  candidates: ScoredWordWaveCandidate[],
) => {
  const spreadCandidates = candidates.filter(candidate => {
    const uniqueWords = Math.max(1, candidate.quality.uniqueWords);

    return (
      candidate.quality.sameClearedLaneMoves <=
        Math.max(3, Math.floor(uniqueWords * 0.24)) &&
      candidate.quality.shortWords <= Math.max(3, Math.floor(uniqueWords * 0.3)) &&
      candidate.quality.topBandHorizontalMoves <=
        Math.max(2, Math.floor(uniqueWords * 0.2)) &&
      candidate.quality.goodCoveredCells >= 34 &&
      candidate.quality.deepGarbageCells <= 9
    );
  });
  const candidatesToScore =
    spreadCandidates.length > 0 ? spreadCandidates : candidates;

  return candidatesToScore.reduce((best, candidate) =>
    getStaticRefillForecastScore(candidate) > getStaticRefillForecastScore(best)
      ? candidate
      : best,
  );
};

const isCoverageRescueNeeded = (candidate: ScoredWordWaveCandidate) =>
  candidate.quality.goodCoveredCells < 30 ||
  candidate.quality.deepGarbageCells > 12 ||
  candidate.quality.sameClearedLaneMoves >
    Math.max(3, Math.floor(Math.max(1, candidate.quality.uniqueWords) * 0.35));

const getRepairPositions = (board: WordWaveBoard) => {
  const moves = getUniqueMovesByWord(findWordWaveMoves(board));
  const goodCoveredCells = new Set<string>();
  const longCoveredCells = new Set<string>();

  moves.forEach(move => {
    move.path.forEach(position => {
      if (move.word.length >= 4) {
        goodCoveredCells.add(positionKey(position));
      }

      if (move.word.length >= 5) {
        longCoveredCells.add(positionKey(position));
      }
    });
  });

  return Array.from({length: WORD_WAVE_SIZE}, (_, row) =>
    Array.from({length: WORD_WAVE_SIZE}, (__, col) => ({row, col})),
  )
    .flat()
    .map(position => {
      const key = positionKey(position);
      const deepWeight = position.row >= 3 ? 4 : position.row >= 2 ? 2 : 0;
      const goodPenalty = goodCoveredCells.has(key) ? 0 : 8;
      const longPenalty = longCoveredCells.has(key) ? 0 : 3;

      return {
        position,
        score: deepWeight + goodPenalty + longPenalty,
      };
    })
    .filter(item => item.score > 0 && item.position.row >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map(item => item.position);
};

const REPAIR_LETTERS = Array.from(new Set(LETTER_BAG.split('')));

const getLongWordRepairLetters = (
  board: WordWaveBoard,
  position: WordWavePosition,
) => {
  const letters = new Map<string, number>();

  for (const direction of WORD_WAVE_DIRECTIONS) {
    for (
      let length = WORD_WAVE_SIZE;
      length >= Math.max(5, WORD_WAVE_PLANNED_MIN_WORD_LENGTH);
      length -= 1
    ) {
      for (let index = 0; index < length; index += 1) {
        const startRow = position.row - direction.dy * index;
        const startCol = position.col - direction.dx * index;
        const path = getPathForWordPlacement(
          startRow,
          startCol,
          direction,
          'A'.repeat(length),
        );

        if (!path) {
          continue;
        }

        for (const word of WORDS_BY_LENGTH.get(length) ?? []) {
          if (
            path.every((pathPosition, pathIndex) => {
              const tile = board[pathPosition.row][pathPosition.col];

              return (
                positionsEqual(pathPosition, position) ||
                tile.letter === word[pathIndex]
              );
            })
          ) {
            const letter = word[index];
            const directionBonus = isDiagonalDirection(direction) ? 10 : 6;
            const deepBonus = position.row >= 3 ? 8 : 0;

            letters.set(
              letter,
              (letters.get(letter) ?? 0) +
                length * length +
                directionBonus +
                deepBonus,
            );
          }
        }
      }
    }
  }

  return [...letters.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([letter]) => letter)
    .slice(0, 10);
};

const getNewRepairMoves = (
  previousBoard: WordWaveBoard,
  candidateBoard: WordWaveBoard,
) => {
  const previousWords = new Set(findWordWaveMoves(previousBoard).map(move => move.word));

  return getUniqueMovesByWord(findWordWaveMoves(candidateBoard)).filter(
    move => !previousWords.has(move.word),
  );
};

const getRepairBuiltWordPenalty = (
  previousBoard: WordWaveBoard,
  candidateBoard: WordWaveBoard,
  repairedPositions: Set<string>,
) =>
  getNewRepairMoves(previousBoard, candidateBoard).reduce((penalty, move) => {
    const repairedOverlap = move.path.filter(position =>
      repairedPositions.has(positionKey(position)),
    ).length;

    if (repairedOverlap === 0) {
      return penalty;
    }

    if (move.word.length <= 4 && repairedOverlap >= 2) {
      return penalty + 90000;
    }

    if (repairedOverlap / move.path.length >= 0.45) {
      return penalty + 70000;
    }

    return penalty + repairedOverlap * repairedOverlap * 2200;
  }, 0);

const repairWordWaveBoard = (
  board: WordWaveBoard,
  context: WordWaveScoreContext,
  maxRepairs = 3,
) => {
  let repairedBoard = board;
  let repairedQuality = scoreWordWaveBoard(repairedBoard, context);
  let repairedCount = 0;
  const repairedPositions = new Set<string>();

  for (let repairIndex = 0; repairIndex < maxRepairs; repairIndex += 1) {
    let bestBoard = repairedBoard;
    let bestQuality = repairedQuality;
    let bestScore = getStaticRefillForecastScore({
      board: bestBoard,
      quality: bestQuality,
    });
    let bestPosition: WordWavePosition | undefined;

    for (const position of getRepairPositions(repairedBoard).slice(0, 8)) {
      const currentLetter = repairedBoard[position.row][position.col].letter;
      const candidateRepairPositions = new Set(repairedPositions);

      candidateRepairPositions.add(positionKey(position));
      const candidateLetters = [
        ...getLongWordRepairLetters(repairedBoard, position),
        ...REPAIR_LETTERS,
      ];
      const triedLetters = new Set<string>();

      for (const letter of candidateLetters) {
        if (letter === currentLetter || triedLetters.has(letter)) {
          continue;
        }

        triedLetters.add(letter);
        const candidateBoard = cloneBoardWithTile(repairedBoard, position, letter);
        const candidateQuality = scoreWordWaveBoard(candidateBoard, context);
        const candidateScore =
          getStaticRefillForecastScore({
            board: candidateBoard,
            quality: candidateQuality,
          }) -
          getRepairBuiltWordPenalty(
            board,
            candidateBoard,
            candidateRepairPositions,
          );

        if (candidateScore > bestScore) {
          bestBoard = candidateBoard;
          bestQuality = candidateQuality;
          bestScore = candidateScore;
          bestPosition = position;
        }
      }
    }

    if (bestBoard === repairedBoard) {
      break;
    }

    repairedBoard = bestBoard;
    repairedQuality = bestQuality;
    if (bestPosition) {
      repairedPositions.add(positionKey(bestPosition));
    }
    repairedCount += 1;
  }

  return {
    board: repairedBoard,
    quality: repairedQuality,
    repairedCount,
  };
};

export const refillWordWaveBoard = (
  board: WordWaveBoard,
  removedPath: WordWavePosition[],
  minAcceptedMoves = 8,
  candidateAttempts = 56,
): WordWaveRefillResult => {
  const collapsedSlots = createCollapsedSlots(board, removedPath);
  const scoreContext = getRefillScoreContext(collapsedSlots, removedPath);
  const injectionOptions = getSmartInjectionOptions(collapsedSlots, scoreContext);
  const firstSlots =
    injectionOptions.length > 0
      ? createSmartCandidateSlots(
          collapsedSlots,
          injectionOptions,
          candidateAttempts >= 120 ? 6 : 5,
        )
      : cloneSlots(collapsedSlots);
  let bestBoard = fillRandomSlots(firstSlots);
  let bestQuality = scoreWordWaveBoard(bestBoard, scoreContext);
  const candidates: ScoredWordWaveCandidate[] = [];

  addRefillCandidate(candidates, {board: bestBoard, quality: bestQuality});

  for (let attempts = 1; attempts <= candidateAttempts; attempts += 1) {
    const candidateSlots =
      injectionOptions.length > 0 && attempts % 6 !== 0
        ? createSmartCandidateSlots(
            collapsedSlots,
            injectionOptions,
            candidateAttempts >= 120 ? 6 : 5,
          )
        : cloneSlots(collapsedSlots);
    const candidate = fillRandomSlots(candidateSlots);
    const quality = scoreWordWaveBoard(candidate, scoreContext);

    addRefillCandidate(candidates, {board: candidate, quality});

    if (quality.score > bestQuality.score) {
      bestBoard = candidate;
      bestQuality = quality;
    }

    if (
      quality.moves.length >= minAcceptedMoves &&
      isBoardQualityPlayable(quality) &&
      quality.score > bestQuality.score
    ) {
      bestBoard = candidate;
      bestQuality = quality;
    }
  }

  const injectedSlots = collapsedSlots.map(row => [...row]);
  const injectedWords = injectUntilPlayable(injectedSlots);
  const injectedBoard = fillRandomSlots(injectedSlots);
  const injectedQuality = scoreWordWaveBoard(injectedBoard, scoreContext);
  addRefillCandidate(candidates, {board: injectedBoard, quality: injectedQuality});
  const forecastBest = selectBestRefillCandidate(candidates);

  bestBoard = forecastBest.board;
  bestQuality = forecastBest.quality;

  if (isCoverageRescueNeeded(forecastBest) && candidateAttempts < 160) {
    return refillWordWaveBoard(board, removedPath, minAcceptedMoves, 160);
  }

  const shouldRepair =
    bestQuality.goodCoveredCells < 34 ||
    bestQuality.deepGarbageCells > 9 ||
    bestQuality.directionCount < 5 ||
    bestQuality.longWords < 5;
  const repairResult = shouldRepair
    ? repairWordWaveBoard(bestBoard, scoreContext)
    : {board: bestBoard, quality: bestQuality, repairedCount: 0};
  bestBoard = repairResult.board;
  bestQuality = repairResult.quality;

  if (
    injectedWords.length > 0 &&
    forecastBest.board === injectedBoard &&
    (isBoardQualityPlayable(bestQuality) || !isBoardQualityPlayable(injectedQuality))
  ) {
    return {
      board: bestBoard,
      moves: bestQuality.moves,
      attempts: candidateAttempts + 1,
      injectedWord: injectedWords.join(', ') || undefined,
      repairedCount: repairResult.repairedCount,
    };
  }

  return {
    board: bestBoard,
    moves: bestQuality.moves,
    attempts: candidateAttempts + 2,
    repairedCount: repairResult.repairedCount,
  };
};

type WordSupplySummary = {
  // Fresh (unused) 4-6 letter words on the board.
  count: number;
  // Board zones (of 9) those words touch.
  spread: number;
  // New words lying mostly in the just-dropped tiles.
  obvious: number;
  // New words squeezed into the top two rows.
  topOnly: number;
  // Fresh words from the core (most familiar) set.
  core: number;
  // Lookahead: on average, how many of these words are still intact after the
  // player finds one of them (before any refill).
  survivors: number;
};

// After `removed` is cleared and its columns collapse, does `move` still read
// the same? Only if none of its tiles were removed and every tile drops by the
// same amount (vertical words always do; a row or diagonal breaks when only
// some of its columns sink).
const survivesRemoval = (move: WordWaveMove, removed: WordWaveMove) => {
  let shift: number | undefined;

  for (const position of move.path) {
    let drop = 0;

    for (const gone of removed.path) {
      if (gone.col !== position.col) {
        continue;
      }

      if (gone.row === position.row) {
        return false;
      }

      if (gone.row > position.row) {
        drop += 1;
      }
    }

    if (shift === undefined) {
      shift = drop;
    } else if (shift !== drop) {
      return false;
    }
  }

  return true;
};

// Depth-1 lookahead over the player's next find: the average number of the
// other available words that survive it.
const getExpectedSurvivors = (available: WordWaveMove[]) => {
  if (available.length < 2) {
    return 0;
  }

  let total = 0;

  available.forEach(removed => {
    available.forEach(move => {
      if (move !== removed && survivesRemoval(move, removed)) {
        total += 1;
      }
    });
  });

  return total / available.length;
};

const summarizeWordSupply = (
  moves: WordWaveMove[],
  excludeWords?: Set<string>,
  freshPositions?: Set<string>,
  previousWords?: Set<string>,
): WordSupplySummary => {
  const available = getAvailableWords(moves, excludeWords);
  let obvious = 0;
  let topOnly = 0;
  let core = 0;

  available.forEach(move => {
    if (CORE_WORDS.has(move.word)) {
      core += 1;
    }

    if (previousWords?.has(move.word)) {
      return;
    }

    const freshCount = freshPositions
      ? move.path.filter(position => freshPositions.has(positionKey(position)))
          .length
      : 0;

    if (isObviousFreshShare(freshCount, move.path.length)) {
      obvious += 1;
    }

    if (isTopBandMove(move)) {
      topOnly += 1;
    }
  });

  return {
    count: available.length,
    spread: getPlayableSpread(available),
    obvious,
    topOnly,
    core,
    survivors: getExpectedSurvivors(available),
  };
};

// Reaching the target count matters most, then spread and familiarity; words
// handed out in the cleared cells or crammed into the top rows cost points.
const getWordSupplyScore = ({
  count,
  spread,
  obvious,
  topOnly,
  core,
  survivors,
}: WordSupplySummary) =>
  Math.min(count, WORD_WAVE_TARGET_AVAILABLE_WORDS) * 100 +
  count * 14 +
  survivors * 300 +
  spread * 24 +
  core * 8 -
  obvious * 150 -
  topOnly * 70;

const isWordSupplyHealthy = ({count, spread, obvious}: WordSupplySummary) =>
  count >= WORD_WAVE_TARGET_AVAILABLE_WORDS &&
  spread >= WORD_WAVE_MIN_SPREAD_AFTER_REFILL &&
  obvious === 0;

const getMoveZone = (path: WordWavePosition[]) => {
  const middle = path[Math.floor(path.length / 2)];

  return getLocationBucketKey(middle);
};

// One candidate fill: hidden words picked from the scored options (best first,
// with noise so rolls differ), at most two centred in any board zone, so the
// new words land across the board instead of piling up in one spot.
const createSupplyCandidateSlots = (
  baseSlots: BoardSlots,
  options: WordWaveInjectionOption[],
  maxInjectedWords: number,
) => {
  const slots = cloneSlots(baseSlots);
  const usedWords = new Set<string>();
  const zoneUse = new Map<string, number>();
  const order = options
    .map(option => ({
      option,
      key: option.score * (0.7 + Math.random() * 0.6),
    }))
    .sort((a, b) => b.key - a.key);

  for (const {option} of order) {
    if (usedWords.size >= maxInjectedWords) {
      break;
    }

    const zone = getMoveZone(option.path);

    if (
      usedWords.has(option.word) ||
      (zoneUse.get(zone) ?? 0) >= 2 ||
      !canPlaceWord(slots, option.word, option.path)
    ) {
      continue;
    }

    placeWord(slots, option.word, option.path);
    usedWords.add(option.word);
    zoneUse.set(zone, (zoneUse.get(zone) ?? 0) + 1);
  }

  return slots;
};

// Fills the empty slots so the player always has plenty of fresh words to
// find. Rolls candidates (hidden-word injection + random fill, one move search
// each) and keeps the one with the best word supply: enough UNUSED words,
// spread over the board, familiar, and not handed out as a fresh row/column in
// the cleared cells. If the hidden injections can't reach the target, later
// rolls may also use rescue placements (easier words) — a gift word beats a
// starved board. New words that end up on the board are remembered so the next
// refills pick different ones.
const supplyFreshSlots = (
  slots: BoardSlots,
  context: WordWaveScoreContext,
  previousBoard: WordWaveBoard,
  excludeWords?: Set<string>,
) => {
  const freshPositions = context.freshPositions ?? getFreshPositions(slots);
  const previousWords = new Set(
    findWordWaveMoves(previousBoard).map(move => move.word),
  );
  const anchoredOptions = getSmartInjectionOptions(
    slots,
    context,
    72,
    excludeWords,
  );
  let rescueOptions: WordWaveInjectionOption[] | undefined;
  let best:
    | {
        board: WordWaveBoard;
        moves: WordWaveMove[];
        summary: WordSupplySummary;
        score: number;
      }
    | undefined;
  let attempts = 0;
  let maxTries = WORD_WAVE_FAST_REFILL_MAX_TRIES;

  for (let tries = 0; tries < maxTries; tries += 1) {
    // A board that is still short after the normal rolls gets extra ones
    // (rare, so it doesn't cost much on average).
    if (
      tries === WORD_WAVE_FAST_REFILL_MAX_TRIES - 1 &&
      best !== undefined &&
      best.summary.count < WORD_WAVE_RESCUE_BELOW_WORDS
    ) {
      maxTries = WORD_WAVE_FAST_REFILL_MAX_TRIES + WORD_WAVE_HUNGRY_EXTRA_TRIES;
    }

    // Rescue rolls alternate with normal ones once the normal rolls have had
    // their chance — straight away when the board is nearly empty.
    const needsRescue =
      best !== undefined &&
      tries % 2 === 1 &&
      ((tries >= WORD_WAVE_RESCUE_AFTER_TRIES &&
        best.summary.count < WORD_WAVE_RESCUE_BELOW_WORDS) ||
        best.summary.count < 3);

    if (needsRescue && !rescueOptions) {
      rescueOptions = [
        ...anchoredOptions,
        ...getSmartInjectionOptions(slots, context, 48, excludeWords, true),
      ];
    }

    const options = needsRescue && rescueOptions ? rescueOptions : anchoredOptions;
    const candidateSlots =
      options.length > 0
        ? createSupplyCandidateSlots(slots, options, 6)
        : cloneSlots(slots);
    const board = fillRandomSlots(candidateSlots);
    const moves = findWordWaveMoves(board);
    const summary = summarizeWordSupply(
      moves,
      excludeWords,
      freshPositions,
      previousWords,
    );
    const score = getWordSupplyScore(summary);

    attempts += 1;

    if (!best || score > best.score) {
      best = {board, moves, summary, score};
    }

    if (isWordSupplyHealthy(summary)) {
      break;
    }
  }

  const chosen = best as NonNullable<typeof best>;

  getAvailableWords(chosen.moves, excludeWords).forEach(move => {
    if (!previousWords.has(move.word)) {
      rememberInjectedWord(move.word);
    }
  });

  return {board: chosen.board, moves: chosen.moves, attempts};
};

const refillWordWaveBoardFast = (
  board: WordWaveBoard,
  removedPath: WordWavePosition[],
  excludeWords?: Set<string>,
): WordWaveRefillResult => {
  const collapsedSlots = createCollapsedSlots(board, removedPath);
  const scoreContext = getRefillScoreContext(collapsedSlots, removedPath);
  const supplied = supplyFreshSlots(
    collapsedSlots,
    scoreContext,
    board,
    excludeWords,
  );

  return {
    board: supplied.board,
    moves: supplied.moves,
    attempts: supplied.attempts,
    repairedCount: 0,
  };
};

const createBoardWithTopRow = (
  board: WordWaveBoard,
  letters: string[],
): WordWaveBoard => [
  letters.map(createTile),
  ...board.slice(0, WORD_WAVE_SIZE - 1),
];

const getTimedTopRowHints = (board: WordWaveBoard) => {
  const shiftedSlots: BoardSlots = [
    Array.from({length: WORD_WAVE_SIZE}, () => null),
    ...board.slice(0, WORD_WAVE_SIZE - 1),
  ];
  const hints: Array<{col: number; letter: string; score: number}> = [];

  for (let col = 0; col < WORD_WAVE_SIZE; col += 1) {
    for (const direction of [
      {dx: -1, dy: 1},
      {dx: 0, dy: 1},
      {dx: 1, dy: 1},
    ]) {
      for (
        let length = WORD_WAVE_PLAYABLE_MAX_WORD_LENGTH;
        length >= WORD_WAVE_PLANNED_MIN_WORD_LENGTH;
        length -= 1
      ) {
        const path = getPathForWordPlacement(0, col, direction, 'A'.repeat(length));

        if (!path) {
          continue;
        }

        const [word] = findMatchingWords(
          path.map(
            position => shiftedSlots[position.row][position.col]?.letter ?? null,
          ),
          1,
          recentInjectedSet,
        );

        if (word) {
          hints.push({
            col,
            letter: word[0],
            score:
              word.length * word.length +
              (isDiagonalDirection(direction) ? 8 : 4),
          });
        }
      }
    }
  }

  return hints.sort((a, b) => b.score - a.score).slice(0, 24);
};

const createSmartTimedTopRow = (board: WordWaveBoard) => {
  const hints = getTimedTopRowHints(board);
  let bestBoard = createBoardWithTopRow(
    board,
    Array.from({length: WORD_WAVE_SIZE}, randomLetter),
  );
  let bestScore = getStaticRefillForecastScore({
    board: bestBoard,
    quality: scoreWordWaveBoard(bestBoard),
  });

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const letters = Array.from({length: WORD_WAVE_SIZE}, randomLetter);

    shuffle(hints)
      .slice(0, 4)
      .forEach(hint => {
        letters[hint.col] = hint.letter;
      });

    const candidateBoard = createBoardWithTopRow(
      board,
      letters,
    );
    const candidateScore = getStaticRefillForecastScore({
      board: candidateBoard,
      quality: scoreWordWaveBoard(candidateBoard),
    });

    if (candidateScore > bestScore) {
      bestBoard = candidateBoard;
      bestScore = candidateScore;
    }
  }

  return bestBoard;
};

// A new row arrives on top and everything shifts down one row. The new row is
// filled by the same word-supply routine as a refill, so the drop can't leave
// the player with nothing (or only used words) to find.
export const applyWordWaveTimedRowDrop = (
  board: WordWaveBoard,
  excludeWords?: Set<string>,
): WordWaveBoard => {
  const shiftedSlots: BoardSlots = [
    Array.from({length: WORD_WAVE_SIZE}, () => null),
    ...board.slice(0, WORD_WAVE_SIZE - 1),
  ];

  return supplyFreshSlots(
    shiftedSlots,
    {freshPositions: getFreshPositions(shiftedSlots)},
    board,
    excludeWords,
  ).board;
};

// Rows shown under the water before any real row has sunk. They are scenery
// only: never part of the playable board, never searched for words.
export const createWordWaveSunkRows = (count: number): WordWaveBoard =>
  Array.from({length: count}, () =>
    Array.from({length: WORD_WAVE_SIZE}, () => createTile(randomLetter())),
  );

export const getWordWaveArcadeScore = (wordLength: number) =>
  wordLength * 10 + Math.max(0, wordLength - 4) * 18;

export const getWordWavePressureValue = (wordLength: number) =>
  wordLength + Math.max(0, wordLength - 4);

// Number of distinct 3x3 zones the given moves physically span (1..9). A low
// count means every findable word is crammed into one corner of the board.
const getPlayableSpread = (moves: WordWaveMove[]) =>
  new Set(moves.flatMap(move => move.path.map(getLocationBucketKey))).size;

// Clears a found word and refills the board. `excludeWords` are the words the
// player already used this game: they can't be found again, so they are never
// injected and don't count towards the fresh-word supply. The refill is a
// handful of cheap rolls (see supplyFreshSlots), never the heavy deep refill,
// so it stays frame-affordable inline.
export const applyWordWaveTimedSelectionFast = (
  board: WordWaveBoard,
  path: WordWavePosition[],
  wordLength: number,
  excludeWords?: Set<string>,
): WordWaveTimedSelectionResult => {
  const refill = refillWordWaveBoardFast(board, path, excludeWords);

  return {
    board: refill.board,
    repairedCount: 0,
    pressureScore: getWordWavePressureValue(wordLength),
    arcadeScore: getWordWaveArcadeScore(wordLength),
    refillAttempts: refill.attempts,
  };
};

export const getMoveForPath = (
  board: WordWaveBoard,
  path: WordWavePosition[],
) =>
  isValidWordWaveSelection(board, path)
    ? {word: getWordFromPath(board, path), path}
    : null;

export const pathContainsPosition = (
  path: WordWavePosition[],
  position: WordWavePosition,
) => path.some(item => positionsEqual(item, position));

// Engine internals shared with the dev-only wordWaveAnalysis.ts. Not part of the
// public runtime API — do not import these from app code.
export const __internal = {
  getUniqueMovesByWord,
  getMoveCoverage,
  scoreWordWaveBoard,
  getStaticRefillForecastScore,
  directionKey,
  getLocationBucketKey,
  isDiagonalDirection,
  repairWordWaveBoard,
  createSmartTimedTopRow,
  getPlayableSpread,
  WORD_WAVE_PLAYABLE_MIN_WORD_LENGTH,
  WORD_WAVE_PLAYABLE_MAX_WORD_LENGTH,
};
