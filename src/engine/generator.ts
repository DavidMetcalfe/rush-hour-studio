import { computeFingerprint, encodePuzzle } from './codec.ts';
import { SMALL_CAR_IDS, TRUCK_IDS, VEHICLES } from './pieces.ts';
import {
  BOARD_SIZE,
  EXIT_ROW,
  GOAL_COL,
  decodeKeyToCars,
  exploreClusterReverseBfs,
  getDifficultyForMoves,
  solve,
} from './solver.ts';
import type {
  Car,
  CoreDifficulty,
  DifficultyTier,
  InventoryConfig,
  MoveRange,
  Puzzle,
  VehicleId,
} from './types.ts';
import { DIFFICULTY_RANGES } from './types.ts';

export interface GenerateOptions {
  difficulty: DifficultyTier;
  customRange?: MoveRange;
  inventory: InventoryConfig;
  excludeFingerprints?: string[];
  cardNumber?: number;
  maxTimeMs?: number;
  seed?: number;
}

function createRng(seed?: number): () => number {
  if (seed === undefined) return Math.random;
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function getAvailablePieces(inventory: InventoryConfig): {
  smallIds: VehicleId[];
  truckIds: VehicleId[];
} {
  const enabledSet = new Set(inventory.enabledIds);
  const smallIds = SMALL_CAR_IDS.filter((id) => enabledSet.has(id));
  const truckIds = TRUCK_IDS.filter((id) => enabledSet.has(id));
  return { smallIds, truckIds };
}

/** Track signature of non-red cars (ignores sliding position along axis and color IDs). */
function layoutSig(cars: Car[]): string {
  const parts: string[] = [];
  for (let i = 1; i < cars.length; i++) {
    const c = cars[i];
    parts.push((c.isHorizontal ? `H${c.row}` : `V${c.col}`) + c.length);
  }
  parts.sort();
  return parts.join('|');
}

function makeGrid(cars: Car[]): Int8Array[] {
  const g = Array.from({ length: BOARD_SIZE }, () => new Int8Array(BOARD_SIZE).fill(-1));
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    for (let s = 0; s < c.length; s++) {
      g[c.isHorizontal ? c.row : c.row + s][c.isHorizontal ? c.col + s : c.col] = i;
    }
  }
  return g;
}

function canPlace(g: Int8Array[], r: number, c: number, len: 2 | 3, h: boolean): boolean {
  if (h && r === EXIT_ROW) return false;
  if (h) {
    if (c + len > BOARD_SIZE) return false;
    for (let s = 0; s < len; s++) {
      if (g[r][c + s] !== -1) return false;
    }
  } else {
    if (r + len > BOARD_SIZE) return false;
    for (let s = 0; s < len; s++) {
      if (g[r + s][c] !== -1) return false;
    }
  }
  return true;
}

function allValidPlacements(
  g: Int8Array[],
  len: 2 | 3,
): Array<{ r: number; c: number; h: boolean }> {
  const list: Array<{ r: number; c: number; h: boolean }> = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (canPlace(g, r, c, len, true)) list.push({ r, c, h: true });
      if (canPlace(g, r, c, len, false)) list.push({ r, c, h: false });
    }
  }
  return list;
}

function buildRandomSolvedLayout(
  inventory: InventoryConfig,
  targetMid: number,
  rng: () => number,
): Car[] {
  const { smallIds, truckIds } = getAvailablePieces(inventory);
  const maxSmall = Math.max(0, Math.min(smallIds.length, inventory.maxSmallCars));
  const maxTrucks = Math.max(0, Math.min(truckIds.length, inventory.maxTrucks));

  let wantSmall: number;
  let wantTrucks: number;
  if (targetMid <= 9) {
    wantSmall = Math.min(maxSmall, 3 + Math.floor(rng() * 4)); // 3..6
    wantTrucks = Math.min(maxTrucks, 1 + Math.floor(rng() * 2)); // 1..2
  } else if (targetMid <= 15) {
    wantSmall = Math.min(maxSmall, 5 + Math.floor(rng() * 4)); // 5..8
    wantTrucks = Math.min(maxTrucks, 2 + Math.floor(rng() * 2)); // 2..3
  } else {
    // Hard / Expert / Grandmaster: sweet spot of 2-4 trucks + 7-10 small cars
    wantTrucks = Math.min(maxTrucks, 2 + Math.floor(rng() * 3)); // 2..4
    wantSmall = Math.min(maxSmall, 7 + Math.floor(rng() * 4)); // 7..10
  }

  const chosenSmall = shuffle(smallIds, rng).slice(0, wantSmall);
  const chosenTrucks = shuffle(truckIds, rng).slice(0, wantTrucks);

  const cars: Car[] = [
    { id: 'X', row: EXIT_ROW, col: GOAL_COL, length: 2, isHorizontal: true },
  ];
  const g = makeGrid(cars);

  const pool: Array<{ id: VehicleId; len: 2 | 3 }> = [
    ...chosenTrucks.map((id) => ({ id, len: 3 as const })),
    ...chosenSmall.map((id) => ({ id, len: 2 as const })),
  ];

  for (const item of pool) {
    const slots = allValidPlacements(g, item.len);
    if (slots.length === 0) continue;
    const pick = slots[Math.floor(rng() * slots.length)];
    const idx = cars.length;
    cars.push({
      id: item.id,
      row: pick.r,
      col: pick.c,
      length: item.len,
      isHorizontal: pick.h,
    });
    for (let s = 0; s < item.len; s++) {
      g[pick.h ? pick.r : pick.r + s][pick.h ? pick.c + s : pick.c] = idx;
    }
  }

  return cars;
}

/**
 * Single-car mutation respecting inventory limits for hill-climbing.
 */
function mutateSolvedLayout(
  baseCars: Car[],
  inventory: InventoryConfig,
  rng: () => number,
): Car[] | null {
  const cars = baseCars.map((c) => ({ ...c }));
  cars[0].col = GOAL_COL;
  const { smallIds, truckIds } = getAvailablePieces(inventory);
  const maxSmall = Math.max(0, Math.min(smallIds.length, inventory.maxSmallCars));
  const maxTrucks = Math.max(0, Math.min(truckIds.length, inventory.maxTrucks));

  const act = rng();
  if (cars.length > 3 && act < 0.7) {
    // Relocate 1 non-red car to a new valid slot
    const idx = 1 + Math.floor(rng() * (cars.length - 1));
    const removed = cars.splice(idx, 1)[0];
    const g = makeGrid(cars);
    const slots = allValidPlacements(g, removed.length);
    if (slots.length === 0) return null;
    const pick = slots[Math.floor(rng() * slots.length)];
    cars.push({ ...removed, row: pick.r, col: pick.c, isHorizontal: pick.h });
    return cars;
  }

  if (cars.length < 15 && act < 0.88) {
    // Add 1 unused piece from inventory
    const usedIds = new Set(cars.map((c) => c.id));
    const curSmall = cars.filter((c) => c.id !== 'X' && c.length === 2).length;
    const curTrucks = cars.filter((c) => c.length === 3).length;
    const pool: VehicleId[] = [];
    if (curSmall < maxSmall) {
      pool.push(...smallIds.filter((id) => !usedIds.has(id)));
    }
    if (curTrucks < maxTrucks) {
      pool.push(...truckIds.filter((id) => !usedIds.has(id)));
    }
    if (pool.length === 0) return null;
    const id = pool[Math.floor(rng() * pool.length)];
    const len = VEHICLES[id].length;
    const g = makeGrid(cars);
    const slots = allValidPlacements(g, len);
    if (slots.length === 0) return null;
    const pick = slots[Math.floor(rng() * slots.length)];
    cars.push({ id, row: pick.r, col: pick.c, length: len, isHorizontal: pick.h });
    return cars;
  }

  if (cars.length > 6) {
    // Remove 1 non-red car
    const idx = 1 + Math.floor(rng() * (cars.length - 1));
    cars.splice(idx, 1);
    return cars;
  }

  return null;
}

/**
 * Removes purely decorative unmoved cars whose removal does not reduce optimalMoves.
 * Preserves structural blocker cars that never move but force detours.
 */
function pruneRedundantCars(
  cars: Car[],
  baseMoves: number,
  targetMin: number,
  targetMax: number,
): Car[] {
  let current = cars.slice();
  let changed = true;

  while (changed) {
    changed = false;
    const res = solve(current, 120000);
    if (!res.solvable) break;
    const usedSet = new Set(res.usedCarIndices);

    for (let i = current.length - 1; i >= 1; i--) {
      if (usedSet.has(i)) continue;
      const test = current.slice(0, i).concat(current.slice(i + 1));
      const testRes = solve(test, 120000);
      if (
        testRes.solvable &&
        testRes.moves >= baseMoves &&
        testRes.moves >= targetMin &&
        testRes.moves <= targetMax
      ) {
        current = test;
        baseMoves = testRes.moves;
        changed = true;
        break;
      }
    }
  }

  return current;
}

function buildPuzzle(
  cars: Car[],
  res: ReturnType<typeof solve>,
  cardNumber?: number,
): Puzzle {
  const difficulty: CoreDifficulty = getDifficultyForMoves(res.moves);
  const code = encodePuzzle(cars, cardNumber !== undefined ? { cardNumber } : undefined);
  const fingerprint = computeFingerprint(cars);
  return {
    id: `${fingerprint}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    code,
    fingerprint,
    cardNumber,
    cars,
    optimalMoves: res.moves,
    optimalSteps: res.steps,
    solution: res.solution,
    usedCarIndices: res.usedCarIndices,
    difficulty,
    createdAt: Date.now(),
  };
}

function pickBestStateIndexInRange(
  cluster: NonNullable<ReturnType<typeof exploreClusterReverseBfs>>,
  min: number,
  max: number,
  rng: () => number,
): number {
  let chosenIdx = -1;
  let chosenScore = -1;
  const stride = cluster.count > 6000 ? Math.floor(cluster.count / 6000) : 1;

  for (let idx = 0; idx < cluster.count; idx += stride) {
    const d = cluster.dists[idx];
    if (d < min || d > max) continue;
    const xCol = cluster.keys[idx] & 7;
    const startBonus = xCol <= 1 ? 3 : xCol === 2 ? 1.5 : 0;
    const score = d + startBonus + rng() * 0.5;
    if (score > chosenScore) {
      chosenScore = score;
      chosenIdx = idx;
    }
  }

  const md = cluster.dists[cluster.maxIdx];
  if (md >= min && md <= max) {
    const xCol = cluster.keys[cluster.maxIdx] & 7;
    const startBonus = xCol <= 1 ? 3 : xCol === 2 ? 1.5 : 0;
    const score = md + startBonus + 0.25;
    if (score > chosenScore) {
      chosenIdx = cluster.maxIdx;
    }
  }

  return chosenIdx;
}

export function generatePuzzle(opts: GenerateOptions): Puzzle | null {
  const rng = createRng(opts.seed);
  const range: MoveRange =
    opts.difficulty === 'custom' && opts.customRange
      ? {
          min: Math.max(1, Math.min(60, opts.customRange.min)),
          max: Math.max(
            Math.max(1, opts.customRange.min),
            Math.min(80, opts.customRange.max),
          ),
        }
      : DIFFICULTY_RANGES[opts.difficulty === 'custom' ? 'advanced' : opts.difficulty];

  const { min, max } = range;
  const targetMid = Math.round((min + Math.min(max, 45)) / 2);
  const exclude = new Set(opts.excludeFingerprints ?? []);
  const startTime = Date.now();
  const maxTimeMs = opts.maxTimeMs ?? (min >= 30 ? 7000 : min >= 23 ? 4000 : 2200);
  const maxClusterStates = 8000;

  const fallback: { best: { cars: Car[]; moves: number; dist: number } | null } = {
    best: null,
  };

  function tryFinalizeCluster(
    cluster: NonNullable<ReturnType<typeof exploreClusterReverseBfs>>,
    solvedBase: Car[],
  ): Puzzle | null {
    const chosenIdx = pickBestStateIndexInRange(cluster, min, max, rng);
    if (chosenIdx === -1) {
      const distOff =
        cluster.maxDist < min ? min - cluster.maxDist : cluster.maxDist - max;
      if (!fallback.best || distOff < fallback.best.dist) {
        const fbCars = decodeKeyToCars(cluster.keys[cluster.maxIdx], solvedBase);
        const fbRes = solve(fbCars, 200000);
        if (fbRes.solvable && fbRes.moves >= 1) {
          const fp = computeFingerprint(fbCars);
          if (!exclude.has(fp)) {
            const exactDistOff =
              fbRes.moves < min
                ? min - fbRes.moves
                : fbRes.moves > max
                  ? fbRes.moves - max
                  : 0;
            if (!fallback.best || exactDistOff < fallback.best.dist) {
              fallback.best = { cars: fbCars, moves: fbRes.moves, dist: exactDistOff };
            }
          }
        }
      }
      return null;
    }

    const candidateCars = decodeKeyToCars(cluster.keys[chosenIdx], solvedBase);
    const exactRes = solve(candidateCars, 200000);
    if (!exactRes.solvable || exactRes.moves < min || exactRes.moves > max) {
      if (exactRes.solvable && exactRes.moves >= 1) {
        const distOff =
          exactRes.moves < min ? min - exactRes.moves : exactRes.moves - max;
        if (!fallback.best || distOff < fallback.best.dist) {
          const fp = computeFingerprint(candidateCars);
          if (!exclude.has(fp)) {
            fallback.best = { cars: candidateCars, moves: exactRes.moves, dist: distOff };
          }
        }
      }
      return null;
    }

    const pruned = pruneRedundantCars(candidateCars, exactRes.moves, min, max);
    const prunedRes = solve(pruned, 200000);
    if (!prunedRes.solvable) return null;

    const fp = computeFingerprint(pruned);
    if (exclude.has(fp)) return null;

    return buildPuzzle(pruned, prunedRes, opts.cardNumber);
  }

  // Fast random solved-layout search for Beginner / Intermediate / easy Advanced
  if (min < 20) {
    let attempts = 0;
    while (attempts < 4000 && Date.now() - startTime < maxTimeMs) {
      attempts++;
      const solvedBase = buildRandomSolvedLayout(opts.inventory, targetMid, rng);
      if (solvedBase.length < 2) continue;
      const cluster = exploreClusterReverseBfs(solvedBase, maxClusterStates);
      if (!cluster || cluster.maxDist < Math.min(4, min)) continue;
      const puzzle = tryFinalizeCluster(cluster, solvedBase);
      if (puzzle) return puzzle;
    }
  } else {
    // Hill-climbing + goal-rebasing + sideways plateau moves for Hard / Expert / Grandmaster
    const seen = new Set<string>();
    while (Date.now() - startTime < maxTimeMs) {
      // Seed restart with best of 12 quick random solved layouts
      let curCars: Car[] | null = null;
      let curCl: ReturnType<typeof exploreClusterReverseBfs> = null;
      let curDist = -1;

      for (let k = 0; k < 12; k++) {
        const c = buildRandomSolvedLayout(opts.inventory, targetMid, rng);
        if (c.length < 2) continue;
        const cl = exploreClusterReverseBfs(c, maxClusterStates);
        if (!cl) continue;
        if (cl.maxDist >= min) {
          const puzzle = tryFinalizeCluster(cl, c);
          if (puzzle) return puzzle;
        }
        if (cl.maxDist > curDist) {
          curDist = cl.maxDist;
          curCars = c;
          curCl = cl;
        }
      }

      if (!curCars || !curCl) continue;
      seen.add(layoutSig(curCars));

      let stale = 0;
      while (stale < 50 && Date.now() - startTime < maxTimeMs) {
        // 55% of the time rebase onto a random goal state from current cluster
        let baseCars = curCars;
        if (curCl.count > 1 && rng() < 0.55) {
          for (let tries = 0; tries < 10; tries++) {
            const ri = Math.floor(rng() * curCl.count);
            if (curCl.dists[ri] === 0) {
              baseCars = decodeKeyToCars(curCl.keys[ri], curCars);
              break;
            }
          }
        }

        const next = mutateSolvedLayout(baseCars, opts.inventory, rng);
        if (!next) {
          stale++;
          continue;
        }

        const sig = layoutSig(next);
        if (seen.has(sig)) {
          stale++;
          continue;
        }
        seen.add(sig);

        const cl = exploreClusterReverseBfs(next, maxClusterStates);
        if (!cl) {
          stale++;
          continue;
        }

        if (cl.maxDist >= min) {
          const puzzle = tryFinalizeCluster(cl, next);
          if (puzzle) return puzzle;
        }

        if (cl.maxDist > curDist) {
          curCars = next;
          curCl = cl;
          curDist = cl.maxDist;
          stale = 0;
        } else if (cl.maxDist === curDist && curDist >= 15 && rng() < 0.35) {
          curCars = next;
          curCl = cl;
          stale++;
        } else {
          stale++;
        }
      }
    }
  }

  if (!fallback.best) return null;
  const finalRes = solve(fallback.best.cars, 250000);
  if (!finalRes.solvable) return null;
  return buildPuzzle(fallback.best.cars, finalRes, opts.cardNumber);
}
