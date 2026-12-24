import QRCode from 'qrcode';
import { engineClient } from '../engine/engineClient.ts';
import { formatMoveNotation } from '../engine/solver.ts';
import type {
  DifficultyTier,
  InventoryConfig,
  Puzzle,
  SolvedRecord,
} from '../engine/types.ts';
import { DIFFICULTY_LABELS } from '../engine/types.ts';
import { loadQrBaseUrl, saveQrBaseUrl } from '../state/storage.ts';
import { renderStaticBoardSvg } from './boardRenderer.ts';

type PaperSize = 'letter' | 'a4';
type LayoutMode = '4up' | '9up';
type InkMode = 'color' | 'bw';
type SolutionMode = 'none' | 'key' | 'duplex';
type SourceMode = 'fresh' | 'queue';
type PackMix =
  | 'ramp'
  | 'beginner'
  | 'intermediate'
  | 'advanced'
  | 'expert'
  | 'grandmaster';

export interface PrintViewContext {
  getInventory: () => InventoryConfig;
  getShowCoordinates: () => boolean;
  getNextCardNumber: () => number;
  getSolvedHistory: () => SolvedRecord[];
  getPrintQueue: () => Puzzle[];
  onRemoveFromQueue: (index: number) => void;
  onMoveQueueItem: (index: number, delta: number) => void;
  onClearQueue: () => void;
  onNotify: (msg: string) => void;
}

function getMixDifficulties(mix: PackMix, count: number): DifficultyTier[] {
  if (mix !== 'ramp') {
    return Array.from({ length: count }, () => mix);
  }
  if (count === 4) {
    return ['beginner', 'intermediate', 'advanced', 'expert'];
  }
  if (count === 8) {
    return [
      'beginner',
      'beginner',
      'intermediate',
      'intermediate',
      'advanced',
      'advanced',
      'expert',
      'grandmaster',
    ];
  }
  return [
    'beginner',
    'beginner',
    'intermediate',
    'intermediate',
    'advanced',
    'advanced',
    'expert',
    'expert',
    'grandmaster',
  ];
}

function mirrorRowsForDuplex<T>(items: (T | null)[], cols: number): (T | null)[] {
  const out: (T | null)[] = [];
  for (let i = 0; i < items.length; i += cols) {
    const row = items.slice(i, i + cols);
    while (row.length < cols) row.push(null);
    row.reverse();
    out.push(...row);
  }
  return out;
}

function applyDynamicPageStyle(paper: PaperSize): void {
  let styleEl = document.getElementById('dynamic-page-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-page-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent =
    paper === 'letter'
      ? `@page { size: letter portrait; margin: 0.25in; }`
      : `@page { size: A4 portrait; margin: 6mm; }`;
}

export function createPrintView(ctx: PrintViewContext): {
  element: HTMLElement;
  refreshQueue: () => void;
  refreshSettings: () => void;
  onActivated: () => void;
} {
  const root = document.createElement('section');
  root.className = 'print-studio-layout';
  root.setAttribute('aria-label', 'Deck and Print Studio');

  let sourceMode: SourceMode = 'fresh';
  let packCount = 4;
  let packMix: PackMix = 'ramp';
  let paperSize: PaperSize = 'letter';
  let layoutMode: LayoutMode = '4up';
  let inkMode: InkMode = 'color';
  let solutionMode: SolutionMode = 'none';
  let includeQr = true;
  let qrBaseUrl = loadQrBaseUrl() || `${location.origin}${location.pathname}`;
  let freshPuzzles: Puzzle[] = [];
  let isGenerating = false;
  let renderGen = 0;

  root.innerHTML = `
    <aside class="print-controls panel" aria-label="Print settings">
      <div class="control-group">
        <span class="section-label" style="margin:0;">Card Source</span>
        <div class="segmented">
          <button type="button" class="seg-btn" data-source="fresh" aria-pressed="true">Fresh Sheet</button>
          <button type="button" class="seg-btn" data-source="queue" aria-pressed="false">Saved Queue (<span id="pq-count">0</span>)</button>
        </div>
      </div>

      <div id="fresh-controls" style="display:flex;flex-direction:column;gap:10px;">
        <div class="inline-fields">
          <div class="field-row">
            <label for="ps-count">Cards</label>
            <select id="ps-count" class="select-input">
              <option value="4" selected>4 cards</option>
              <option value="8">8 cards</option>
              <option value="9">9 cards</option>
            </select>
          </div>
          <div class="field-row">
            <label for="ps-mix">Difficulty Mix</label>
            <select id="ps-mix" class="select-input">
              <option value="ramp" selected>Progressive Ramp</option>
              <option value="beginner">All Beginner</option>
              <option value="intermediate">All Intermediate</option>
              <option value="advanced">All Advanced</option>
              <option value="expert">All Expert</option>
              <option value="grandmaster">All Grandmaster</option>
            </select>
          </div>
        </div>
        <button type="button" class="btn btn-primary" id="ps-generate-btn">Generate Sheet</button>
      </div>

      <div id="queue-controls" hidden style="display:flex;flex-direction:column;gap:8px;">
        <div class="queue-list" id="ps-queue-list"></div>
        <button type="button" class="btn btn-sm btn-subtle" id="ps-clear-queue-btn">Clear Queue</button>
      </div>

      <hr style="border:0;border-block-start:1px solid var(--border);margin:2px 0;" />

      <div class="control-group">
        <span class="section-label" style="margin:0;">Paper Size</span>
        <div class="segmented">
          <button type="button" class="seg-btn" data-paper="letter" aria-pressed="true">US Letter</button>
          <button type="button" class="seg-btn" data-paper="a4" aria-pressed="false">A4</button>
        </div>
      </div>

      <div class="control-group">
        <span class="section-label" style="margin:0;">Card Layout</span>
        <div class="segmented">
          <button type="button" class="seg-btn" data-layout="4up" aria-pressed="true">4-up Large</button>
          <button type="button" class="seg-btn" data-layout="9up" aria-pressed="false">9-up 2.5×3.5"</button>
        </div>
      </div>

      <div class="control-group">
        <span class="section-label" style="margin:0;">Ink Mode</span>
        <div class="segmented">
          <button type="button" class="seg-btn" data-ink="color" aria-pressed="true">Color Match</button>
          <button type="button" class="seg-btn" data-ink="bw" aria-pressed="false">B&amp;W Grayscale</button>
        </div>
      </div>

      <div class="control-group">
        <span class="section-label" style="margin:0;">Solutions</span>
        <div class="segmented segmented-3">
          <button type="button" class="seg-btn" data-sol="none" aria-pressed="true">None</button>
          <button type="button" class="seg-btn" data-sol="key" aria-pressed="false">Key Page</button>
          <button type="button" class="seg-btn" data-sol="duplex" aria-pressed="false">Duplex</button>
        </div>
      </div>

      <div class="control-group">
        <label class="checkbox-row">
          <input type="checkbox" id="ps-qr-toggle" checked />
          Include per-card QR hint code
        </label>
        <div class="field-row" id="ps-qr-url-row">
          <label for="ps-qr-url">QR Base URL</label>
          <input id="ps-qr-url" class="text-input" type="url" value="${qrBaseUrl}" />
        </div>
        <div class="warning-note" id="ps-localhost-warn" hidden>
          Phones can't scan <strong>localhost</strong> links. Once hosted on GitHub Pages, QR codes will jump straight to interactive hints for each card.
        </div>
      </div>

      <button type="button" class="btn btn-primary" id="ps-print-btn" style="min-block-size:44px;">Print / Save as PDF</button>
    </aside>

    <div class="print-preview-scale-wrap">
      <div class="print-preview-area" id="print-preview-area"></div>
    </div>
  `;

  const previewArea = root.querySelector<HTMLElement>('#print-preview-area')!;
  const pqCountEl = root.querySelector<HTMLElement>('#pq-count')!;
  const freshControls = root.querySelector<HTMLElement>('#fresh-controls')!;
  const queueControls = root.querySelector<HTMLElement>('#queue-controls')!;
  const queueListEl = root.querySelector<HTMLElement>('#ps-queue-list')!;
  const countSelect = root.querySelector<HTMLSelectElement>('#ps-count')!;
  const mixSelect = root.querySelector<HTMLSelectElement>('#ps-mix')!;
  const generateBtn = root.querySelector<HTMLButtonElement>('#ps-generate-btn')!;
  const clearQueueBtn = root.querySelector<HTMLButtonElement>('#ps-clear-queue-btn')!;
  const qrToggle = root.querySelector<HTMLInputElement>('#ps-qr-toggle')!;
  const qrUrlRow = root.querySelector<HTMLElement>('#ps-qr-url-row')!;
  const qrUrlInput = root.querySelector<HTMLInputElement>('#ps-qr-url')!;
  const localhostWarn = root.querySelector<HTMLElement>('#ps-localhost-warn')!;
  const printBtn = root.querySelector<HTMLButtonElement>('#ps-print-btn')!;

  const updateLocalhostWarning = () => {
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)/i.test(qrBaseUrl);
    localhostWarn.hidden = !(includeQr && isLocal);
  };

  const getActiveCards = (): Puzzle[] =>
    sourceMode === 'queue' ? ctx.getPrintQueue() : freshPuzzles;

  const renderQueueList = () => {
    const queue = ctx.getPrintQueue();
    pqCountEl.textContent = String(queue.length);
    queueListEl.innerHTML = '';
    clearQueueBtn.disabled = queue.length === 0;
    if (queue.length === 0) {
      queueListEl.innerHTML = `<p style="font-size:0.8rem;color:var(--text-muted);">No saved cards yet. Click <strong>+ Print Queue</strong> on Play or Puzzle Maker.</p>`;
      return;
    }
    queue.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'queue-item';
      const label = p.title || (p.cardNumber ? `Card #${p.cardNumber}` : `Custom #${idx + 1}`);
      row.innerHTML = `
        <span class="queue-item-label">${label} (${p.optimalMoves}m)</span>
        <button type="button" class="btn btn-sm btn-subtle" data-mv="-1" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn btn-sm btn-subtle" data-mv="1" aria-label="Move down" ${idx === queue.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn btn-sm btn-subtle" data-rm="1" aria-label="Remove">×</button>
      `;
      row.querySelector('[data-mv="-1"]')!.addEventListener('click', () => ctx.onMoveQueueItem(idx, -1));
      row.querySelector('[data-mv="1"]')!.addEventListener('click', () => ctx.onMoveQueueItem(idx, 1));
      row.querySelector('[data-rm="1"]')!.addEventListener('click', () => ctx.onRemoveFromQueue(idx));
      queueListEl.appendChild(row);
    });
  };

  const formatPieceSummary = (cars: Puzzle['cars']): string => {
    const smallCount = cars.filter((c) => c.id !== 'X' && c.length === 2).length;
    const truckCount = cars.filter((c) => c.length === 3).length;
    const parts = ['1 Red'];
    if (smallCount > 0) parts.push(`${smallCount} ${smallCount === 1 ? 'Car' : 'Cars'}`);
    if (truckCount > 0) parts.push(`${truckCount} ${truckCount === 1 ? 'Truck' : 'Trucks'}`);
    return parts.join(' · ');
  };

  const createFrontCardEl = async (puzzle: Puzzle, fallbackNum: number): Promise<HTMLElement> => {
    const card = document.createElement('div');
    card.className = `print-card ${inkMode === 'bw' ? 'ink-bw' : ''}`;
    const numLabel = puzzle.cardNumber ? `#${puzzle.cardNumber}` : `#${fallbackNum}`;
    const piecesSummary = formatPieceSummary(puzzle.cars);

    card.innerHTML = `
      <div class="print-card-header">
        <div style="display:flex;align-items:baseline;gap:6px;min-inline-size:0;">
          <span class="print-card-num">${numLabel}</span>
          ${puzzle.title ? `<span class="print-card-title">${puzzle.title}</span>` : ''}
        </div>
        <span class="print-diff-pill ${puzzle.difficulty}">${DIFFICULTY_LABELS[puzzle.difficulty]}</span>
      </div>
      <div class="print-board-wrap"></div>
      <div class="print-card-footer">
        <div class="print-card-meta">
          <span class="print-moves-line">Min. moves: ${puzzle.optimalMoves}</span>
          <span class="print-pieces-line">${piecesSummary}</span>
        </div>
        ${includeQr ? '<div class="print-qr-box" aria-label="QR code for interactive hints"></div>' : ''}
      </div>
    `;

    const boardWrap = card.querySelector<HTMLElement>('.print-board-wrap')!;
    const svg = renderStaticBoardSvg(puzzle.cars, {
      showCoordinates: ctx.getShowCoordinates(),
      bw: inkMode === 'bw',
    });
    boardWrap.appendChild(svg);

    if (includeQr) {
      const qrBox = card.querySelector<HTMLElement>('.print-qr-box')!;
      const base = qrBaseUrl.replace(/#.*$/, '');
      const url = `${base}#p=${puzzle.code}`;
      try {
        const qrSvg = await QRCode.toString(url, {
          type: 'svg',
          margin: 1,
          errorCorrectionLevel: 'L',
          color: { dark: '#000000', light: '#ffffff' },
        });
        qrBox.innerHTML = qrSvg;
      } catch {
        qrBox.textContent = 'QR';
      }
    }

    return card;
  };

  const createBackCardEl = (puzzle: Puzzle | null, fallbackNum: number): HTMLElement => {
    const card = document.createElement('div');
    card.className = 'print-card print-back-card';
    if (!puzzle) {
      card.style.visibility = 'hidden';
      return card;
    }
    const numLabel = puzzle.cardNumber ? `#${puzzle.cardNumber}` : `#${fallbackNum}`;
    card.innerHTML = `
      <div class="print-card-header">
        <span class="print-card-num">${numLabel} Solution</span>
        <span class="print-diff-pill ${puzzle.difficulty}">${puzzle.optimalMoves} moves</span>
      </div>
      <div class="print-solution-list">
        ${puzzle.solution.map((m, i) => `<span class="print-step-pill">${i + 1}.${formatMoveNotation(m)}</span>`).join('')}
      </div>
      ${puzzle.creator ? `<div style="margin-block-start:auto;font-size:0.65rem;color:#4b5563;">Created by ${puzzle.creator}</div>` : ''}
    `;
    return card;
  };

  const renderPreview = async () => {
    applyDynamicPageStyle(paperSize);
    updateLocalhostWarning();
    const myGen = ++renderGen;
    const cards = getActiveCards();
    const perPage = layoutMode === '4up' ? 4 : 9;
    const cols = layoutMode === '4up' ? 2 : 3;

    previewArea.innerHTML = '';
    if (isGenerating) {
      previewArea.innerHTML = `<div class="panel" style="padding:36px 48px;text-align:center;"><div class="spinner" style="margin:0 auto 12px;"></div><strong>Generating printable cards...</strong></div>`;
      return;
    }
    if (cards.length === 0) {
      previewArea.innerHTML = `<div class="panel" style="padding:36px 48px;text-align:center;color:var(--text-muted);">No cards selected yet. Generate a fresh sheet or add puzzles to your Print Queue.</div>`;
      return;
    }

    const totalPages = Math.ceil(cards.length / perPage);
    for (let p = 0; p < totalPages; p++) {
      const slice = cards.slice(p * perPage, (p + 1) * perPage);
      const sheetLabel = document.createElement('div');
      sheetLabel.className = 'print-sheet-label';
      sheetLabel.textContent = `Page ${p + 1} of ${totalPages} — Fronts (${paperSize.toUpperCase()} · ${layoutMode === '4up' ? '4-up' : '9-up 2.5"×3.5"'})`;
      previewArea.appendChild(sheetLabel);

      const frontSheet = document.createElement('div');
      frontSheet.className = `print-sheet paper-${paperSize} layout-${layoutMode}`;
      for (let i = 0; i < slice.length; i++) {
        const elCard = await createFrontCardEl(slice[i], p * perPage + i + 1);
        if (myGen !== renderGen) return;
        frontSheet.appendChild(elCard);
      }
      previewArea.appendChild(frontSheet);

      if (solutionMode === 'duplex') {
        const backLabel = document.createElement('div');
        backLabel.className = 'print-sheet-label';
        backLabel.textContent = `Page ${p + 1} Back — Column-Mirrored for Long-Edge Duplex`;
        previewArea.appendChild(backLabel);

        const backSheet = document.createElement('div');
        backSheet.className = `print-sheet paper-${paperSize} layout-${layoutMode}`;
        const padded: (Puzzle | null)[] = [...slice];
        while (padded.length < perPage) padded.push(null);
        const mirrored = mirrorRowsForDuplex(padded, cols);
        mirrored.forEach((pz, i) => {
          backSheet.appendChild(createBackCardEl(pz, p * perPage + i + 1));
        });
        previewArea.appendChild(backSheet);
      }
    }

    if (solutionMode === 'key') {
      const keyLabel = document.createElement('div');
      keyLabel.className = 'print-sheet-label';
      keyLabel.textContent = 'Companion Solution Key Page';
      previewArea.appendChild(keyLabel);

      const keySheet = document.createElement('div');
      keySheet.className = `print-sheet paper-${paperSize} print-key-sheet`;
      keySheet.innerHTML = `
        <div class="print-key-heading">Rush Hour Studio — Answer Key</div>
        <div class="print-key-grid">
          ${cards
            .map(
              (c, i) => `
            <div class="print-key-entry">
              <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.86rem;">
                <span>${c.cardNumber ? `Card #${c.cardNumber}` : `Card #${i + 1}`}${c.title ? ` — ${c.title}` : ''}</span>
                <span>${c.optimalMoves} moves (${DIFFICULTY_LABELS[c.difficulty]})</span>
              </div>
              <div class="print-solution-list">
                ${c.solution.map((m, idx) => `<span class="print-step-pill">${idx + 1}.${formatMoveNotation(m)}</span>`).join('')}
              </div>
            </div>
          `,
            )
            .join('')}
        </div>
      `;
      previewArea.appendChild(keySheet);
    }
  };

  const generateFreshSheet = async () => {
    isGenerating = true;
    generateBtn.disabled = true;
    renderPreview();
    try {
      const difficulties = getMixDifficulties(packMix, packCount);
      const exclude = ctx.getSolvedHistory().map((r) => r.fingerprint);
      const { promise } = engineClient.generateBatch({
        difficulties,
        inventory: ctx.getInventory(),
        excludeFingerprints: exclude,
        startCardNumber: ctx.getNextCardNumber(),
        maxTimePerCardMs: packMix === 'grandmaster' || packMix === 'ramp' ? 5000 : 2500,
      });
      freshPuzzles = await promise;
    } catch {
      ctx.onNotify('Failed to generate print sheet');
    } finally {
      isGenerating = false;
      generateBtn.disabled = false;
      renderPreview();
    }
  };

  // Toggle buttons helper
  const bindSegGroup = (attr: string, onChange: (val: string) => void) => {
    const btns = Array.from(root.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`));
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
        onChange(btn.getAttribute(`data-${attr}`)!);
      });
    });
  };

  bindSegGroup('source', (val) => {
    sourceMode = val as SourceMode;
    freshControls.hidden = sourceMode !== 'fresh';
    queueControls.hidden = sourceMode !== 'queue';
    renderQueueList();
    renderPreview();
  });
  bindSegGroup('paper', (val) => {
    paperSize = val as PaperSize;
    renderPreview();
  });
  bindSegGroup('layout', (val) => {
    layoutMode = val as LayoutMode;
    renderPreview();
  });
  bindSegGroup('ink', (val) => {
    inkMode = val as InkMode;
    renderPreview();
  });
  bindSegGroup('sol', (val) => {
    solutionMode = val as SolutionMode;
    renderPreview();
  });

  countSelect.addEventListener('change', () => {
    packCount = parseInt(countSelect.value, 10) || 4;
  });
  mixSelect.addEventListener('change', () => {
    packMix = mixSelect.value as PackMix;
  });
  generateBtn.addEventListener('click', () => generateFreshSheet());
  clearQueueBtn.addEventListener('click', () => ctx.onClearQueue());

  qrToggle.addEventListener('change', () => {
    includeQr = qrToggle.checked;
    qrUrlRow.hidden = !includeQr;
    renderPreview();
  });
  qrUrlInput.addEventListener('change', () => {
    qrBaseUrl = qrUrlInput.value.trim() || `${location.origin}${location.pathname}`;
    saveQrBaseUrl(qrBaseUrl);
    renderPreview();
  });

  printBtn.addEventListener('click', () => {
    applyDynamicPageStyle(paperSize);
    window.print();
  });

  renderQueueList();
  applyDynamicPageStyle(paperSize);
  updateLocalhostWarning();

  return {
    element: root,
    refreshQueue: () => {
      renderQueueList();
      if (sourceMode === 'queue') renderPreview();
    },
    refreshSettings: () => {
      if (getActiveCards().length > 0) renderPreview();
    },
    onActivated: () => {
      renderQueueList();
      if (sourceMode === 'fresh' && freshPuzzles.length === 0 && !isGenerating) {
        generateFreshSheet();
      } else {
        renderPreview();
      }
    },
  };
}
