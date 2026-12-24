import { createDefaultInventory } from '../engine/pieces.ts';
import type {
  InventoryConfig,
  Puzzle,
  SolvedRecord,
  VehicleEdition,
  VehicleId,
} from '../engine/types.ts';

const KEYS = {
  inventory: 'rhs:inventory',
  edition: 'rhs:edition',
  nextCardNumber: 'rhs:nextCardNumber',
  solvedHistory: 'rhs:solvedHistory',
  printQueue: 'rhs:printQueue',
  currentPuzzleCode: 'rhs:currentPuzzleCode',
  showCoordinates: 'rhs:showCoordinates',
  qrBaseUrl: 'rhs:qrBaseUrl',
  colorScheme: 'color-scheme',
} as const;

export type ThemePreference = 'system' | 'light' | 'dark';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function loadInventory(): InventoryConfig {
  const raw = safeGet(KEYS.inventory);
  if (!raw) return createDefaultInventory();
  try {
    const parsed = JSON.parse(raw) as Partial<InventoryConfig>;
    if (!Array.isArray(parsed.enabledIds)) return createDefaultInventory();
    const enabled = parsed.enabledIds.filter(
      (id): id is VehicleId => typeof id === 'string',
    );
    if (!enabled.includes('X')) enabled.unshift('X');
    return {
      enabledIds: enabled,
      maxSmallCars:
        typeof parsed.maxSmallCars === 'number'
          ? Math.max(0, Math.min(11, Math.floor(parsed.maxSmallCars)))
          : 11,
      maxTrucks:
        typeof parsed.maxTrucks === 'number'
          ? Math.max(0, Math.min(4, Math.floor(parsed.maxTrucks)))
          : 4,
    };
  } catch {
    return createDefaultInventory();
  }
}

export function saveInventory(inv: InventoryConfig): void {
  safeSet(KEYS.inventory, JSON.stringify(inv));
}

export function loadVehicleEdition(): VehicleEdition {
  const raw = safeGet(KEYS.edition);
  return raw === 'vintage' ? 'vintage' : 'modern';
}

export function saveVehicleEdition(edition: VehicleEdition): void {
  safeSet(KEYS.edition, edition);
}

export function loadNextCardNumber(): number {
  const raw = safeGet(KEYS.nextCardNumber);
  if (!raw) return 41;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) || n < 1 ? 41 : n;
}

export function saveNextCardNumber(n: number): void {
  safeSet(KEYS.nextCardNumber, String(Math.max(1, Math.floor(n))));
}

export function loadSolvedHistory(): SolvedRecord[] {
  const raw = safeGet(KEYS.solvedHistory);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SolvedRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveSolvedHistory(history: SolvedRecord[]): void {
  safeSet(KEYS.solvedHistory, JSON.stringify(history));
}

export function loadPrintQueue(): Puzzle[] {
  const raw = safeGet(KEYS.printQueue);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Puzzle[]) : [];
  } catch {
    return [];
  }
}

export function savePrintQueue(queue: Puzzle[]): void {
  safeSet(KEYS.printQueue, JSON.stringify(queue));
}

export function loadCurrentPuzzleCode(): string | null {
  return safeGet(KEYS.currentPuzzleCode);
}

export function saveCurrentPuzzleCode(code: string): void {
  safeSet(KEYS.currentPuzzleCode, code);
}

export function loadShowCoordinates(): boolean {
  const raw = safeGet(KEYS.showCoordinates);
  return raw === null ? true : raw === 'true';
}

export function saveShowCoordinates(show: boolean): void {
  safeSet(KEYS.showCoordinates, String(show));
}

export function loadQrBaseUrl(): string {
  return safeGet(KEYS.qrBaseUrl) ?? '';
}

export function saveQrBaseUrl(url: string): void {
  safeSet(KEYS.qrBaseUrl, url.trim());
}

export function loadThemePreference(): ThemePreference {
  const raw = safeGet(KEYS.colorScheme);
  if (raw === 'light' || raw === 'dark') return raw;
  return 'system';
}

export function applyThemePreference(pref: ThemePreference): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (pref === 'system') {
    safeRemove(KEYS.colorScheme);
    if (meta) meta.setAttribute('content', 'light dark');
  } else {
    safeSet(KEYS.colorScheme, pref);
    if (meta) meta.setAttribute('content', pref);
  }
}

export function getResolvedSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
