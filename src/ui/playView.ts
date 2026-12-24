import { decodePuzzle } from '../engine/codec.ts';
import { engineClient } from '../engine/engineClient.ts';
import { VEHICLES } from '../engine/pieces.ts';
import {
  applyMove,
  formatMoveHuman,
  formatMoveNotation,
  GOAL_COL,
  solve,
} from '../engine/solver.ts';
import type {
  Car,
  DifficultyTier,
  InventoryConfig,
  Move,
  Puzzle,
  SolvedRecord,
} from '../engine/types.ts';
import { DIFFICULTY_LABELS } from '../engine/types.ts';
import { renderInteractiveBoard } from './boardRenderer.ts';

export interface PlayViewContext {
  getInventory: () => InventoryConfig;
  getShowCoordinates: () => boolean;
  getNextCardNumber: () => number;
  getSolvedHistory: () => SolvedRecord[];
  onRecordSolved: (puzzle: Puzzle) => void;
  onAddToQueue: (puzzle: Puzzle) => void;
  onSaveCurrentCode: (code: string) => void;
  onNotify: (msg: string) => void;
}

const TIER_BUTTONS: Array<{ id: DifficultyTier; label: string }> = [
  { id: 'beginner', label: 'Beginner (4–9)' },
  { id: 'intermediate', label: 'Intermediate (10–15)' },
  { id: 'advanced', label: 'Advanced (16–22)' },
  { id: 'expert', label: 'Expert (23–29)' },
  { id: 'grandmaster', label: 'Grandmaster (30+)' },
  { id: 'custom', label: 'Custom' },
];

export function createPlayView(ctx: PlayViewContext): {
  element: HTMLElement;
  loadPuzzle: (puzzle: Puzzle, updateHash?: boolean) => void;
  loadCode: (rawCode: string) => boolean;
  generateNew: () => void;
  refreshSettings: () => void;
  onActivated: () => void;
} {
  const root = document.createElement('section');
  root.className = 'play-shell';
  root.setAttribute('aria-label', 'Play and tabletop reference');

  let activeDifficulty: DifficultyTier = 'intermediate';
  let customMin = 12;
  let customMax = 24;
  let activePuzzle: Puzzle | null = null;
  let currentCars: Car[] = [];
  let undoStack: Car[][] = [];
  let moveCount = 0;
  let hintMove: Move | null = null;
  let hintText = '';
  let showSolution = false;
  let solutionStep = 0;
  let playTimer: number | null = null;
  let currentRequestId: number | null = null;
  let isGenerating = false;

  root.innerHTML = `
    <div class="difficulty-bar">
      <div class="pill-group" role="group" aria-label="Difficulty tier" id="tier-pills"></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="custom-range-inline" id="custom-range-wrap" hidden>
          <label for="custom-min">Min</label>
          <input id="custom-min" type="number" min="1" max="50" value="${customMin}" />
          <label for="custom-max">Max</label>
          <input id="custom-max" type="number" min="1" max="60" value="${customMax}" />
        </div>
        <button type="button" class="btn btn-primary" id="new-puzzle-btn">New Puzzle</button>
      </div>
    </div>

    <div class="play-layout">
      <div class="board-stage">
        <div class="board-stage-header">
          <div class="card-meta-title">
            <h2 class="card-number-heading" id="card-heading">Card #41</h2>
            <span class="diff-badge intermediate" id="card-diff-badge">Intermediate</span>
            <span class="card-custom-title" id="card-custom-title" hidden></span>
          </div>
          <button type="button" class="btn btn-sm btn-subtle" id="focus-mode-btn" aria-pressed="false">Focus Mode</button>
        </div>

        <div class="board-svg-container" id="play-board-wrap">
          <div id="play-board"></div>
          <div class="board-loading" id="board-loading" hidden>
            <div class="spinner" aria-hidden="true"></div>
            <span id="board-loading-text">Generating puzzle...</span>
          </div>
        </div>

        <div class="board-stage-footer">
          <div class="stat-row">
            <span>Par: <span class="stat-value" id="par-moves">—</span></span>
            <span>Moves: <span class="stat-value" id="live-moves">0</span></span>
            <span id="cars-count-stat"></span>
          </div>
          <span>Drag cars or use Arrow keys</span>
        </div>
      </div>

      <aside class="play-sidebar" aria-label="Puzzle controls and hints">
        <div class="panel panel-tight">
          <div class="section-label">Pieces Needed on Your Board</div>
          <div class="piece-chips" id="piece-chips"></div>
        </div>

        <div class="panel panel-tight" style="display:flex;flex-direction:column;gap:10px;">
          <div class="section-label" style="margin:0;">Hint &amp; Controls</div>
          <div class="hint-box" id="hint-box" aria-live="polite">
            <span style="color:var(--text-muted);">Need a nudge? Press <strong>Next Hint</strong> to highlight just one optimal move.</span>
          </div>
          <div class="action-grid">
            <button type="button" class="btn btn-primary" id="hint-btn">Next Hint</button>
            <button type="button" class="btn" id="toggle-sol-btn" aria-expanded="false">Show Solution</button>
            <button type="button" class="btn" id="undo-btn" disabled>Undo</button>
            <button type="button" class="btn" id="reset-btn">Reset Board</button>
          </div>
        </div>

        <div class="panel panel-tight" id="solution-panel" hidden>
          <div class="section-label">Optimal Solution</div>
          <div class="solution-controls">
            <button type="button" class="btn btn-sm" id="sol-prev-btn">Prev</button>
            <button type="button" class="btn btn-sm btn-primary" id="sol-play-btn">Play</button>
            <button type="button" class="btn btn-sm" id="sol-next-btn">Next</button>
            <span style="margin-inline-start:auto;font-size:0.78rem;color:var(--text-muted);font-variant-numeric:tabular-nums;" id="sol-counter">0 / 0</span>
          </div>
          <div class="solution-strip" id="solution-strip"></div>
        </div>

        <div class="panel panel-tight play-secondary-bar">
          <div class="action-grid">
            <button type="button" class="btn btn-success span-2" id="mark-solved-btn">Mark Solved ✓</button>
            <button type="button" class="btn" id="copy-link-btn">Copy Link</button>
            <button type="button" class="btn" id="add-print-btn">+ Print Queue</button>
          </div>
        </div>
      </aside>
    </div>
  `;

  const pillsEl = root.querySelector<HTMLElement>('#tier-pills')!;
  const customWrap = root.querySelector<HTMLElement>('#custom-range-wrap')!;
  const customMinInput = root.querySelector<HTMLInputElement>('#custom-min')!;
  const customMaxInput = root.querySelector<HTMLInputElement>('#custom-max')!;
  const newBtn = root.querySelector<HTMLButtonElement>('#new-puzzle-btn')!;
  const focusBtn = root.querySelector<HTMLButtonElement>('#focus-mode-btn')!;
  const headingEl = root.querySelector<HTMLElement>('#card-heading')!;
  const badgeEl = root.querySelector<HTMLElement>('#card-diff-badge')!;
  const customTitleEl = root.querySelector<HTMLElement>('#card-custom-title')!;
  const boardEl = root.querySelector<HTMLElement>('#play-board')!;
  const loadingEl = root.querySelector<HTMLElement>('#board-loading')!;
  const loadingTextEl = root.querySelector<HTMLElement>('#board-loading-text')!;
  const parMovesEl = root.querySelector<HTMLElement>('#par-moves')!;
  const liveMovesEl = root.querySelector<HTMLElement>('#live-moves')!;
  const carsCountEl = root.querySelector<HTMLElement>('#cars-count-stat')!;
  const chipsEl = root.querySelector<HTMLElement>('#piece-chips')!;
  const hintBox = root.querySelector<HTMLElement>('#hint-box')!;
  const hintBtn = root.querySelector<HTMLButtonElement>('#hint-btn')!;
  const toggleSolBtn = root.querySelector<HTMLButtonElement>('#toggle-sol-btn')!;
  const undoBtn = root.querySelector<HTMLButtonElement>('#undo-btn')!;
  const resetBtn = root.querySelector<HTMLButtonElement>('#reset-btn')!;
  const solPanel = root.querySelector<HTMLElement>('#solution-panel')!;
  const solPrevBtn = root.querySelector<HTMLButtonElement>('#sol-prev-btn')!;
  const solPlayBtn = root.querySelector<HTMLButtonElement>('#sol-play-btn')!;
  const solNextBtn = root.querySelector<HTMLButtonElement>('#sol-next-btn')!;
  const solCounterEl = root.querySelector<HTMLElement>('#sol-counter')!;
  const solStripEl = root.querySelector<HTMLElement>('#solution-strip')!;
  const markSolvedBtn = root.querySelector<HTMLButtonElement>('#mark-solved-btn')!;
  const copyLinkBtn = root.querySelector<HTMLButtonElement>('#copy-link-btn')!;
  const addPrintBtn = root.querySelector<HTMLButtonElement>('#add-print-btn')!;

  const stopAutoplay = () => {
    if (playTimer !== null) {
      window.clearInterval(playTimer);
      playTimer = null;
      solPlayBtn.textContent = 'Play';
    }
  };

  const renderTierPills = () => {
    pillsEl.innerHTML = '';
    for (const tier of TIER_BUTTONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      btn.textContent = tier.label;
      btn.setAttribute('aria-pressed', String(activeDifficulty === tier.id));
      btn.addEventListener('click', () => {
        activeDifficulty = tier.id;
        customWrap.hidden = tier.id !== 'custom';
        renderTierPills();
        if (tier.id !== 'custom') generateNew();
      });
      pillsEl.appendChild(btn);
    }
    customWrap.hidden = activeDifficulty !== 'custom';
  };

  const renderChips = () => {
    chipsEl.innerHTML = '';
    if (!activePuzzle) return;
    for (const car of activePuzzle.cars) {
      const def = VEHICLES[car.id];
      const chip = document.createElement('span');
      chip.className = 'piece-chip';
      const label =
        car.id === 'X'
          ? 'Red Car'
          : def.length === 3
            ? def.name
            : def.name.replace(/ Car$/, '');
      chip.innerHTML = `
        <span class="piece-swatch" style="background:${def.color};"></span>
        <span>${label}</span>
      `;
      chipsEl.appendChild(chip);
    }
  };

  const renderSolutionStrip = () => {
    solStripEl.innerHTML = '';
    if (!activePuzzle) return;
    const sol = activePuzzle.solution;
    solCounterEl.textContent = `${solutionStep} / ${sol.length}`;
    solPrevBtn.disabled = solutionStep <= 0;
    solNextBtn.disabled = solutionStep >= sol.length;

    sol.forEach((mv, idx) => {
      const tok = document.createElement('button');
      tok.type = 'button';
      tok.className = 'move-token';
      if (idx === solutionStep - 1) tok.classList.add('is-active');
      else if (idx < solutionStep - 1) tok.classList.add('is-past');
      tok.textContent = formatMoveNotation(mv);
      tok.addEventListener('click', () => {
        stopAutoplay();
        jumpToSolutionStep(idx + 1);
      });
      solStripEl.appendChild(tok);
    });
  };

  const jumpToSolutionStep = (step: number) => {
    if (!activePuzzle) return;
    const clamped = Math.max(0, Math.min(activePuzzle.solution.length, step));
    let state = activePuzzle.cars.map((c) => ({ ...c }));
    for (let i = 0; i < clamped; i++) {
      state = applyMove(state, activePuzzle.solution[i]);
    }
    solutionStep = clamped;
    currentCars = state;
    moveCount = clamped;
    undoStack = [];
    if (clamped < activePuzzle.solution.length) {
      hintMove = activePuzzle.solution[clamped];
      hintText = `Step ${clamped + 1}: ${formatMoveHuman(hintMove)}`;
    } else {
      hintMove = null;
      hintText = '';
    }
    renderAll();
  };

  const renderHintBox = () => {
    hintBox.className = 'hint-box';
    const isSolvedNow = currentCars.length > 0 && currentCars[0].col === GOAL_COL;
    if (isSolvedNow) {
      hintBox.classList.add('is-solved');
      hintBox.innerHTML = `<span>Red Car escaped in <strong>${moveCount}</strong> moves! (Optimal: ${activePuzzle?.optimalMoves ?? moveCount})</span>`;
      return;
    }
    if (hintMove && hintText) {
      const def = VEHICLES[hintMove.id];
      hintBox.classList.add('is-hint');
      hintBox.innerHTML = `
        <span class="hint-dot" style="background:${def.color};color:${def.textColor};">${def.shortLabel}</span>
        <span>${hintText}</span>
      `;
      return;
    }
    hintBox.innerHTML = `<span style="color:var(--text-muted);">Need a nudge? Press <strong>Next Hint</strong> to highlight just one optimal move.</span>`;
  };

  const renderBoard = () => {
    if (currentCars.length === 0) return;
    renderInteractiveBoard(boardEl, currentCars, {
      showCoordinates: ctx.getShowCoordinates(),
      hintMove,
      draggable: true,
      onMove: (move) => {
        stopAutoplay();
        undoStack.push(currentCars.map((c) => ({ ...c })));
        currentCars = applyMove(currentCars, move);
        moveCount++;
        hintMove = null;
        hintText = '';
        renderAll();
      },
    });
  };

  const renderAll = () => {
    if (!activePuzzle) return;
    const cardLabel = activePuzzle.cardNumber
      ? `Card #${activePuzzle.cardNumber}`
      : 'Custom Card';
    headingEl.textContent = cardLabel;
    badgeEl.className = `diff-badge ${activePuzzle.difficulty}`;
    badgeEl.textContent = DIFFICULTY_LABELS[activePuzzle.difficulty];

    if (activePuzzle.title || activePuzzle.creator) {
      const parts: string[] = [];
      if (activePuzzle.title) parts.push(activePuzzle.title);
      if (activePuzzle.creator) parts.push(`by ${activePuzzle.creator}`);
      customTitleEl.textContent = parts.join(' — ');
      customTitleEl.hidden = false;
    } else {
      customTitleEl.hidden = true;
    }

    parMovesEl.textContent = `${activePuzzle.optimalMoves} moves`;
    liveMovesEl.textContent = String(moveCount);
    carsCountEl.textContent = `${activePuzzle.cars.length} vehicles`;
    undoBtn.disabled = undoStack.length === 0;
    solPanel.hidden = !showSolution;
    toggleSolBtn.setAttribute('aria-expanded', String(showSolution));
    toggleSolBtn.textContent = showSolution ? 'Hide Solution' : 'Show Solution';

    renderChips();
    renderHintBox();
    renderSolutionStrip();
    renderBoard();
  };

  const loadPuzzle = (puzzle: Puzzle, updateHash = true) => {
    stopAutoplay();
    activePuzzle = puzzle;
    currentCars = puzzle.cars.map((c) => ({ ...c }));
    undoStack = [];
    moveCount = 0;
    hintMove = null;
    hintText = '';
    showSolution = false;
    solutionStep = 0;
    loadingEl.hidden = true;
    ctx.onSaveCurrentCode(puzzle.code);
    if (updateHash) {
      try {
        history.replaceState(null, '', `#p=${puzzle.code}`);
      } catch {
        // Ignore in restricted environments
      }
    }
    renderAll();
  };

  const loadCode = (rawCode: string): boolean => {
    const decoded = decodePuzzle(rawCode);
    if (!decoded) return false;
    const res = solve(decoded.cars, 200000);
    if (!res.solvable) return false;

    const puzzle: Puzzle = {
      id: `code-${Date.now()}`,
      code: rawCode,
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
    };
    loadPuzzle(puzzle, false);
    return true;
  };

  const generateNew = async () => {
    stopAutoplay();
    if (currentRequestId !== null) engineClient.cancelGenerate(currentRequestId);

    isGenerating = true;
    loadingEl.hidden = false;
    loadingTextEl.textContent =
      activeDifficulty === 'grandmaster'
        ? 'Searching deep Grandmaster cluster...'
        : 'Generating solvable puzzle...';
    newBtn.disabled = true;

    const exclude = ctx.getSolvedHistory().map((r) => r.fingerprint);
    const { promise, requestId } = engineClient.generateBatch({
      difficulties: [activeDifficulty],
      customRange:
        activeDifficulty === 'custom'
          ? { min: customMin, max: customMax }
          : undefined,
      inventory: ctx.getInventory(),
      excludeFingerprints: exclude,
      startCardNumber: ctx.getNextCardNumber(),
    });
    currentRequestId = requestId;

    try {
      const [puzzle] = await promise;
      if (currentRequestId !== requestId) return;
      if (puzzle) {
        loadPuzzle(puzzle, true);
      } else {
        ctx.onNotify('Could not generate a puzzle with the current piece set. Try adding more pieces in Settings.');
      }
    } catch {
      ctx.onNotify('Engine error while generating puzzle.');
    } finally {
      if (currentRequestId === requestId) {
        isGenerating = false;
        loadingEl.hidden = true;
        newBtn.disabled = false;
      }
    }
  };

  // Wire controls
  customMinInput.addEventListener('change', () => {
    customMin = Math.max(1, Math.min(50, parseInt(customMinInput.value, 10) || 1));
    customMinInput.value = String(customMin);
  });
  customMaxInput.addEventListener('change', () => {
    customMax = Math.max(customMin, Math.min(60, parseInt(customMaxInput.value, 10) || customMin));
    customMaxInput.value = String(customMax);
  });
  newBtn.addEventListener('click', () => generateNew());

  focusBtn.addEventListener('click', () => {
    const active = document.body.classList.toggle('focus-mode');
    focusBtn.setAttribute('aria-pressed', String(active));
    focusBtn.textContent = active ? 'Exit Focus' : 'Focus Mode';
  });

  hintBtn.addEventListener('click', async () => {
    if (!activePuzzle || isGenerating) return;
    if (currentCars[0].col === GOAL_COL) return;
    stopAutoplay();
    hintBtn.disabled = true;
    try {
      const res = await engineClient.solve(currentCars, 200000);
      if (res.solvable && res.solution.length > 0) {
        hintMove = res.solution[0];
        hintText = `${formatMoveHuman(hintMove)} (${res.moves} moves left)`;
        renderHintBox();
        renderBoard();
      } else {
        ctx.onNotify('No solution found from the current position — try Undo or Reset.');
      }
    } finally {
      hintBtn.disabled = false;
    }
  });

  toggleSolBtn.addEventListener('click', () => {
    if (!activePuzzle) return;
    showSolution = !showSolution;
    if (showSolution && solutionStep === 0 && moveCount === 0) {
      hintMove = activePuzzle.solution[0] ?? null;
      hintText = hintMove ? `Step 1: ${formatMoveHuman(hintMove)}` : '';
    }
    if (!showSolution) stopAutoplay();
    renderAll();
  });

  solPrevBtn.addEventListener('click', () => {
    stopAutoplay();
    jumpToSolutionStep(solutionStep - 1);
  });
  solNextBtn.addEventListener('click', () => {
    stopAutoplay();
    jumpToSolutionStep(solutionStep + 1);
  });
  solPlayBtn.addEventListener('click', () => {
    if (!activePuzzle) return;
    if (playTimer !== null) {
      stopAutoplay();
      return;
    }
    if (solutionStep >= activePuzzle.solution.length) {
      jumpToSolutionStep(0);
    }
    solPlayBtn.textContent = 'Pause';
    playTimer = window.setInterval(() => {
      if (!activePuzzle || solutionStep >= activePuzzle.solution.length) {
        stopAutoplay();
        return;
      }
      jumpToSolutionStep(solutionStep + 1);
    }, 650);
  });

  undoBtn.addEventListener('click', () => {
    if (undoStack.length === 0) return;
    stopAutoplay();
    currentCars = undoStack.pop()!;
    moveCount = Math.max(0, moveCount - 1);
    hintMove = null;
    hintText = '';
    renderAll();
  });

  resetBtn.addEventListener('click', () => {
    if (!activePuzzle) return;
    stopAutoplay();
    currentCars = activePuzzle.cars.map((c) => ({ ...c }));
    undoStack = [];
    moveCount = 0;
    hintMove = null;
    hintText = '';
    solutionStep = 0;
    renderAll();
  });

  markSolvedBtn.addEventListener('click', () => {
    if (!activePuzzle) return;
    ctx.onRecordSolved(activePuzzle);
    ctx.onNotify(`Marked ${activePuzzle.cardNumber ? `Card #${activePuzzle.cardNumber}` : 'puzzle'} solved!`);
    generateNew();
  });

  copyLinkBtn.addEventListener('click', async () => {
    if (!activePuzzle) return;
    const url = `${location.origin}${location.pathname}#p=${activePuzzle.code}`;
    try {
      await navigator.clipboard.writeText(url);
      ctx.onNotify('Puzzle link copied to clipboard');
    } catch {
      ctx.onNotify('Could not copy link — copy it from the address bar');
    }
  });

  addPrintBtn.addEventListener('click', () => {
    if (!activePuzzle) return;
    ctx.onAddToQueue(activePuzzle);
  });

  renderTierPills();

  return {
    element: root,
    loadPuzzle,
    loadCode,
    generateNew,
    refreshSettings: () => {
      if (hintMove && hintText) {
        if (hintText.startsWith('Step ')) {
          hintText = `Step ${solutionStep + 1}: ${formatMoveHuman(hintMove)}`;
        } else {
          hintText = formatMoveHuman(hintMove);
        }
      }
      renderAll();
    },
    onActivated: () => renderAll(),
  };
}
