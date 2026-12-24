import { computeFingerprint, encodePuzzle } from '../engine/codec.ts';
import { engineClient } from '../engine/engineClient.ts';
import { ALL_VEHICLE_IDS, VEHICLES } from '../engine/pieces.ts';
import { BOARD_SIZE, EXIT_ROW, getDifficultyForMoves, validateCars } from '../engine/solver.ts';
import type { Car, Puzzle, VehicleId } from '../engine/types.ts';
import { DIFFICULTY_LABELS } from '../engine/types.ts';
import { renderInteractiveBoard } from './boardRenderer.ts';

export interface MakerViewContext {
  getShowCoordinates: () => boolean;
  onPlayPuzzle: (puzzle: Puzzle) => void;
  onAddToQueue: (puzzle: Puzzle) => void;
  onNotify: (msg: string) => void;
}

export function createMakerView(ctx: MakerViewContext): {
  element: HTMLElement;
  refreshSettings: () => void;
  onActivated: () => void;
} {
  const root = document.createElement('section');
  root.className = 'maker-layout';
  root.setAttribute('aria-label', 'Puzzle Maker');

  let cars: Car[] = [
    { id: 'X', row: EXIT_ROW, col: 1, length: 2, isHorizontal: true },
    { id: 'O', row: 0, col: 3, length: 3, isHorizontal: false },
  ];
  let selectedId: VehicleId = 'A';
  let isHorizontal = true;
  let title = '';
  let creator = '';
  let solveToken = 0;
  let lastSolvedMoves: number | null = null;
  let lastSolvedSteps = 0;
  let lastSolution: Puzzle['solution'] = [];
  let lastUsed: number[] = [];
  let solveTimer: number | null = null;

  root.innerHTML = `
    <div class="board-stage">
      <div class="board-stage-header">
        <div>
          <h2 style="font-size:1.2rem;font-weight:800;letter-spacing:-0.02em;">Puzzle Maker</h2>
          <p style="font-size:0.82rem;color:var(--text-muted);">Click a square to place the selected vehicle. Right-click a car to remove it.</p>
        </div>
        <button type="button" class="btn btn-sm" id="maker-orient-btn" aria-pressed="true">Horizontal (R)</button>
      </div>
      <div class="board-svg-container" id="maker-board"></div>
      <div class="solver-status-box" id="maker-solver-status" aria-live="polite">
        <span>Checking solvability...</span>
      </div>
    </div>

    <div class="play-sidebar">
      <div class="panel">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-block-end:8px;">
          <span class="section-label" style="margin:0;">Select Vehicle</span>
          <button type="button" class="btn btn-sm btn-subtle" id="maker-remove-selected">Remove Selected</button>
        </div>
        <div class="palette-grid" id="maker-palette"></div>
      </div>

      <div class="panel" style="display:flex;flex-direction:column;gap:12px;">
        <div class="section-label" style="margin:0;">Card Details (Optional)</div>
        <div class="field-row">
          <label for="maker-title">Puzzle Name</label>
          <input id="maker-title" class="text-input" type="text" placeholder="e.g. Liam's Mega Trap" maxlength="40" />
        </div>
        <div class="field-row">
          <label for="maker-creator">Created By</label>
          <input id="maker-creator" class="text-input" type="text" placeholder="e.g. Liam" maxlength="24" />
        </div>
      </div>

      <div class="panel panel-tight">
        <div class="action-grid">
          <button type="button" class="btn btn-primary span-2" id="maker-play-btn">Test Play Puzzle</button>
          <button type="button" class="btn" id="maker-queue-btn">Save to Print Queue</button>
          <button type="button" class="btn" id="maker-copy-btn">Copy Share Link</button>
          <button type="button" class="btn btn-subtle span-2" id="maker-clear-btn">Clear Board (Keep Red Car)</button>
        </div>
      </div>
    </div>
  `;

  const boardEl = root.querySelector<HTMLElement>('#maker-board')!;
  const paletteEl = root.querySelector<HTMLElement>('#maker-palette')!;
  const statusEl = root.querySelector<HTMLElement>('#maker-solver-status')!;
  const orientBtn = root.querySelector<HTMLButtonElement>('#maker-orient-btn')!;
  const removeBtn = root.querySelector<HTMLButtonElement>('#maker-remove-selected')!;
  const titleInput = root.querySelector<HTMLInputElement>('#maker-title')!;
  const creatorInput = root.querySelector<HTMLInputElement>('#maker-creator')!;
  const playBtn = root.querySelector<HTMLButtonElement>('#maker-play-btn')!;
  const queueBtn = root.querySelector<HTMLButtonElement>('#maker-queue-btn')!;
  const copyBtn = root.querySelector<HTMLButtonElement>('#maker-copy-btn')!;
  const clearBtn = root.querySelector<HTMLButtonElement>('#maker-clear-btn')!;

  const canPlaceAt = (id: VehicleId, row: number, col: number, horiz: boolean): boolean => {
    const def = VEHICLES[id];
    const r = id === 'X' ? EXIT_ROW : row;
    const h = id === 'X' ? true : horiz;
    const testCars = cars.filter((c) => c.id !== id);
    const candidate: Car = { id, row: r, col, length: def.length, isHorizontal: h };
    if (h && col + def.length > BOARD_SIZE) return false;
    if (!h && r + def.length > BOARD_SIZE) return false;
    if (id === 'X') testCars.unshift(candidate);
    else testCars.push(candidate);
    return validateCars(testCars).valid;
  };

  const buildCurrentPuzzle = (): Puzzle | null => {
    if (lastSolvedMoves === null || lastSolvedMoves < 1) return null;
    const ordered = cars.slice();
    const xIdx = ordered.findIndex((c) => c.id === 'X');
    if (xIdx > 0) {
      const [red] = ordered.splice(xIdx, 1);
      ordered.unshift(red);
    }
    const cleanTitle = title.trim() || undefined;
    const cleanCreator = creator.trim() || undefined;
    const code = encodePuzzle(ordered, {
      title: cleanTitle,
      creator: cleanCreator,
    });
    return {
      id: `maker-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code,
      fingerprint: computeFingerprint(ordered),
      title: cleanTitle,
      creator: cleanCreator,
      cars: ordered,
      optimalMoves: lastSolvedMoves,
      optimalSteps: lastSolvedSteps,
      solution: lastSolution,
      usedCarIndices: lastUsed,
      difficulty: getDifficultyForMoves(lastSolvedMoves),
      createdAt: Date.now(),
    };
  };

  const scheduleSolve = () => {
    if (solveTimer !== null) window.clearTimeout(solveTimer);
    lastSolvedMoves = null;
    playBtn.disabled = true;
    queueBtn.disabled = true;
    copyBtn.disabled = true;
    statusEl.innerHTML = `<span style="color:var(--text-muted);">Solving layout...</span>`;

    const myToken = ++solveToken;
    solveTimer = window.setTimeout(async () => {
      try {
        const res = await engineClient.solve(cars, 180000);
        if (myToken !== solveToken) return;
        if (!res.solvable) {
          statusEl.innerHTML = `
            <strong style="color:var(--accent-red);">Unsolvable</strong>
            <span style="font-size:0.82rem;color:var(--text-muted);">${res.hitLimit ? 'Too complex to verify quickly' : 'Red Car X cannot reach the exit'}</span>
          `;
          return;
        }
        if (res.moves === 0) {
          statusEl.innerHTML = `
            <strong>Already at exit</strong>
            <span style="font-size:0.82rem;color:var(--text-muted);">Move Red Car X left to add a challenge</span>
          `;
          return;
        }
        const diff = getDifficultyForMoves(res.moves);
        lastSolvedMoves = res.moves;
        lastSolvedSteps = res.steps;
        lastSolution = res.solution;
        lastUsed = res.usedCarIndices;
        playBtn.disabled = false;
        queueBtn.disabled = false;
        copyBtn.disabled = false;
        statusEl.innerHTML = `
          <span>Solvable in <strong>${res.moves} moves</strong></span>
          <span class="diff-badge ${diff}">${DIFFICULTY_LABELS[diff]}</span>
        `;
      } catch {
        if (myToken !== solveToken) return;
        statusEl.innerHTML = `<span style="color:var(--accent-red);">Could not evaluate board</span>`;
      }
    }, 120);
  };

  const renderPalette = () => {
    const placedIds = new Set(cars.map((c) => c.id));
    paletteEl.innerHTML = '';
    for (const id of ALL_VEHICLE_IDS) {
      const def = VEHICLES[id];
      const isPlaced = placedIds.has(id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `palette-item${isPlaced ? ' is-placed' : ''}`;
      btn.setAttribute('aria-pressed', String(selectedId === id));
      btn.innerHTML = `
        <span class="piece-swatch" style="background:${def.color};"></span>
        <span>${def.length === 3 ? def.name.replace('Royal Blue', 'Blue') : def.name.replace(/ Car$/, '')}</span>
        ${isPlaced ? '<span class="placed-mark">On</span>' : ''}
      `;
      btn.addEventListener('click', () => {
        selectedId = id;
        if (id === 'X') isHorizontal = true;
        syncOrientButton();
        renderPalette();
        renderBoard();
      });
      paletteEl.appendChild(btn);
    }
    removeBtn.disabled = selectedId === 'X' || !placedIds.has(selectedId);
  };

  const syncOrientButton = () => {
    orientBtn.textContent = selectedId === 'X' ? 'Horizontal (Locked)' : isHorizontal ? 'Horizontal (R)' : 'Vertical (R)';
    orientBtn.disabled = selectedId === 'X';
    orientBtn.setAttribute('aria-pressed', String(isHorizontal));
  };

  const renderBoard = () => {
    const selIdx = cars.findIndex((c) => c.id === selectedId);
    renderInteractiveBoard(boardEl, cars, {
      showCoordinates: ctx.getShowCoordinates(),
      draggable: false,
      selectedCarIndex: selIdx >= 0 ? selIdx : null,
      onCellClick: (row, col) => {
        const targetRow = selectedId === 'X' ? EXIT_ROW : row;
        const targetH = selectedId === 'X' ? true : isHorizontal;
        // Clamp start so clicking near edge still fits nicely
        const len = VEHICLES[selectedId].length;
        const r = targetH ? targetRow : Math.min(targetRow, BOARD_SIZE - len);
        const c = targetH ? Math.min(col, BOARD_SIZE - len) : col;

        if (!canPlaceAt(selectedId, r, c, targetH)) {
          ctx.onNotify(`Cannot place ${VEHICLES[selectedId].name} there (blocked or out of bounds)`);
          return;
        }
        const filtered = cars.filter((car) => car.id !== selectedId);
        const placed: Car = { id: selectedId, row: r, col: c, length: len, isHorizontal: targetH };
        cars = selectedId === 'X' ? [placed, ...filtered] : [...filtered, placed];
        renderPalette();
        renderBoard();
        scheduleSolve();
      },
      onCarClick: (idx) => {
        const clicked = cars[idx];
        if (!clicked) return;
        selectedId = clicked.id;
        isHorizontal = clicked.isHorizontal;
        syncOrientButton();
        renderPalette();
        renderBoard();
      },
      onCarContextMenu: (idx) => {
        const target = cars[idx];
        if (!target || target.id === 'X') return;
        cars = cars.filter((_, i) => i !== idx);
        renderPalette();
        renderBoard();
        scheduleSolve();
      },
    });
  };

  orientBtn.addEventListener('click', () => {
    if (selectedId === 'X') return;
    isHorizontal = !isHorizontal;
    syncOrientButton();
  });

  removeBtn.addEventListener('click', () => {
    if (selectedId === 'X') return;
    cars = cars.filter((c) => c.id !== selectedId);
    renderPalette();
    renderBoard();
    scheduleSolve();
  });

  titleInput.addEventListener('input', () => {
    title = titleInput.value;
  });

  creatorInput.addEventListener('input', () => {
    creator = creatorInput.value;
  });

  playBtn.addEventListener('click', () => {
    const p = buildCurrentPuzzle();
    if (!p) return;
    ctx.onPlayPuzzle(p);
  });

  queueBtn.addEventListener('click', () => {
    const p = buildCurrentPuzzle();
    if (!p) return;
    ctx.onAddToQueue(p);
  });

  copyBtn.addEventListener('click', async () => {
    const p = buildCurrentPuzzle();
    if (!p) return;
    const url = `${location.origin}${location.pathname}#p=${p.code}`;
    try {
      await navigator.clipboard.writeText(url);
      ctx.onNotify('Share link copied to clipboard');
    } catch {
      ctx.onNotify('Copy failed — use address bar after Test Play');
    }
  });

  clearBtn.addEventListener('click', () => {
    cars = [{ id: 'X', row: EXIT_ROW, col: 1, length: 2, isHorizontal: true }];
    renderPalette();
    renderBoard();
    scheduleSolve();
  });

  // Keyboard shortcut 'R' to rotate when maker view is visible and not typing in an input
  document.addEventListener('keydown', (ev) => {
    if (root.hidden || ev.key.toLowerCase() !== 'r' || ev.metaKey || ev.ctrlKey || ev.altKey) {
      return;
    }
    const tag = (ev.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (selectedId === 'X') return;
    isHorizontal = !isHorizontal;
    syncOrientButton();
  });

  syncOrientButton();
  renderPalette();
  renderBoard();
  scheduleSolve();

  return {
    element: root,
    refreshSettings: () => {
      renderPalette();
      renderBoard();
    },
    onActivated: () => {
      renderPalette();
      renderBoard();
    },
  };
}
