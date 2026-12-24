export type VehicleId =
  | 'X'
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'O'
  | 'P'
  | 'Q'
  | 'R';

export type VehicleEdition = 'modern' | 'vintage';

export interface VehicleDef {
  id: VehicleId;
  name: string;
  fullLabel: string;
  shortLabel: string;
  length: 2 | 3;
  color: string;
  stroke: string;
  textColor: string;
  bwFill: string;
  isRed?: boolean;
  isLight?: boolean;
}

export interface Car {
  id: VehicleId;
  row: number;
  col: number;
  length: 2 | 3;
  isHorizontal: boolean;
}

export type MoveDir = 'L' | 'R' | 'U' | 'D';

export interface Move {
  carIndex: number;
  id: VehicleId;
  dir: MoveDir;
  dist: number;
}

export type CoreDifficulty =
  | 'beginner'
  | 'intermediate'
  | 'advanced'
  | 'expert'
  | 'grandmaster';

export type DifficultyTier = CoreDifficulty | 'custom';

export interface MoveRange {
  min: number;
  max: number;
}

export const DIFFICULTY_RANGES: Record<CoreDifficulty, MoveRange> = {
  beginner: { min: 4, max: 9 },
  intermediate: { min: 10, max: 15 },
  advanced: { min: 16, max: 22 },
  expert: { min: 23, max: 29 },
  grandmaster: { min: 30, max: 60 },
};

export const DIFFICULTY_LABELS: Record<CoreDifficulty, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  expert: 'Expert',
  grandmaster: 'Grandmaster',
};

export interface InventoryConfig {
  enabledIds: VehicleId[];
  maxSmallCars: number; // 0..11 (excluding Red Car X)
  maxTrucks: number; // 0..4
}

export interface SolveResult {
  solvable: boolean;
  moves: number; // -1 if unsolvable or limit exceeded
  steps: number; // total unit-cell steps
  solution: Move[];
  usedCarIndices: number[];
  statesExplored: number;
  hitLimit: boolean;
}

export interface Puzzle {
  id: string;
  code: string;
  fingerprint: string;
  cardNumber?: number;
  title?: string;
  creator?: string;
  cars: Car[];
  optimalMoves: number;
  optimalSteps: number;
  solution: Move[];
  usedCarIndices: number[];
  difficulty: CoreDifficulty;
  createdAt: number;
}

export interface SolvedRecord {
  code: string;
  fingerprint: string;
  cardNumber?: number;
  difficulty: CoreDifficulty;
  optimalMoves: number;
  solvedAt: number;
  title?: string;
}
