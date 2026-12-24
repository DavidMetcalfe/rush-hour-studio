import { generatePuzzle } from './generator.ts';
import { solve } from './solver.ts';
import type {
  Car,
  DifficultyTier,
  InventoryConfig,
  MoveRange,
  Puzzle,
  SolveResult,
} from './types.ts';

export type WorkerRequest =
  | {
      type: 'solve';
      requestId: number;
      cars: Car[];
      maxStates?: number;
    }
  | {
      type: 'generateBatch';
      requestId: number;
      difficulties: DifficultyTier[];
      customRange?: MoveRange;
      inventory: InventoryConfig;
      excludeFingerprints: string[];
      startCardNumber?: number;
      maxTimePerCardMs?: number;
    };

export type WorkerResponse =
  | {
      type: 'solveResult';
      requestId: number;
      result: SolveResult;
    }
  | {
      type: 'generateProgress';
      requestId: number;
      completed: number;
      total: number;
      latestPuzzle?: Puzzle;
    }
  | {
      type: 'generateComplete';
      requestId: number;
      puzzles: Puzzle[];
    };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'solve') {
    const result = solve(msg.cars, msg.maxStates ?? 200000);
    const resp: WorkerResponse = {
      type: 'solveResult',
      requestId: msg.requestId,
      result,
    };
    ctx.postMessage(resp);
    return;
  }

  if (msg.type === 'generateBatch') {
    const puzzles: Puzzle[] = [];
    const seen = new Set<string>(msg.excludeFingerprints);
    const total = msg.difficulties.length;

    for (let i = 0; i < total; i++) {
      const diff = msg.difficulties[i];
      const cardNum =
        msg.startCardNumber !== undefined ? msg.startCardNumber + i : undefined;

      const puzzle = generatePuzzle({
        difficulty: diff,
        customRange: msg.customRange,
        inventory: msg.inventory,
        excludeFingerprints: Array.from(seen),
        cardNumber: cardNum,
        maxTimeMs: msg.maxTimePerCardMs,
      });

      if (puzzle) {
        seen.add(puzzle.fingerprint);
        puzzles.push(puzzle);
      }

      const progress: WorkerResponse = {
        type: 'generateProgress',
        requestId: msg.requestId,
        completed: i + 1,
        total,
        latestPuzzle: puzzle ?? undefined,
      };
      ctx.postMessage(progress);
    }

    const done: WorkerResponse = {
      type: 'generateComplete',
      requestId: msg.requestId,
      puzzles,
    };
    ctx.postMessage(done);
  }
};
