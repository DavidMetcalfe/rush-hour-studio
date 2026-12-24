import {
  ALL_VEHICLE_IDS,
  INVENTORY_PRESETS,
  VEHICLES,
} from '../engine/pieces.ts';
import type {
  InventoryConfig,
  SolvedRecord,
  VehicleEdition,
} from '../engine/types.ts';
import { DIFFICULTY_LABELS } from '../engine/types.ts';
import type { ThemePreference } from '../state/storage.ts';
import {
  applyThemePreference,
  getResolvedSystemTheme,
  loadThemePreference,
} from '../state/storage.ts';

function attachClosedByFallback(dialog: HTMLDialogElement): void {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e: PointerEvent) => {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = outside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && outside(e)) dialog.close();
  });
}

export interface SettingsDialogCallbacks {
  getInventory: () => InventoryConfig;
  setInventory: (inv: InventoryConfig) => void;
  getEdition: () => VehicleEdition;
  setEdition: (edition: VehicleEdition) => void;
  getShowCoordinates: () => boolean;
  setShowCoordinates: (show: boolean) => void;
  getNextCardNumber: () => number;
  setNextCardNumber: (n: number) => void;
  onNotify: (msg: string) => void;
}

export function createSettingsDialog(cb: SettingsDialogCallbacks): {
  element: HTMLDialogElement;
  open: () => void;
} {
  const dialog = document.createElement('dialog');
  dialog.id = 'settings-dialog';
  dialog.setAttribute('aria-labelledby', 'settings-dialog-title');
  dialog.setAttribute('closedby', 'any');
  attachClosedByFallback(dialog);

  const renderContent = () => {
    const inv = cb.getInventory();
    const edition = cb.getEdition();
    const enabled = new Set(inv.enabledIds);
    const theme = loadThemePreference();
    const sysTheme = getResolvedSystemTheme();

    dialog.innerHTML = `
      <div class="dialog-header">
        <h1 class="dialog-title" id="settings-dialog-title">Box &amp; Settings</h1>
        <form method="dialog">
          <button type="submit" class="btn btn-sm" aria-label="Close settings">Close</button>
        </form>
      </div>
      <div class="dialog-body">
        <fieldset class="theme-fieldset">
          <legend>Appearance</legend>
          <div class="theme-radios">
            <label class="theme-radio-label">
              <input type="radio" name="theme-pref" value="system" ${theme === 'system' ? 'checked' : ''} />
              System (${sysTheme})
            </label>
            <label class="theme-radio-label">
              <input type="radio" name="theme-pref" value="light" ${theme === 'light' ? 'checked' : ''} />
              Light
            </label>
            <label class="theme-radio-label">
              <input type="radio" name="theme-pref" value="dark" ${theme === 'dark' ? 'checked' : ''} />
              Dark
            </label>
          </div>
        </fieldset>

        <fieldset class="theme-fieldset">
          <legend>Vehicle Color Set</legend>
          <div class="theme-radios" style="grid-template-columns:repeat(2,1fr);">
            <label class="theme-radio-label">
              <input type="radio" name="edition-pref" value="modern" ${edition === 'modern' ? 'checked' : ''} />
              Modern (Silver &amp; Beige)
            </label>
            <label class="theme-radio-label">
              <input type="radio" name="edition-pref" value="vintage" ${edition === 'vintage' ? 'checked' : ''} />
              Vintage (Black &amp; Tan)
            </label>
          </div>
        </fieldset>

        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-block-end:8px;">
            <span class="section-label" style="margin:0;">Physical Vehicle Set (toggle missing pieces)</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm btn-subtle" data-preset="classic">Classic 16</button>
              <button type="button" class="btn btn-sm btn-subtle" data-preset="compact">Compact</button>
            </div>
          </div>
          <div class="inventory-grid" id="inv-grid"></div>
        </div>

        <div class="inline-fields">
          <div class="field-row">
            <label for="cfg-max-small">Max Small Cars (0–11)</label>
            <input id="cfg-max-small" class="text-input" type="number" min="0" max="11" value="${inv.maxSmallCars}" />
          </div>
          <div class="field-row">
            <label for="cfg-max-trucks">Max Trucks (0–4)</label>
            <input id="cfg-max-trucks" class="text-input" type="number" min="0" max="4" value="${inv.maxTrucks}" />
          </div>
        </div>

        <div class="inline-fields" style="align-items:end;">
          <div class="field-row">
            <label for="cfg-next-card">Next Card Number</label>
            <input id="cfg-next-card" class="text-input" type="number" min="1" max="9999" value="${cb.getNextCardNumber()}" />
          </div>
          <label class="checkbox-row" style="padding-block:8px;">
            <input id="cfg-coords" type="checkbox" ${cb.getShowCoordinates() ? 'checked' : ''} />
            Show A–F / 1–6 coordinates
          </label>
        </div>
      </div>
      <div class="dialog-footer">
        <form method="dialog">
          <button type="submit" class="btn btn-primary" autofocus>Done</button>
        </form>
      </div>
    `;

    const grid = dialog.querySelector<HTMLElement>('#inv-grid')!;
    for (const id of ALL_VEHICLE_IDS) {
      const def = VEHICLES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-toggle';
      btn.setAttribute('aria-pressed', String(enabled.has(id)));
      if (id === 'X') btn.disabled = true;
      btn.innerHTML = `
        <span class="piece-swatch" style="background:${def.color};"></span>
        <span>${def.name.replace('Royal Blue', 'Blue')}</span>
      `;
      if (id !== 'X') {
        btn.addEventListener('click', () => {
          const cur = cb.getInventory();
          const set = new Set(cur.enabledIds);
          if (set.has(id)) set.delete(id);
          else set.add(id);
          set.add('X');
          const nextIds = ALL_VEHICLE_IDS.filter((vid) => set.has(vid));
          cb.setInventory({ ...cur, enabledIds: nextIds });
          btn.setAttribute('aria-pressed', String(set.has(id)));
        });
      }
      grid.appendChild(btn);
    }

    dialog.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset as 'classic' | 'compact';
        const preset = INVENTORY_PRESETS[key];
        cb.setInventory({
          enabledIds: [...preset.enabledIds],
          maxSmallCars: preset.maxSmallCars,
          maxTrucks: preset.maxTrucks,
        });
        cb.onNotify(`Applied ${key === 'classic' ? 'Classic 16-Piece' : 'Compact'} preset`);
        renderContent();
      });
    });

    dialog.querySelectorAll<HTMLInputElement>('input[name="theme-pref"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        applyThemePreference(radio.value as ThemePreference);
      });
    });

    dialog.querySelectorAll<HTMLInputElement>('input[name="edition-pref"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        const nextEd = radio.value as VehicleEdition;
        cb.setEdition(nextEd);
        cb.onNotify(
          `Switched to ${nextEd === 'modern' ? 'Modern (Silver & Beige)' : 'Vintage (Black & Tan)'} set`,
        );
        renderContent();
      });
    });

    const maxSmallInput = dialog.querySelector<HTMLInputElement>('#cfg-max-small')!;
    maxSmallInput.addEventListener('change', () => {
      const val = Math.max(0, Math.min(11, parseInt(maxSmallInput.value, 10) || 0));
      maxSmallInput.value = String(val);
      cb.setInventory({ ...cb.getInventory(), maxSmallCars: val });
    });

    const maxTrucksInput = dialog.querySelector<HTMLInputElement>('#cfg-max-trucks')!;
    maxTrucksInput.addEventListener('change', () => {
      const val = Math.max(0, Math.min(4, parseInt(maxTrucksInput.value, 10) || 0));
      maxTrucksInput.value = String(val);
      cb.setInventory({ ...cb.getInventory(), maxTrucks: val });
    });

    const nextCardInput = dialog.querySelector<HTMLInputElement>('#cfg-next-card')!;
    nextCardInput.addEventListener('change', () => {
      const val = Math.max(1, Math.min(9999, parseInt(nextCardInput.value, 10) || 41));
      nextCardInput.value = String(val);
      cb.setNextCardNumber(val);
    });

    const coordsCheckbox = dialog.querySelector<HTMLInputElement>('#cfg-coords')!;
    coordsCheckbox.addEventListener('change', () => {
      cb.setShowCoordinates(coordsCheckbox.checked);
    });
  };

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });

  return {
    element: dialog,
    open: () => {
      renderContent();
      dialog.showModal();
    },
  };
}

export interface HistoryDialogCallbacks {
  getHistory: () => SolvedRecord[];
  onClearHistory: () => void;
  onOpenCode: (code: string) => void;
  onQueueCode: (code: string) => void;
}

export function createHistoryDialog(cb: HistoryDialogCallbacks): {
  element: HTMLDialogElement;
  open: () => void;
} {
  const dialog = document.createElement('dialog');
  dialog.id = 'history-dialog';
  dialog.setAttribute('aria-labelledby', 'history-dialog-title');
  dialog.setAttribute('closedby', 'any');
  attachClosedByFallback(dialog);

  const renderContent = () => {
    const history = cb.getHistory();
    const hardest = history.reduce((max, r) => Math.max(max, r.optimalMoves), 0);
    const counts = {
      beginner: 0,
      intermediate: 0,
      advanced: 0,
      expert: 0,
      grandmaster: 0,
    };
    for (const r of history) counts[r.difficulty]++;

    dialog.innerHTML = `
      <div class="dialog-header">
        <h1 class="dialog-title" id="history-dialog-title">Solved Progress</h1>
        <form method="dialog">
          <button type="submit" class="btn btn-sm" aria-label="Close history">Close</button>
        </form>
      </div>
      <div class="dialog-body">
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-card-num">${history.length}</div>
            <div class="stat-card-lbl">Solved</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-num">${hardest || '—'}</div>
            <div class="stat-card-lbl">Hardest</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-num">${counts.expert + counts.grandmaster}</div>
            <div class="stat-card-lbl">Exp / GM</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-num">${counts.beginner + counts.intermediate + counts.advanced}</div>
            <div class="stat-card-lbl">Beg–Adv</div>
          </div>
        </div>

        <div>
          <div class="section-label">Recent Solved Cards</div>
          <div class="history-list" id="history-list"></div>
        </div>
      </div>
      <div class="dialog-footer" style="justify-content:space-between;">
        <button type="button" class="btn btn-sm" id="clear-history-btn" ${history.length === 0 ? 'disabled' : ''}>Clear History</button>
        <form method="dialog">
          <button type="submit" class="btn btn-primary" autofocus>Done</button>
        </form>
      </div>
    `;

    const listEl = dialog.querySelector<HTMLElement>('#history-list')!;
    if (history.length === 0) {
      listEl.innerHTML = `<p style="color:var(--text-muted);font-size:0.88rem;padding:12px 0;">No cards marked solved yet. Finish a puzzle on the Play tab and click <strong>Mark Solved</strong> to track progress.</p>`;
    } else {
      for (const rec of history.slice().reverse()) {
        const row = document.createElement('div');
        row.className = 'history-row';
        const label = rec.cardNumber ? `Card #${rec.cardNumber}` : 'Custom Card';
        const dateStr = new Date(rec.solvedAt).toLocaleDateString();
        row.innerHTML = `
          <div class="history-row-main">
            <strong>${label}</strong>
            <span class="diff-badge ${rec.difficulty}">${DIFFICULTY_LABELS[rec.difficulty]}</span>
            <span style="color:var(--text-muted);">${rec.optimalMoves} moves · ${dateStr}</span>
          </div>
          <button type="button" class="btn btn-sm btn-subtle" data-action="open">Open</button>
          <button type="button" class="btn btn-sm btn-subtle" data-action="queue">+ Print</button>
        `;
        row.querySelector('[data-action="open"]')!.addEventListener('click', () => {
          cb.onOpenCode(rec.code);
          dialog.close();
        });
        row.querySelector('[data-action="queue"]')!.addEventListener('click', () => {
          cb.onQueueCode(rec.code);
        });
        listEl.appendChild(row);
      }
    }

    const clearBtn = dialog.querySelector<HTMLButtonElement>('#clear-history-btn')!;
    let confirmPending = false;
    clearBtn.addEventListener('click', () => {
      if (!confirmPending) {
        confirmPending = true;
        clearBtn.textContent = 'Click again to clear';
        return;
      }
      cb.onClearHistory();
      renderContent();
    });
  };

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });

  return {
    element: dialog,
    open: () => {
      renderContent();
      dialog.showModal();
    },
  };
}
