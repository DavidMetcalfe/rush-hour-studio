import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/print.css';

import { decodePuzzle } from './engine/codec.ts';
import { getActiveEdition, setActiveEdition } from './engine/pieces.ts';
import { solve } from './engine/solver.ts';
import type { InventoryConfig, Puzzle, SolvedRecord } from './engine/types.ts';
import {
  applyThemePreference,
  loadCurrentPuzzleCode,
  loadInventory,
  loadNextCardNumber,
  loadPrintQueue,
  loadShowCoordinates,
  loadSolvedHistory,
  loadVehicleEdition,
  saveCurrentPuzzleCode,
  saveInventory,
  saveNextCardNumber,
  savePrintQueue,
  saveShowCoordinates,
  saveSolvedHistory,
  saveVehicleEdition,
} from './state/storage.ts';
import { createHistoryDialog, createSettingsDialog } from './ui/dialogs.ts';
import { createMakerView } from './ui/makerView.ts';
import { createPlayView } from './ui/playView.ts';
import { createPrintView } from './ui/printView.ts';

type TabId = 'play' | 'print' | 'maker';

let inventory: InventoryConfig = loadInventory();
setActiveEdition(loadVehicleEdition());
let nextCardNumber = loadNextCardNumber();
let solvedHistory: SolvedRecord[] = loadSolvedHistory();
let printQueue: Puzzle[] = loadPrintQueue();
let showCoordinates = loadShowCoordinates();

const app = document.getElementById('app')!;
app.innerHTML = `
  <div class="app-shell">
    <header class="app-header">
      <div class="header-inner">
        <div class="brand">
          <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#E63946"></rect>
            <rect x="5" y="11" width="22" height="10" rx="3" fill="#ffffff"></rect>
            <rect x="18" y="13" width="6" height="6" rx="1.5" fill="#E63946" opacity="0.35"></rect>
          </svg>
          <div>
            <h1 class="brand-title">Rush Hour Studio</h1>
            <div class="brand-sub">6×6 Tabletop Companion &amp; Card Studio</div>
          </div>
        </div>

        <nav class="primary-nav" aria-label="Primary">
          <button type="button" class="nav-tab" data-tab="play" aria-selected="true">Play &amp; Refer</button>
          <button type="button" class="nav-tab" data-tab="print" aria-selected="false">
            Deck &amp; Print
            <span class="nav-badge" id="header-queue-badge" hidden>0</span>
          </button>
          <button type="button" class="nav-tab" data-tab="maker" aria-selected="false">Puzzle Maker</button>
        </nav>

        <div class="header-actions">
          <button type="button" class="edition-pill" id="edition-indicator-btn" title="Switch between Modern and Vintage vehicle colors">
            <span class="edition-dots" aria-hidden="true">
              <span class="edition-dot" id="edition-dot-1"></span>
              <span class="edition-dot" id="edition-dot-2"></span>
            </span>
            <span id="edition-indicator-label">Modern Set</span>
          </button>
          <button type="button" class="btn btn-sm btn-subtle" id="open-history-btn">History</button>
          <button type="button" class="btn btn-sm" id="open-settings-btn">Box &amp; Settings</button>
        </div>
      </div>
    </header>

    <main id="main-content" class="app-main" tabindex="-1"></main>

    <div class="toast-banner" id="toast-banner" role="status" aria-live="polite"></div>
  </div>
`;

const mainEl = document.getElementById('main-content')!;
const queueBadge = document.getElementById('header-queue-badge')!;
const editionBtn = document.getElementById('edition-indicator-btn')!;
const editionLabel = document.getElementById('edition-indicator-label')!;
const editionDot1 = document.getElementById('edition-dot-1')!;
const editionDot2 = document.getElementById('edition-dot-2')!;
const toastEl = document.getElementById('toast-banner')!;
let toastTimer: number | null = null;

const syncEditionIndicator = () => {
  const isVintage = getActiveEdition() === 'vintage';
  editionLabel.textContent = isVintage ? 'Vintage Set' : 'Modern Set';
  editionDot1.style.background = isVintage ? '#262A34' : '#B0BECE';
  editionDot2.style.background = isVintage ? '#D8C19E' : '#F4F3EE';
  editionBtn.setAttribute(
    'aria-label',
    `Vehicle color set: ${isVintage ? 'Vintage' : 'Modern'}. Open Box and Settings to switch between Modern and Vintage.`,
  );
};

const notify = (msg: string) => {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove('visible');
  }, 2600);
};

const syncQueueBadge = () => {
  queueBadge.textContent = String(printQueue.length);
  queueBadge.hidden = printQueue.length === 0;
};

const addToPrintQueue = (puzzle: Puzzle) => {
  if (printQueue.some((p) => p.code === puzzle.code)) {
    notify('That puzzle is already in your Print Queue');
    return;
  }
  printQueue = [...printQueue, puzzle];
  savePrintQueue(printQueue);
  syncQueueBadge();
  printView.refreshQueue();
  notify('Added to Print Queue');
};

const queueFromCode = (code: string) => {
  const decoded = decodePuzzle(code);
  if (!decoded) return;
  const res = solve(decoded.cars, 200000);
  if (!res.solvable) return;
  addToPrintQueue({
    id: `hist-${Date.now()}`,
    code,
    fingerprint: '',
    cardNumber: decoded.cardNumber,
    title: decoded.title,
    creator: decoded.creator,
    cars: decoded.cars,
    optimalMoves: res.moves,
    optimalSteps: res.steps,
    solution: res.solution,
    usedCarIndices: res.usedCarIndices,
    difficulty:
      res.moves <= 9
        ? 'beginner'
        : res.moves <= 15
          ? 'intermediate'
          : res.moves <= 22
            ? 'advanced'
            : res.moves <= 29
              ? 'expert'
              : 'grandmaster',
    createdAt: Date.now(),
  });
};

const playView = createPlayView({
  getInventory: () => inventory,
  getShowCoordinates: () => showCoordinates,
  getNextCardNumber: () => nextCardNumber,
  getSolvedHistory: () => solvedHistory,
  onRecordSolved: (puzzle) => {
    const rec: SolvedRecord = {
      code: puzzle.code,
      fingerprint: puzzle.fingerprint,
      cardNumber: puzzle.cardNumber,
      difficulty: puzzle.difficulty,
      optimalMoves: puzzle.optimalMoves,
      solvedAt: Date.now(),
      title: puzzle.title,
    };
    solvedHistory = [...solvedHistory, rec];
    saveSolvedHistory(solvedHistory);
    if (puzzle.cardNumber && puzzle.cardNumber >= nextCardNumber) {
      nextCardNumber = puzzle.cardNumber + 1;
      saveNextCardNumber(nextCardNumber);
    }
  },
  onAddToQueue: addToPrintQueue,
  onSaveCurrentCode: saveCurrentPuzzleCode,
  onNotify: notify,
});

const printView = createPrintView({
  getInventory: () => inventory,
  getShowCoordinates: () => showCoordinates,
  getNextCardNumber: () => nextCardNumber,
  getSolvedHistory: () => solvedHistory,
  getPrintQueue: () => printQueue,
  onRemoveFromQueue: (idx) => {
    printQueue = printQueue.filter((_, i) => i !== idx);
    savePrintQueue(printQueue);
    syncQueueBadge();
    printView.refreshQueue();
  },
  onMoveQueueItem: (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= printQueue.length) return;
    const copy = printQueue.slice();
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    printQueue = copy;
    savePrintQueue(printQueue);
    printView.refreshQueue();
  },
  onClearQueue: () => {
    printQueue = [];
    savePrintQueue(printQueue);
    syncQueueBadge();
    printView.refreshQueue();
  },
  onNotify: notify,
});

const makerView = createMakerView({
  getShowCoordinates: () => showCoordinates,
  onPlayPuzzle: (puzzle) => {
    switchTab('play');
    playView.loadPuzzle(puzzle, true);
  },
  onAddToQueue: addToPrintQueue,
  onNotify: notify,
});

mainEl.appendChild(playView.element);
mainEl.appendChild(printView.element);
mainEl.appendChild(makerView.element);

const settingsDialog = createSettingsDialog({
  getInventory: () => inventory,
  setInventory: (inv) => {
    inventory = inv;
    saveInventory(inv);
  },
  getEdition: () => getActiveEdition(),
  setEdition: (edition) => {
    setActiveEdition(edition);
    saveVehicleEdition(edition);
    syncEditionIndicator();
    playView.refreshSettings();
    makerView.refreshSettings();
    printView.refreshSettings();
  },
  getShowCoordinates: () => showCoordinates,
  setShowCoordinates: (show) => {
    showCoordinates = show;
    saveShowCoordinates(show);
    playView.refreshSettings();
    makerView.refreshSettings();
    printView.refreshSettings();
  },
  getNextCardNumber: () => nextCardNumber,
  setNextCardNumber: (n) => {
    nextCardNumber = n;
    saveNextCardNumber(n);
  },
  onNotify: notify,
});

const historyDialog = createHistoryDialog({
  getHistory: () => solvedHistory,
  onClearHistory: () => {
    solvedHistory = [];
    saveSolvedHistory(solvedHistory);
    notify('Solved history cleared');
  },
  onOpenCode: (code) => {
    switchTab('play');
    playView.loadCode(code);
  },
  onQueueCode: queueFromCode,
});

document.body.appendChild(settingsDialog.element);
document.body.appendChild(historyDialog.element);

const navTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.nav-tab'));
const switchTab = (tab: TabId) => {
  navTabs.forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === tab));
  });
  playView.element.hidden = tab !== 'play';
  printView.element.hidden = tab !== 'print';
  makerView.element.hidden = tab !== 'maker';
  if (tab === 'play') playView.onActivated();
  else if (tab === 'print') printView.onActivated();
  else if (tab === 'maker') makerView.onActivated();
};

navTabs.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab as TabId));
});

editionBtn.addEventListener('click', () => settingsDialog.open());
document.getElementById('open-settings-btn')!.addEventListener('click', () => settingsDialog.open());
document.getElementById('open-history-btn')!.addEventListener('click', () => historyDialog.open());

// Cross-tab color-scheme sync
window.addEventListener('storage', (ev) => {
  if (ev.key === 'color-scheme') {
    const val = ev.newValue;
    applyThemePreference(val === 'light' || val === 'dark' ? val : 'system');
  }
});

// Handle direct QR hash links (#p=...)
const loadFromHash = (): boolean => {
  const hash = location.hash;
  if (!hash.startsWith('#p=')) return false;
  const code = hash.slice(3);
  if (!code) return false;
  return playView.loadCode(code);
};

window.addEventListener('hashchange', () => {
  if (loadFromHash()) switchTab('play');
});

syncEditionIndicator();
syncQueueBadge();
switchTab('play');

// Boot priority: 1) URL hash QR code, 2) last saved puzzle, 3) fresh Card #41
if (!loadFromHash()) {
  const savedCode = loadCurrentPuzzleCode();
  if (!savedCode || !playView.loadCode(savedCode)) {
    playView.generateNew();
  }
}
