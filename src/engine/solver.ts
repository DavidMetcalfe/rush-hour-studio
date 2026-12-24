import { VEHICLES } from './pieces.ts';
import type { Car, CoreDifficulty, Move, MoveDir, SolveResult } from './types.ts';

export const BOARD_SIZE = 6;
export const EXIT_ROW = 2;
export const GOAL_COL = 4;

// Precomputed 8^i for packing up to 17 cars (3 bits each -> 51 bits < MAX_SAFE_INTEGER)
export const POW8: number[] = [];
for (let i = 0; i < 18; i++) {
  POW8.push(Math.pow(8, i));
}

const LO_SHIFT_DIV = 1073741824; // 2^30 (cars 0..9 in low 30 bits, cars 10..16 in high bits)
const LO_MASK = 0x3fffffff;

const DIR_CHARS: MoveDir[] = ['L', 'R', 'U', 'D'];
const DIR_ARROWS: Record<MoveDir, string> = {
  L: '←',
  R: '→',
  U: '↑',
  D: '↓',
};
const DIR_WORDS: Record<MoveDir, string> = {
  L: 'left',
  R: 'right',
  U: 'up',
  D: 'down',
};

export function cellBitLo(r: number, c: number): number {
  return r < 3 ? 1 << (r * 6 + c) : 0;
}

export function cellBitHi(r: number, c: number): number {
  return r >= 3 ? 1 << ((r - 3) * 6 + c) : 0;
}

export function packMove(carIndex: number, dirCode: number, dist: number): number {
  return (carIndex << 4) | (dirCode << 2) | (dist - 1);
}

export function unpackMove(packed: number, cars: Car[]): Move {
  const carIndex = packed >>> 4;
  const dirCode = (packed >>> 2) & 3;
  const dist = (packed & 3) + 1;
  return {
    carIndex,
    id: cars[carIndex].id,
    dir: DIR_CHARS[dirCode],
    dist,
  };
}

export interface CompiledCars {
  n: number;
  isHoriz: Uint8Array;
  fixed: Uint8Array; // row if horiz, col if vert
  len: Uint8Array;
  maxPos: Uint8Array; // 6 - len
  maskLo: Int32Array[]; // maskLo[i][p]
  maskHi: Int32Array[]; // maskHi[i][p]
  cellLo: Int32Array[]; // single cell mask along car's line: cellLo[i][q] for q in 0..5
  cellHi: Int32Array[];
}

export function compileCars(cars: Car[]): CompiledCars {
  const n = cars.length;
  const isHoriz = new Uint8Array(n);
  const fixed = new Uint8Array(n);
  const len = new Uint8Array(n);
  const maxPos = new Uint8Array(n);
  const maskLo: Int32Array[] = new Array(n);
  const maskHi: Int32Array[] = new Array(n);
  const cellLo: Int32Array[] = new Array(n);
  const cellHi: Int32Array[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const c = cars[i];
    const h = c.isHorizontal ? 1 : 0;
    const f = h ? c.row : c.col;
    const l = c.length;
    const mp = BOARD_SIZE - l;
    isHoriz[i] = h;
    fixed[i] = f;
    len[i] = l;
    maxPos[i] = mp;

    const cLo = new Int32Array(BOARD_SIZE);
    const cHi = new Int32Array(BOARD_SIZE);
    for (let q = 0; q < BOARD_SIZE; q++) {
      if (h) {
        cLo[q] = cellBitLo(f, q);
        cHi[q] = cellBitHi(f, q);
      } else {
        cLo[q] = cellBitLo(q, f);
        cHi[q] = cellBitHi(q, f);
      }
    }
    cellLo[i] = cLo;
    cellHi[i] = cHi;

    const mLo = new Int32Array(mp + 1);
    const mHi = new Int32Array(mp + 1);
    for (let p = 0; p <= mp; p++) {
      let lo = 0;
      let hi = 0;
      for (let s = 0; s < l; s++) {
        lo |= cLo[p + s];
        hi |= cHi[p + s];
      }
      mLo[p] = lo;
      mHi[p] = hi;
    }
    maskLo[i] = mLo;
    maskHi[i] = mHi;
  }

  return { n, isHoriz, fixed, len, maxPos, maskLo, maskHi, cellLo, cellHi };
}

export function encodeCarsKey(cars: Car[]): number {
  let key = 0;
  for (let i = 0; i < cars.length; i++) {
    const p = cars[i].isHorizontal ? cars[i].col : cars[i].row;
    key += p * POW8[i];
  }
  return key;
}

export function decodeKeyToCars(key: number, template: Car[]): Car[] {
  const loKey = key & LO_MASK;
  const hiKey = Math.floor(key / LO_SHIFT_DIV);
  const out = new Array<Car>(template.length);
  for (let i = 0; i < template.length; i++) {
    const c = template[i];
    const p = i < 10 ? (loKey >>> (i * 3)) & 7 : (hiKey >>> ((i - 10) * 3)) & 7;
    out[i] = {
      id: c.id,
      row: c.isHorizontal ? c.row : p,
      col: c.isHorizontal ? p : c.col,
      length: c.length,
      isHorizontal: c.isHorizontal,
    };
  }
  return out;
}

export function validateCars(cars: Car[]): { valid: boolean; error?: string } {
  if (cars.length === 0) {
    return { valid: false, error: 'Add the Red Car (X) to row 3.' };
  }
  const red = cars[0];
  if (red.id !== 'X') {
    return { valid: false, error: 'Red Car (X) must be the first vehicle.' };
  }
  if (!red.isHorizontal || red.row !== EXIT_ROW || red.length !== 2) {
    return { valid: false, error: 'Red Car (X) must be horizontal on row 3.' };
  }
  if (cars.length > 17) {
    return { valid: false, error: 'Too many vehicles on the board.' };
  }

  let lo = 0;
  let hi = 0;
  const seenIds = new Set<string>();
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (seenIds.has(c.id)) {
      return { valid: false, error: `Duplicate vehicle ${c.id}.` };
    }
    seenIds.add(c.id);
    if (c.row < 0 || c.col < 0) {
      return { valid: false, error: `Vehicle ${c.id} is out of bounds.` };
    }
    if (c.isHorizontal && c.col + c.length > BOARD_SIZE) {
      return { valid: false, error: `Vehicle ${c.id} extends past the right edge.` };
    }
    if (!c.isHorizontal && c.row + c.length > BOARD_SIZE) {
      return { valid: false, error: `Vehicle ${c.id} extends past the bottom edge.` };
    }
    if (c.isHorizontal && c.row >= BOARD_SIZE) {
      return { valid: false, error: `Vehicle ${c.id} is out of bounds.` };
    }
    if (!c.isHorizontal && c.col >= BOARD_SIZE) {
      return { valid: false, error: `Vehicle ${c.id} is out of bounds.` };
    }
    for (let s = 0; s < c.length; s++) {
      const r = c.isHorizontal ? c.row : c.row + s;
      const col = c.isHorizontal ? c.col + s : c.col;
      const bLo = cellBitLo(r, col);
      const bHi = cellBitHi(r, col);
      if ((lo & bLo) !== 0 || (hi & bHi) !== 0) {
        return { valid: false, error: `Vehicle ${c.id} overlaps another vehicle.` };
      }
      lo |= bLo;
      hi |= bHi;
    }
  }
  return { valid: true };
}

export function getDifficultyForMoves(moves: number): CoreDifficulty {
  if (moves <= 9) return 'beginner';
  if (moves <= 15) return 'intermediate';
  if (moves <= 22) return 'advanced';
  if (moves <= 29) return 'expert';
  return 'grandmaster';
}

export function applyMove(cars: Car[], move: Move): Car[] {
  const out = cars.map((c) => ({ ...c }));
  const car = out[move.carIndex];
  if (!car) return out;
  if (move.dir === 'L') car.col -= move.dist;
  else if (move.dir === 'R') car.col += move.dist;
  else if (move.dir === 'U') car.row -= move.dist;
  else if (move.dir === 'D') car.row += move.dist;
  return out;
}

export function getCarSlideBounds(
  cars: Car[],
  carIndex: number,
): { minPos: number; maxPos: number } {
  const car = cars[carIndex];
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < cars.length; i++) {
    if (i === carIndex) continue;
    const c = cars[i];
    for (let s = 0; s < c.length; s++) {
      const r = c.isHorizontal ? c.row : c.row + s;
      const col = c.isHorizontal ? c.col + s : c.col;
      lo |= cellBitLo(r, col);
      hi |= cellBitHi(r, col);
    }
  }

  const startPos = car.isHorizontal ? car.col : car.row;
  let minPos = startPos;
  while (minPos > 0) {
    const r = car.isHorizontal ? car.row : minPos - 1;
    const col = car.isHorizontal ? minPos - 1 : car.col;
    if ((lo & cellBitLo(r, col)) !== 0 || (hi & cellBitHi(r, col)) !== 0) break;
    minPos--;
  }

  let maxPos = startPos;
  const limit = BOARD_SIZE - car.length;
  while (maxPos < limit) {
    const r = car.isHorizontal ? car.row : maxPos + car.length;
    const col = car.isHorizontal ? maxPos + car.length : car.col;
    if ((lo & cellBitLo(r, col)) !== 0 || (hi & cellBitHi(r, col)) !== 0) break;
    maxPos++;
  }

  return { minPos, maxPos };
}

export function formatMoveNotation(move: Move): string {
  return `${VEHICLES[move.id].shortLabel}${DIR_ARROWS[move.dir]}${move.dist}`;
}

export function formatMoveHuman(move: Move): string {
  const def = VEHICLES[move.id];
  const spaceWord = move.dist === 1 ? 'space' : 'spaces';
  return `Slide ${def.name} ${DIR_WORDS[move.dir]} ${move.dist} ${spaceWord}`;
}

function growFloat64(
  arr: Float64Array<ArrayBuffer>,
  newSize: number,
): Float64Array<ArrayBuffer> {
  const next = new Float64Array(newSize);
  next.set(arr);
  return next;
}

function growInt32(
  arr: Int32Array<ArrayBuffer>,
  newSize: number,
): Int32Array<ArrayBuffer> {
  const next = new Int32Array(newSize);
  next.set(arr);
  return next;
}

export function solve(cars: Car[], maxStates = 250000): SolveResult {
  const check = validateCars(cars);
  if (!check.valid) {
    return {
      solvable: false,
      moves: -1,
      steps: 0,
      solution: [],
      usedCarIndices: [],
      statesExplored: 0,
      hitLimit: false,
    };
  }

  const startKey = encodeCarsKey(cars);
  if (cars[0].col === GOAL_COL) {
    return {
      solvable: true,
      moves: 0,
      steps: 0,
      solution: [],
      usedCarIndices: [],
      statesExplored: 1,
      hitLimit: false,
    };
  }

  const compiled = compileCars(cars);
  const { n, isHoriz, len, maxPos, maskLo, maskHi, cellLo, cellHi } = compiled;
  const posArr = new Uint8Array(n);

  let cap = 4096;
  let qKeys = new Float64Array(cap);
  let qParent = new Int32Array(cap);
  let qMove = new Int32Array(cap);
  let qDist = new Int32Array(cap);

  const visited = new Set<number>();
  visited.add(startKey);
  qKeys[0] = startKey;
  qParent[0] = -1;
  qMove[0] = -1;
  qDist[0] = 0;

  let head = 0;
  let tail = 1;
  let goalIdx = -1;

  while (head < tail) {
    const key = qKeys[head];
    const dist = qDist[head];
    const loKey = key & LO_MASK;
    const hiKey = Math.floor(key / LO_SHIFT_DIV);

    let occLo = 0;
    let occHi = 0;
    for (let i = 0; i < n; i++) {
      const p = i < 10 ? (loKey >>> (i * 3)) & 7 : (hiKey >>> ((i - 10) * 3)) & 7;
      posArr[i] = p;
      occLo |= maskLo[i][p];
      occHi |= maskHi[i][p];
    }

    for (let i = 0; i < n; i++) {
      const p = posArr[i];
      const l = len[i];
      const mp = maxPos[i];
      const cLo = cellLo[i];
      const cHi = cellHi[i];
      const stepPow = POW8[i];
      const negDir = isHoriz[i] ? 0 : 2; // L or U
      const posDir = isHoriz[i] ? 1 : 3; // R or D

      // Slide negative (left / up)
      for (let d = 1; d <= p; d++) {
        const q = p - d;
        if ((occLo & cLo[q]) !== 0 || (occHi & cHi[q]) !== 0) break;
        const nextKey = key - d * stepPow;
        if (!visited.has(nextKey)) {
          visited.add(nextKey);
          if (tail >= cap) {
            const newCap = Math.min(cap * 2, maxStates + 64);
            if (newCap <= cap) {
              return {
                solvable: false,
                moves: -1,
                steps: 0,
                solution: [],
                usedCarIndices: [],
                statesExplored: visited.size,
                hitLimit: true,
              };
            }
            cap = newCap;
            qKeys = growFloat64(qKeys, cap);
            qParent = growInt32(qParent, cap);
            qMove = growInt32(qMove, cap);
            qDist = growInt32(qDist, cap);
          }
          qKeys[tail] = nextKey;
          qParent[tail] = head;
          qMove[tail] = packMove(i, negDir, d);
          qDist[tail] = dist + 1;
          tail++;
          if (visited.size >= maxStates) {
            return {
              solvable: false,
              moves: -1,
              steps: 0,
              solution: [],
              usedCarIndices: [],
              statesExplored: visited.size,
              hitLimit: true,
            };
          }
        }
      }

      // Slide positive (right / down)
      for (let d = 1; d <= mp - p; d++) {
        const q = p + l - 1 + d;
        if ((occLo & cLo[q]) !== 0 || (occHi & cHi[q]) !== 0) break;
        const nextKey = key + d * stepPow;
        if (!visited.has(nextKey)) {
          if (i === 0 && p + d === GOAL_COL) {
            if (tail >= cap) {
              cap = cap * 2;
              qKeys = growFloat64(qKeys, cap);
              qParent = growInt32(qParent, cap);
              qMove = growInt32(qMove, cap);
              qDist = growInt32(qDist, cap);
            }
            qKeys[tail] = nextKey;
            qParent[tail] = head;
            qMove[tail] = packMove(i, posDir, d);
            qDist[tail] = dist + 1;
            goalIdx = tail;
            tail++;
            visited.add(nextKey);
            break;
          }
          visited.add(nextKey);
          if (tail >= cap) {
            const newCap = Math.min(cap * 2, maxStates + 64);
            if (newCap <= cap) {
              return {
                solvable: false,
                moves: -1,
                steps: 0,
                solution: [],
                usedCarIndices: [],
                statesExplored: visited.size,
                hitLimit: true,
              };
            }
            cap = newCap;
            qKeys = growFloat64(qKeys, cap);
            qParent = growInt32(qParent, cap);
            qMove = growInt32(qMove, cap);
            qDist = growInt32(qDist, cap);
          }
          qKeys[tail] = nextKey;
          qParent[tail] = head;
          qMove[tail] = packMove(i, posDir, d);
          qDist[tail] = dist + 1;
          tail++;
          if (visited.size >= maxStates) {
            return {
              solvable: false,
              moves: -1,
              steps: 0,
              solution: [],
              usedCarIndices: [],
              statesExplored: visited.size,
              hitLimit: true,
            };
          }
        }
      }

      if (goalIdx !== -1) break;
    }

    if (goalIdx !== -1) break;
    head++;
  }

  if (goalIdx === -1) {
    return {
      solvable: false,
      moves: -1,
      steps: 0,
      solution: [],
      usedCarIndices: [],
      statesExplored: visited.size,
      hitLimit: false,
    };
  }

  const movesCount = qDist[goalIdx];
  const solution = new Array<Move>(movesCount);
  let cur = goalIdx;
  let steps = 0;
  const usedSet = new Set<number>();

  for (let k = movesCount - 1; k >= 0; k--) {
    const move = unpackMove(qMove[cur], cars);
    solution[k] = move;
    steps += move.dist;
    usedSet.add(move.carIndex);
    cur = qParent[cur];
  }

  return {
    solvable: true,
    moves: movesCount,
    steps,
    solution,
    usedCarIndices: Array.from(usedSet).sort((a, b) => a - b),
    statesExplored: visited.size,
    hitLimit: false,
  };
}

/**
 * Explores the connected component from a solved starting state (X.col === 4)
 * and runs a multi-source reverse BFS from ALL discovered goal states.
 * Returns the distance table and state keys for finding maximum-distance puzzles.
 */
export interface ClusterResult {
  keys: Float64Array;
  dists: Int32Array;
  count: number;
  maxDist: number;
  maxIdx: number;
  complete: boolean;
}

export function exploreClusterReverseBfs(
  cars: Car[],
  maxStates = 25000,
): ClusterResult | null {
  const startKey = encodeCarsKey(cars);
  const compiled = compileCars(cars);
  const { n, len, maxPos, maskLo, maskHi, cellLo, cellHi } = compiled;
  const posArr = new Uint8Array(n);

  let cap = Math.min(4096, maxStates + 64);
  let keys = new Float64Array(cap);
  const keyToIdx = new Map<number, number>();
  const goalIndices: number[] = [];

  keyToIdx.set(startKey, 0);
  keys[0] = startKey;
  if (cars[0].col === GOAL_COL) goalIndices.push(0);

  let head = 0;
  let tail = 1;
  let complete = true;

  // Phase 1: Discover connected component
  while (head < tail) {
    const key = keys[head];
    const loKey = key & LO_MASK;
    const hiKey = Math.floor(key / LO_SHIFT_DIV);

    let occLo = 0;
    let occHi = 0;
    for (let i = 0; i < n; i++) {
      const p = i < 10 ? (loKey >>> (i * 3)) & 7 : (hiKey >>> ((i - 10) * 3)) & 7;
      posArr[i] = p;
      occLo |= maskLo[i][p];
      occHi |= maskHi[i][p];
    }

    for (let i = 0; i < n; i++) {
      const p = posArr[i];
      const l = len[i];
      const mp = maxPos[i];
      const cLo = cellLo[i];
      const cHi = cellHi[i];
      const stepPow = POW8[i];

      for (let d = 1; d <= p; d++) {
        const q = p - d;
        if ((occLo & cLo[q]) !== 0 || (occHi & cHi[q]) !== 0) break;
        const nextKey = key - d * stepPow;
        if (!keyToIdx.has(nextKey)) {
          if (tail >= maxStates) {
            complete = false;
            break;
          }
          if (tail >= cap) {
            cap = Math.min(cap * 2, maxStates + 64);
            keys = growFloat64(keys, cap);
          }
          keyToIdx.set(nextKey, tail);
          keys[tail] = nextKey;
          if ((nextKey & 7) === GOAL_COL) goalIndices.push(tail);
          tail++;
        }
      }
      if (!complete) break;

      for (let d = 1; d <= mp - p; d++) {
        const q = p + l - 1 + d;
        if ((occLo & cLo[q]) !== 0 || (occHi & cHi[q]) !== 0) break;
        const nextKey = key + d * stepPow;
        if (!keyToIdx.has(nextKey)) {
          if (tail >= maxStates) {
            complete = false;
            break;
          }
          if (tail >= cap) {
            cap = Math.min(cap * 2, maxStates + 64);
            keys = growFloat64(keys, cap);
          }
          keyToIdx.set(nextKey, tail);
          keys[tail] = nextKey;
          if ((nextKey & 7) === GOAL_COL) goalIndices.push(tail);
          tail++;
        }
      }
      if (!complete) break;
    }

    if (!complete) break;
    head++;
  }

  if (goalIndices.length === 0) return null;

  // Phase 2: Multi-source BFS seeded from ALL discovered goal states at dist = 0
  const count = tail;
  const dists = new Int32Array(count);
  dists.fill(-1);
  const queue = new Int32Array(count);
  let qHead = 0;
  let qTail = 0;

  for (let g = 0; g < goalIndices.length; g++) {
    const idx = goalIndices[g];
    dists[idx] = 0;
    queue[qTail++] = idx;
  }

  let maxDist = 0;
  let maxIdx = goalIndices[0];

  while (qHead < qTail) {
    const curIdx = queue[qHead++];
    const curDist = dists[curIdx];
    const key = keys[curIdx];
    const loKey = key & LO_MASK;
    const hiKey = Math.floor(key / LO_SHIFT_DIV);

    let occLo = 0;
    let occHi = 0;
    for (let i = 0; i < n; i++) {
      const p = i < 10 ? (loKey >>> (i * 3)) & 7 : (hiKey >>> ((i - 10) * 3)) & 7;
      posArr[i] = p;
      occLo |= maskLo[i][p];
      occHi |= maskHi[i][p];
    }

    for (let i = 0; i < n; i++) {
      const p = posArr[i];
      const l = len[i];
      const mp = maxPos[i];
      const cLo = cellLo[i];
      const cHi = cellHi[i];
      const stepPow = POW8[i];

      for (let d = 1; d <= p; d++) {
        const q = p - d;
        if ((occLo & cLo[q]) !== 0 || (occHi & cHi[q]) !== 0) break;
        const nextIdx = keyToIdx.get(key - d * stepPow);
        if (nextIdx !== undefined && dists[nextIdx] === -1) {
          const nd = curDist + 1;
          dists[nextIdx] = nd;
          queue[qTail++] = nextIdx;
          if (nd > maxDist) {
            maxDist = nd;
            maxIdx = nextIdx;
          }
        }
      }

      for (let d = 1; d <= mp - p; d++) {
        const q = p + l - 1 + d;
        if ((occLo & cLo[q]) !== 0 || (occHi & cHi[q]) !== 0) break;
        const nextIdx = keyToIdx.get(key + d * stepPow);
        if (nextIdx !== undefined && dists[nextIdx] === -1) {
          const nd = curDist + 1;
          dists[nextIdx] = nd;
          queue[qTail++] = nextIdx;
          if (nd > maxDist) {
            maxDist = nd;
            maxIdx = nextIdx;
          }
        }
      }
    }
  }

  return { keys, dists, count, maxDist, maxIdx, complete };
}
