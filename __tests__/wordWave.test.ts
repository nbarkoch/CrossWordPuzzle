import {
  applyWordWaveTimedRowDrop,
  applyWordWaveTimedSelectionFast,
  createWordWaveBoard,
  findWordWaveMoves,
  getMoveForPath,
  getWordFromPath,
  getWordWaveDictionary,
  getWordWaveSelectionPath,
  refillWordWaveBoard,
  WordWavePosition,
} from '../src/utils/wordWave';
import {
  searchWordWaveSurvivalCandidate,
  simulateWordWaveTimedGameplay,
  simulateWordWaveOpportunityHealth,
  simulateWordWaveSurvival,
} from '../src/utils/wordWaveAnalysis';

const isStraightPath = (path: WordWavePosition[]) => {
  if (path.length <= 2) {
    return true;
  }

  const dx = path[1].col - path[0].col;
  const dy = path[1].row - path[0].row;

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

const getLocationBucketKey = ({row, col}: WordWavePosition) =>
  `${Math.floor((row * 3) / 7)}:${Math.floor((col * 3) / 7)}`;

const getRepeatedCellPressure = (
  moves: ReturnType<typeof findWordWaveMoves>,
) => {
  const usage = new Map<string, number>();

  moves.forEach(move => {
    move.path.forEach(position => {
      const key = `${position.row}:${position.col}`;
      usage.set(key, (usage.get(key) ?? 0) + 1);
    });
  });

  return Math.max(...usage.values());
};

const getUniqueMovesByWord = (moves: ReturnType<typeof findWordWaveMoves>) => {
  const usedWords = new Set<string>();

  return moves.filter(move => {
    if (usedWords.has(move.word)) {
      return false;
    }

    usedWords.add(move.word);
    return true;
  });
};

const getFreshPositionsAfterClear = (removedPath: WordWavePosition[]) => {
  const removedByCol = new Map<number, number>();
  const freshPositions = new Set<string>();

  removedPath.forEach(position => {
    removedByCol.set(position.col, (removedByCol.get(position.col) ?? 0) + 1);
  });

  removedByCol.forEach((count, col) => {
    for (let row = 0; row < count; row += 1) {
      freshPositions.add(`${row}:${col}`);
    }
  });

  return freshPositions;
};

const getFreshOverlap = (
  move: ReturnType<typeof findWordWaveMoves>[number],
  freshPositions: Set<string>,
) =>
  move.path.filter(position => freshPositions.has(`${position.row}:${position.col}`))
    .length;

const isTopBandHorizontal = (
  move: ReturnType<typeof findWordWaveMoves>[number],
) => move.direction.dy === 0 && move.path.every(position => position.row <= 1);

const isMixedWithFreshCells = (
  move: ReturnType<typeof findWordWaveMoves>[number],
  freshPositions: Set<string>,
) => {
  const freshOverlap = getFreshOverlap(move, freshPositions);

  return freshOverlap > 0 && freshOverlap < move.path.length;
};

const getGoodCoverageStats = (moves: ReturnType<typeof findWordWaveMoves>) => {
  const goodCoveredCells = new Set<string>();
  const deepGarbageCells = [];

  moves.forEach(move => {
    if (move.word.length < 4) {
      return;
    }

    move.path.forEach(position => {
      goodCoveredCells.add(`${position.row}:${position.col}`);
    });
  });

  for (let row = 3; row < 7; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      if (!goodCoveredCells.has(`${row}:${col}`)) {
        deepGarbageCells.push({row, col});
      }
    }
  }

  return {
    goodCoveredCells: goodCoveredCells.size,
    deepGarbageCells: deepGarbageCells.length,
  };
};

const getNewMoves = (
  previousMoves: ReturnType<typeof findWordWaveMoves>,
  nextMoves: ReturnType<typeof findWordWaveMoves>,
) => {
  const previousWords = new Set(previousMoves.map(move => move.word));

  return nextMoves.filter(move => !previousWords.has(move.word));
};

it('finds only straight selectable word wave moves', () => {
  const board = createWordWaveBoard();
  const moves = findWordWaveMoves(board);

  expect(moves.length).toBeGreaterThan(0);
  moves.forEach(move => {
    expect(isStraightPath(move.path)).toBe(true);
    expect(getWordFromPath(board, move.path)).toBe(move.word);
  });
});

it('uses a readable 4-6 letter word wave dictionary', () => {
  const dictionary = getWordWaveDictionary();

  expect(dictionary.length).toBeGreaterThan(5000);
  expect(dictionary.every(word => word.length >= 4 && word.length <= 6)).toBe(
    true,
  );
  expect(dictionary.filter(word => word.length === 4).length).toBeGreaterThan(
    1200,
  );
  expect(dictionary.filter(word => word.length === 5).length).toBeGreaterThan(
    1800,
  );
  expect(dictionary.filter(word => word.length === 6).length).toBeGreaterThan(
    2100,
  );
  expect(dictionary).toEqual(
    expect.arrayContaining([
      'NAME',
      'EASY',
      'CATS',
      'BETTER',
      'SHRUB',
      'PIZZA',
      'EMAIL',
      'ONLINE',
    ]),
  );
  // Names, Scrabble-only words and adult words never appear on the board.
  expect(dictionary).toEqual(
    expect.not.arrayContaining([
      'JEFE',
      'GAGA',
      'SAE',
      'NAM',
      'HEIL',
      'MARC',
      'CORY',
      'LOCA',
      'HENRY',
      'DILDO',
      'SEXY',
      'NUDE',
      // Odd inflections and archaic forms of common words.
      'HAST',
      'OOHED',
      'GAOL',
      'HORSED',
      'PEACES',
      'JOHN',
    ]),
  );
  // Ordered most familiar first.
  expect(dictionary.indexOf('HOME')).toBeLessThan(dictionary.indexOf('SHRUB'));
  expect(dictionary.indexOf('WATER')).toBeLessThan(200);
});

it('accepts any real 3-7 letter word the player finds', () => {
  const rowBoard = (letters: string) => [
    letters.split('').map((letter, col) => ({id: `t${col}`, letter})),
  ];
  const rowPath = (length: number) =>
    Array.from({length}, (_, col) => ({row: 0, col}));

  // Not generation words, but real words: KITCHEN (7 letters), AALII (rare).
  expect(getMoveForPath(rowBoard('KITCHEN'), rowPath(7))?.word).toBe('KITCHEN');
  expect(getMoveForPath(rowBoard('AALIIXX'), rowPath(5))?.word).toBe('AALII');
  // Three-letter words count too (a bonus; the generator aims for 4+).
  expect(getMoveForPath(rowBoard('CATXXXX'), rowPath(3))?.word).toBe('CAT');
  // Non-words and 2-letter selections never do.
  expect(getMoveForPath(rowBoard('QXZVXXX'), rowPath(4))).toBeNull();
  expect(getMoveForPath(rowBoard('ATXXXXX'), rowPath(2))).toBeNull();
});

it('keeps the player supplied with fresh words through a whole game', () => {
  const available: number[] = [];

  for (let game = 0; game < 4; game += 1) {
    let board = createWordWaveBoard();
    const used = new Set<string>();

    for (let wave = 0; wave < 10; wave += 1) {
      for (let find = 0; find < 4; find += 1) {
        const moves = findWordWaveMoves(board).filter(
          move =>
            move.word.length >= 4 &&
            move.word.length <= 6 &&
            !used.has(move.word),
        );

        available.push(new Set(moves.map(move => move.word)).size);
        expect(moves.length).toBeGreaterThan(0);

        const move = moves[Math.floor(Math.random() * moves.length)];

        used.add(move.word);
        board = applyWordWaveTimedSelectionFast(
          board,
          move.path,
          move.word.length,
          used,
        ).board;
      }

      board = applyWordWaveTimedRowDrop(board, used);
    }
  }

  const sorted = [...available].sort((a, b) => a - b);

  expect(sorted[Math.floor(sorted.length / 2)]).toBeGreaterThanOrEqual(7);
  expect(available.filter(count => count < 4).length).toBeLessThanOrEqual(
    Math.ceil(available.length * 0.05),
  );
});

it('keeps familiar words on the board and new words off the cleared lane', () => {
  const dictionary = getWordWaveDictionary();
  const rank = new Map(dictionary.map((word, index) => [word, index]));
  const ranks: number[] = [];
  let newWords = 0;
  let gapWords = 0;

  for (let game = 0; game < 6; game += 1) {
    let board = createWordWaveBoard();
    const used = new Set<string>();

    for (let find = 0; find < 30; find += 1) {
      const before = findWordWaveMoves(board);
      const moves = before.filter(
        move =>
          move.word.length >= 4 && move.word.length <= 6 && !used.has(move.word),
      );

      if (moves.length === 0) {
        board = createWordWaveBoard(used);
        continue;
      }

      const move = moves[Math.floor(Math.random() * moves.length)];
      const fresh = getFreshPositionsAfterClear(move.path);
      const beforeWords = new Set(before.map(item => item.word));

      used.add(move.word);
      board = applyWordWaveTimedSelectionFast(
        board,
        move.path,
        move.word.length,
        used,
      ).board;

      getUniqueMovesByWord(findWordWaveMoves(board))
        .filter(item => !used.has(item.word))
        .forEach(item => {
          ranks.push(rank.get(item.word) ?? dictionary.length);

          if (beforeWords.has(item.word)) {
            return;
          }

          newWords += 1;

          const freshCount = getFreshOverlap(item, fresh);

          // Half or more of the word sits in the just-dropped tiles: a new
          // row / column handed out in the gap.
          if (freshCount >= 2 && freshCount * 2 >= item.path.length) {
            gapWords += 1;
          }
        });
    }
  }

  const sortedRanks = [...ranks].sort((a, b) => a - b);

  expect(sortedRanks[Math.floor(sortedRanks.length / 2)]).toBeLessThan(2500);
  // (In simulation the previous refill put about a third of its new words
  // on 2+ fresh tiles.)
  expect(gapWords / newWords).toBeLessThan(0.3);
});

it('injects a varied mix of words, not the alphabetically first ones', () => {
  const firstLetters = new Map<string, number>();
  let board = createWordWaveBoard();
  const used = new Set<string>();

  for (let find = 0; find < 120; find += 1) {
    const before = new Set(findWordWaveMoves(board).map(move => move.word));
    const moves = findWordWaveMoves(board).filter(
      move => move.word.length >= 4 && !used.has(move.word),
    );

    if (moves.length === 0) {
      board = createWordWaveBoard(used);
      continue;
    }

    const move = moves[Math.floor(Math.random() * moves.length)];

    used.add(move.word);
    board = applyWordWaveTimedSelectionFast(
      board,
      move.path,
      move.word.length,
      used,
    ).board;
    findWordWaveMoves(board)
      .filter(next => !before.has(next.word))
      .forEach(next =>
        firstLetters.set(next.word[0], (firstLetters.get(next.word[0]) ?? 0) + 1),
      );
  }

  const total = [...firstLetters.values()].reduce((sum, n) => sum + n, 0);
  const earlyAlphabet = ['A', 'B', 'C'].reduce(
    (sum, letter) => sum + (firstLetters.get(letter) ?? 0),
    0,
  );

  // A-C start roughly a fifth of English words; the old alphabetical scan
  // pushed far more of them in.
  expect(earlyAlphabet / total).toBeLessThan(0.3);
  expect(firstLetters.size).toBeGreaterThanOrEqual(16);
});

it('generates varied boards with diagonal and longer words', () => {
  const board = createWordWaveBoard();
  const moves = findWordWaveMoves(board);
  const locationBucketCount = new Set(
    moves.flatMap(move => move.path.map(getLocationBucketKey)),
  ).size;

  expect(moves.some(move => move.direction.dx !== 0 && move.direction.dy !== 0))
    .toBe(true);
  expect(moves.some(move => move.word.length >= 5)).toBe(true);
  expect(new Set(moves.map(move => `${move.direction.dx}:${move.direction.dy}`)).size)
    .toBeGreaterThanOrEqual(4);
  expect(locationBucketCount).toBeGreaterThanOrEqual(6);
  expect(getRepeatedCellPressure(moves)).toBeLessThanOrEqual(12);
});

it('does not refill most next words into the same obvious cleared lane', () => {
  const board = createWordWaveBoard();
  const move =
    findWordWaveMoves(board).find(
      candidate =>
        candidate.word.length >= 5 &&
        candidate.path.some(position => position.row <= 2),
    ) ?? findWordWaveMoves(board)[0];
  const result = refillWordWaveBoard(board, move.path, 8, 320);
  const freshPositions = getFreshPositionsAfterClear(move.path);
  const removedRows = new Set(move.path.map(position => position.row));
  const removedCols = new Set(move.path.map(position => position.col));
  const uniqueMoves = getUniqueMovesByWord(findWordWaveMoves(result.board));
  const freshDominatedMoves = uniqueMoves.filter(candidate => {
    const freshOverlap = getFreshOverlap(candidate, freshPositions);
    return freshOverlap > 0 && freshOverlap / candidate.path.length >= 0.5;
  });
  const sameClearedLaneMoves = uniqueMoves.filter(candidate => {
    if (
      candidate.direction.dy === 0 &&
      candidate.path.some(position => removedRows.has(position.row))
    ) {
      return true;
    }

    return (
      candidate.direction.dx === 0 &&
      candidate.path.some(position => removedCols.has(position.col))
    );
  });
  const topBandHorizontalMoves = uniqueMoves.filter(isTopBandHorizontal);
  const shortMoves = uniqueMoves.filter(candidate => candidate.word.length <= 3);
  const longDeepMoves = uniqueMoves.filter(
    candidate =>
      candidate.word.length >= 5 &&
      candidate.path.some(position => position.row >= 3),
  );

  expect(uniqueMoves.length).toBeGreaterThanOrEqual(8);
  // Boards are generated from common words, but 3-letter tile triples are still
  // often valid, so short words run higher than with the old themed dictionary
  // (observed ~0.5 of unique moves). This guardrail catches degenerate floods.
  expect(shortMoves.length).toBeLessThanOrEqual(
    Math.max(3, Math.floor(uniqueMoves.length * 0.72)),
  );
  expect(longDeepMoves.length).toBeGreaterThanOrEqual(2);
  expect(freshDominatedMoves.length).toBeLessThanOrEqual(
    Math.max(3, Math.floor(uniqueMoves.length * 0.35)),
  );
  expect(sameClearedLaneMoves.length).toBeLessThanOrEqual(
    Math.max(5, Math.floor(uniqueMoves.length * 0.5)),
  );
  expect(topBandHorizontalMoves.length).toBeLessThanOrEqual(
    Math.max(2, Math.floor(uniqueMoves.length * 0.22)),
  );
  expect(
    uniqueMoves.some(
      candidate =>
        candidate.direction.dx !== 0 &&
        candidate.direction.dy !== 0 &&
        candidate.path.some(position => position.row >= 3),
    ),
  ).toBe(true);
  expect(
    longDeepMoves.length > 0,
  ).toBe(true);
  expect(
    uniqueMoves.some(candidate =>
      isMixedWithFreshCells(candidate, freshPositions),
    ) || longDeepMoves.length >= 3,
  ).toBe(true);
});

it('keeps board continuity after repeated clears', () => {
  let board = createWordWaveBoard();

  for (let step = 0; step < 16; step += 1) {
    const moves = findWordWaveMoves(board);
    const selectedMove =
      moves.find(
        move =>
          move.word.length >= 5 &&
          move.direction.dx !== 0 &&
          move.direction.dy !== 0,
      ) ??
      moves.find(move => move.word.length >= 5) ??
      moves[0];

    expect(selectedMove).toBeTruthy();

    const removedIds = new Set(
      selectedMove.path.map(position => board[position.row][position.col].id),
    );
    const originalLettersById = new Map<string, string>();

    board.forEach(row => {
      row.forEach(tile => {
        originalLettersById.set(tile.id, tile.letter);
      });
    });

    const result = refillWordWaveBoard(board, selectedMove.path);
    board = result.board;

    const nextMoves = findWordWaveMoves(board);

    let repairedSurvivorChanges = 0;

    board.forEach(row => {
      row.forEach(tile => {
        if (removedIds.has(tile.id) || !originalLettersById.has(tile.id)) {
          return;
        }

        if (tile.letter !== originalLettersById.get(tile.id)) {
          repairedSurvivorChanges += 1;
        }
      });
    });
    expect(repairedSurvivorChanges).toBeLessThanOrEqual(
      result.repairedCount ?? 0,
    );
    expect(result.repairedCount ?? 0).toBeLessThanOrEqual(3);
    expect(nextMoves.length).toBeGreaterThan(0);
  }
});

it('keeps useful word coverage after repeated clears', () => {
  let board = createWordWaveBoard();

  for (let step = 0; step < 12; step += 1) {
    const moves = findWordWaveMoves(board);
    const selectedMove =
      moves.find(
        move =>
          move.word.length >= 5 &&
          move.direction.dx !== 0 &&
          move.direction.dy !== 0,
      ) ??
      moves.find(move => move.word.length >= 5) ??
      moves[0];

    expect(selectedMove).toBeTruthy();

    board = refillWordWaveBoard(board, selectedMove.path).board;

    const coverage = getGoodCoverageStats(findWordWaveMoves(board));

    expect(coverage.goodCoveredCells).toBeGreaterThanOrEqual(18);
    expect(coverage.deepGarbageCells).toBeLessThanOrEqual(18);
  }
});

it('refill preserves surviving tile letters except bounded repairs', () => {
  const board = createWordWaveBoard();
  const move = findWordWaveMoves(board)[0];
  const previousMoves = findWordWaveMoves(board);
  const removedIds = new Set(
    move.path.map(position => board[position.row][position.col].id),
  );
  const originalLettersById = new Map<string, string>();

  board.forEach(row => {
    row.forEach(tile => {
      originalLettersById.set(tile.id, tile.letter);
    });
  });

  const result = refillWordWaveBoard(board, move.path);

  let repairedSurvivorChanges = 0;
  const repairedSurvivorIds = new Set<string>();

  result.board.forEach(row => {
    row.forEach(tile => {
      if (removedIds.has(tile.id) || !originalLettersById.has(tile.id)) {
        return;
      }

      if (tile.letter !== originalLettersById.get(tile.id)) {
        repairedSurvivorChanges += 1;
        repairedSurvivorIds.add(tile.id);
      }
    });
  });

  expect(repairedSurvivorChanges).toBeLessThanOrEqual(
    result.repairedCount ?? 0,
  );
  expect(result.repairedCount ?? 0).toBeLessThanOrEqual(3);

  getNewMoves(previousMoves, findWordWaveMoves(result.board)).forEach(newMove => {
    const repairedOverlap = newMove.path.filter(position =>
      repairedSurvivorIds.has(result.board[position.row][position.col].id),
    ).length;

    expect(
      newMove.word.length <= 4 && repairedOverlap >= 2,
    ).toBe(false);
    expect(repairedOverlap / newMove.path.length).toBeLessThan(0.45);
  });
});

const maybeReportIt = process.env.WORD_WAVE_REPORT === '1' ? it : it.skip;

maybeReportIt(
  'prints word wave score health over 30 simulated 100-step runs',
  () => {
    const report = simulateWordWaveOpportunityHealth(6, 5, 100);

    console.log(JSON.stringify(report, null, 2));

    expect(report.runs).toBe(30);
    expect(report.averageInitialScore).toBeGreaterThan(0);
    expect(Number.isFinite(report.averageScoreRetention)).toBe(true);
  },
  180000,
);

maybeReportIt(
  'prints timed word wave player profile report',
  () => {
    const seconds = Number(process.env.WORD_WAVE_TIMED_SECONDS ?? 120);
    const runs = Number(process.env.WORD_WAVE_TIMED_RUNS ?? 12);
    const rowDropSeconds = Number(process.env.WORD_WAVE_ROW_DROP_SECONDS ?? 10);
    const report = simulateWordWaveTimedGameplay(seconds, runs, rowDropSeconds);

    console.log(JSON.stringify(report, null, 2));

    expect(report.seconds).toBe(seconds);
    expect(report.profiles).toHaveLength(3);
    expect(report.profiles[0].averageWordsFound).toBeGreaterThan(0);
  },
  180000,
);

it('simulates 100-star survival across valid user choices', () => {
  const board = createWordWaveBoard();
  const report = simulateWordWaveSurvival(board, 100, 3, 24, 0);

  expect(report.branchesChecked).toBeGreaterThan(0);
  expect(report.minMoves).toBeGreaterThan(0);
  expect(report.deadBranches).toBe(0);
});

it('measures strict-rule survival over multiple boards', () => {
  const report = searchWordWaveSurvivalCandidate(4, 100, 3, 24, 0);

  expect(report.boardsChecked).toBe(4);
  expect(report.bestReport.minMoves).toBeGreaterThan(0);
});

it('builds selection paths from one start cell in a straight direction', () => {
  const board = createWordWaveBoard();
  const move = findWordWaveMoves(board)[0];
  const path = getWordWaveSelectionPath(
    move.path[0],
    move.path[move.path.length - 1],
  );

  expect(path).toEqual(move.path);
  expect(getWordFromPath(board, path)).toBe(move.word);
  expect(getMoveForPath(board, path)?.word).toBe(move.word);
});
