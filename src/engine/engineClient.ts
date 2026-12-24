import type {
  Car,
  DifficultyTier,
  InventoryConfig,
  MoveRange,
  Puzzle,
  SolveResult,
} from './types.ts';
import type { WorkerRequest, WorkerResponse } from './worker.ts';

interface PendingSolve {
  resolve: (result: SolveResult) => void;
  reject: (err: Error) => void;
}

interface PendingGenerate {
  resolve: (puzzles: Puzzle[]) => void;
  reject: (err: Error) => void;
  onProgress?: (completed: number, total: number, latest?: Puzzle) => void;
}

export class EngineClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private solves = new Map<number, PendingSolve>();
  private generates = new Map<number, PendingGenerate>();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        this.handleMessage(event.data);
      };
      this.worker.onerror = (err) => {
        const error = new Error(err.message || 'Engine worker error');
        for (const p of this.solves.values()) p.reject(error);
        for (const p of this.generates.values()) p.reject(error);
        this.solves.clear();
        this.generates.clear();
      };
    }
    return this.worker;
  }

  private handleMessage(msg: WorkerResponse): void {
    if (msg.type === 'solveResult') {
      const pending = this.solves.get(msg.requestId);
      if (pending) {
        this.solves.delete(msg.requestId);
        pending.resolve(msg.result);
      }
      return;
    }

    if (msg.type === 'generateProgress') {
      const pending = this.generates.get(msg.requestId);
      if (pending?.onProgress) {
        pending.onProgress(msg.completed, msg.total, msg.latestPuzzle);
      }
      return;
    }

    if (msg.type === 'generateComplete') {
      const pending = this.generates.get(msg.requestId);
      if (pending) {
        this.generates.delete(msg.requestId);
        pending.resolve(msg.puzzles);
      }
    }
  }

  solve(cars: Car[], maxStates = 200000): Promise<SolveResult> {
    const worker = this.ensureWorker();
    const requestId = this.nextId++;
    return new Promise((resolve, reject) => {
      this.solves.set(requestId, { resolve, reject });
      const msg: WorkerRequest = { type: 'solve', requestId, cars, maxStates };
      worker.postMessage(msg);
    });
  }

  generateBatch(opts: {
    difficulties: DifficultyTier[];
    customRange?: MoveRange;
    inventory: InventoryConfig;
    excludeFingerprints: string[];
    startCardNumber?: number;
    maxTimePerCardMs?: number;
    onProgress?: (completed: number, total: number, latest?: Puzzle) => void;
  }): { promise: Promise<Puzzle[]>; requestId: number } {
    const worker = this.ensureWorker();
    const requestId = this.nextId++;
    const promise = new Promise<Puzzle[]>((resolve, reject) => {
      this.generates.set(requestId, {
        resolve,
        reject,
        onProgress: opts.onProgress,
      });
      const msg: WorkerRequest = {
        type: 'generateBatch',
        requestId,
        difficulties: opts.difficulties,
        customRange: opts.customRange,
        inventory: opts.inventory,
        excludeFingerprints: opts.excludeFingerprints,
        startCardNumber: opts.startCardNumber,
        maxTimePerCardMs: opts.maxTimePerCardMs,
      };
      worker.postMessage(msg);
    });
    return { promise, requestId };
  }

  cancelGenerate(requestId: number): void {
    this.generates.delete(requestId);
  }
}

export const engineClient = new EngineClient();
