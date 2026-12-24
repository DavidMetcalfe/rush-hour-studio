import { VEHICLES } from '../engine/pieces.ts';
import { BOARD_SIZE, EXIT_ROW, getCarSlideBounds } from '../engine/solver.ts';
import type { Car, Move } from '../engine/types.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];
const ROW_LABELS = ['1', '2', '3', '4', '5', '6'];

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function buildVehicleNode(
  car: Car,
  index: number,
  cell: number,
  originX: number,
  originY: number,
  options: {
    bw?: boolean;
    interactive?: boolean;
    isHinted?: boolean;
    isSelected?: boolean;
  },
): SVGGElement {
  const def = VEHICLES[car.id];
  const isBw = Boolean(options.bw);
  const isRed = car.id === 'X';
  const pad = 4.5;
  const w = (car.isHorizontal ? car.length : 1) * cell - pad * 2;
  const h = (car.isHorizontal ? 1 : car.length) * cell - pad * 2;
  const x = originX + car.col * cell + pad;
  const y = originY + car.row * cell + pad;
  const rx = car.length === 3 ? 8 : 11;

  const g = el('g', {
    class: 'board-car-group',
    transform: `translate(${x}, ${y})`,
    'data-car-index': index,
    'data-car-id': car.id,
  });

  if (options.interactive) {
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    const orient = car.isHorizontal ? 'horizontal' : 'vertical';
    const typeLabel = car.length === 3 ? 'truck' : 'car';
    g.setAttribute(
      'aria-label',
      `${def.name}, ${orient} ${typeLabel} at ${COL_LABELS[car.col]}${car.row + 1}. Use arrow keys to move.`,
    );
  }

  // Focus / hint ring
  const ring = el('rect', {
    class: 'car-focus-outline',
    x: -3,
    y: -3,
    width: w + 6,
    height: h + 6,
    rx: rx + 3,
    fill: 'none',
    stroke: options.isHinted ? '#1d63dc' : '#38b6ff',
    'stroke-width': 3,
  });
  if (options.isHinted || options.isSelected) {
    ring.setAttribute('opacity', '1');
    if (options.isHinted) ring.classList.add('hint-pulse');
    if (options.isSelected) ring.setAttribute('stroke', '#e63946');
  }
  g.appendChild(ring);

  // Subtle drop shadow (color mode only for crisp printing)
  if (!isBw) {
    g.appendChild(
      el('rect', {
        x: 0,
        y: 3,
        width: w,
        height: h,
        rx,
        fill: 'rgba(0,0,0,0.22)',
      }),
    );
  }

  // Main chassis body (exact same silhouette in Color and B&W Grayscale)
  const fill = isBw ? def.bwFill : def.color;
  const stroke = isBw ? '#111827' : def.stroke;
  g.appendChild(
    el('rect', {
      x: 0,
      y: 0,
      width: w,
      height: h,
      rx,
      fill,
      stroke,
      'stroke-width': isBw ? 1.85 : 1.75,
    }),
  );

  // Palette for top-down vehicle details
  const isLightColor = !isBw && Boolean(def.isLight);
  const roofFill = isBw
    ? isRed
      ? 'rgba(255,255,255,0.16)'
      : 'rgba(255,255,255,0.65)'
    : isLightColor
      ? 'rgba(15,23,42,0.06)'
      : 'rgba(255,255,255,0.22)';
  const cargoFill = isBw
    ? 'rgba(255,255,255,0.65)'
    : isLightColor
      ? 'rgba(15,23,42,0.05)'
      : 'rgba(255,255,255,0.18)';
  const cargoStroke = isBw ? '#9ca3af' : 'rgba(0,0,0,0.14)';
  const cabSeam = isBw ? '#4b5563' : 'rgba(0,0,0,0.24)';
  const frontGlass = isBw
    ? isRed
      ? 'rgba(255,255,255,0.45)'
      : '#6b7280'
    : 'rgba(18,24,38,0.34)';
  const rearGlass = isBw
    ? isRed
      ? 'rgba(255,255,255,0.45)'
      : '#9ca3af'
    : 'rgba(18,24,38,0.26)';
  const headlightFill = isBw
    ? '#ffffff'
    : isRed
      ? '#fff59d'
      : isLightColor
        ? '#ffffff'
        : 'rgba(255,255,255,0.72)';
  const headlightStroke =
    isBw && !isRed ? '#4b5563' : isLightColor ? 'rgba(15,23,42,0.35)' : 'none';

  // Full top-down vehicle details in BOTH color and B&W grayscale modes
  if (car.length === 2) {
    if (car.isHorizontal) {
      g.appendChild(
        el('rect', {
          x: w * 0.17,
          y: h * 0.16,
          width: w * 0.64,
          height: h * 0.68,
          rx: 6,
          fill: roofFill,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.77,
          y: h * 0.17,
          width: w * 0.09,
          height: h * 0.66,
          rx: 3,
          fill: frontGlass,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.13,
          y: h * 0.18,
          width: w * 0.07,
          height: h * 0.64,
          rx: 3,
          fill: rearGlass,
        }),
      );
      const hlW = isRed ? 4 : 3.5;
      const hlX = w - (isRed ? 5 : 4.5);
      g.appendChild(
        el('rect', {
          x: hlX,
          y: h * 0.16,
          width: hlW,
          height: h * 0.18,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
      g.appendChild(
        el('rect', {
          x: hlX,
          y: h * 0.66,
          width: hlW,
          height: h * 0.18,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
    } else {
      g.appendChild(
        el('rect', {
          x: w * 0.16,
          y: h * 0.17,
          width: w * 0.68,
          height: h * 0.64,
          rx: 6,
          fill: roofFill,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.17,
          y: h * 0.77,
          width: w * 0.66,
          height: h * 0.09,
          rx: 3,
          fill: frontGlass,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.18,
          y: h * 0.13,
          width: w * 0.64,
          height: h * 0.07,
          rx: 3,
          fill: rearGlass,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.17,
          y: h - 4.5,
          width: w * 0.18,
          height: 3.5,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.65,
          y: h - 4.5,
          width: w * 0.18,
          height: 3.5,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
    }
  } else {
    // 3-cell truck: cargo box + seam + cab windshield + headlights
    if (car.isHorizontal) {
      g.appendChild(
        el('rect', {
          x: 6,
          y: 6,
          width: w * 0.68,
          height: h - 12,
          rx: 5,
          fill: cargoFill,
          stroke: cargoStroke,
          'stroke-width': 1,
        }),
      );
      g.appendChild(
        el('line', {
          x1: w * 0.78,
          y1: 2,
          x2: w * 0.78,
          y2: h - 2,
          stroke: cabSeam,
          'stroke-width': 2,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.82,
          y: h * 0.16,
          width: w * 0.09,
          height: h * 0.68,
          rx: 3,
          fill: frontGlass,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w - 4.5,
          y: h * 0.16,
          width: 3.5,
          height: h * 0.18,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w - 4.5,
          y: h * 0.66,
          width: 3.5,
          height: h * 0.18,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
    } else {
      g.appendChild(
        el('rect', {
          x: 6,
          y: 6,
          width: w - 12,
          height: h * 0.68,
          rx: 5,
          fill: cargoFill,
          stroke: cargoStroke,
          'stroke-width': 1,
        }),
      );
      g.appendChild(
        el('line', {
          x1: 2,
          y1: h * 0.78,
          x2: w - 2,
          y2: h * 0.78,
          stroke: cabSeam,
          'stroke-width': 2,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.16,
          y: h * 0.82,
          width: w * 0.68,
          height: h * 0.09,
          rx: 3,
          fill: frontGlass,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.16,
          y: h - 4.5,
          width: w * 0.18,
          height: 3.5,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
      g.appendChild(
        el('rect', {
          x: w * 0.66,
          y: h - 4.5,
          width: w * 0.18,
          height: 3.5,
          rx: 1.5,
          fill: headlightFill,
          stroke: headlightStroke,
          'stroke-width': headlightStroke === 'none' ? 0 : 0.75,
        }),
      );
    }
  }

  // Orientation- and length-aware label centered inside the roof / cargo box
  const label = car.isHorizontal ? def.fullLabel : def.shortLabel;
  let cx = w / 2;
  let cy = h / 2;
  let fontSize: number;
  let pillW: number;
  let pillH: number;

  if (car.isHorizontal) {
    if (car.length === 3) {
      cx = 6 + (w * 0.68) / 2;
      cy = h / 2;
      fontSize = 14;
      pillW = Math.min(108, Math.max(54, Math.round(label.length * 14 * 0.74 + 18)));
      pillH = 22;
    } else {
      cx = w * 0.485;
      cy = h / 2;
      fontSize = isRed
        ? 13.5
        : label.length >= 6
          ? 10.5
          : label.length === 5
            ? 11.5
            : 13;
      pillW = Math.min(62, Math.max(36, Math.round(label.length * fontSize * 0.72 + 12)));
      pillH = 19;
    }
  } else {
    if (car.length === 3) {
      cx = w / 2;
      cy = 6 + (h * 0.68) / 2;
    } else {
      cx = w / 2;
      cy = h * 0.485;
    }
    fontSize = label.length >= 4 ? 11.5 : 12.5;
    pillW = label.length >= 4 ? 40 : 36;
    pillH = 19;
  }

  if (isBw && !isRed) {
    g.appendChild(
      el('rect', {
        x: cx - pillW / 2,
        y: cy - pillH / 2,
        width: pillW,
        height: pillH,
        rx: 4,
        fill: '#ffffff',
        stroke: '#9ca3af',
        'stroke-width': 1,
      }),
    );
  }

  const text = el('text', {
    x: cx,
    y: cy + 0.5,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-family': 'ui-sans-serif, system-ui, sans-serif',
    'font-weight': 800,
    'font-size': fontSize,
    'letter-spacing': '-0.02em',
    fill: isBw ? (isRed ? '#ffffff' : '#111827') : def.textColor,
    'pointer-events': 'none',
  });
  text.textContent = label;
  g.appendChild(text);

  return g;
}

function drawHintOverlay(
  layer: SVGGElement,
  cars: Car[],
  hint: Move,
  cell: number,
  originX: number,
  originY: number,
): void {
  const car = cars[hint.carIndex];
  if (!car) return;

  const targetCol =
    hint.dir === 'L' ? car.col - hint.dist : hint.dir === 'R' ? car.col + hint.dist : car.col;
  const targetRow =
    hint.dir === 'U' ? car.row - hint.dist : hint.dir === 'D' ? car.row + hint.dist : car.row;

  const pad = 6;
  const tw = (car.isHorizontal ? car.length : 1) * cell - pad * 2;
  const th = (car.isHorizontal ? 1 : car.length) * cell - pad * 2;
  const tx = originX + targetCol * cell + pad;
  const ty = originY + targetRow * cell + pad;

  layer.appendChild(
    el('rect', {
      x: tx,
      y: ty,
      width: tw,
      height: th,
      rx: 9,
      fill: 'rgba(29, 99, 220, 0.16)',
      stroke: '#1d63dc',
      'stroke-width': 2.5,
      'stroke-dasharray': '7 5',
      class: 'hint-pulse',
    }),
  );

  const sx = originX + (car.col + (car.isHorizontal ? car.length : 1) / 2) * cell;
  const sy = originY + (car.row + (car.isHorizontal ? 1 : car.length) / 2) * cell;
  const ex = originX + (targetCol + (car.isHorizontal ? car.length : 1) / 2) * cell;
  const ey = originY + (targetRow + (car.isHorizontal ? 1 : car.length) / 2) * cell;

  layer.appendChild(
    el('line', {
      x1: sx,
      y1: sy,
      x2: ex,
      y2: ey,
      stroke: '#ffffff',
      'stroke-width': 10,
      'stroke-linecap': 'round',
      opacity: 0.9,
    }),
  );
  layer.appendChild(
    el('line', {
      x1: sx,
      y1: sy,
      x2: ex,
      y2: ey,
      stroke: '#1d63dc',
      'stroke-width': 5.5,
      'stroke-linecap': 'round',
    }),
  );

  const angle = Math.atan2(ey - sy, ex - sx);
  const headLen = 15;
  const p1x = ex - headLen * Math.cos(angle - Math.PI / 5.5);
  const p1y = ey - headLen * Math.sin(angle - Math.PI / 5.5);
  const p2x = ex - headLen * Math.cos(angle + Math.PI / 5.5);
  const p2y = ey - headLen * Math.sin(angle + Math.PI / 5.5);
  const tipX = ex + 6 * Math.cos(angle);
  const tipY = ey + 6 * Math.sin(angle);
  layer.appendChild(
    el('polygon', {
      points: `${tipX},${tipY} ${p1x},${p1y} ${p2x},${p2y}`,
      fill: '#1d63dc',
      stroke: '#ffffff',
      'stroke-width': 2,
    }),
  );
}

export interface BoardRenderOptions {
  showCoordinates?: boolean;
  bw?: boolean;
  hintMove?: Move | null;
  selectedCarIndex?: number | null;
}

function buildBoardGeometry(showCoordinates: boolean) {
  const cell = 64;
  const boardPx = cell * BOARD_SIZE; // 384
  const framePad = 14;
  const coordPad = showCoordinates ? 24 : 0;
  const exitPad = 24;
  const originX = coordPad + framePad;
  const originY = coordPad + framePad;
  const viewW = originX + boardPx + framePad + exitPad;
  const viewH = originY + boardPx + framePad + (showCoordinates ? 8 : 0);
  return { cell, boardPx, framePad, originX, originY, viewW, viewH };
}

function drawBoardBase(
  svg: SVGSVGElement,
  cars: Car[],
  opts: {
    showCoordinates: boolean;
    bw: boolean;
    interactive?: boolean;
    hintMove?: Move | null;
    selectedCarIndex?: number | null;
    onCellClick?: (row: number, col: number) => void;
  },
) {
  const { cell, boardPx, framePad, originX, originY, viewW, viewH } = buildBoardGeometry(
    opts.showCoordinates,
  );
  svg.setAttribute('viewBox', `0 0 ${viewW} ${viewH}`);

  // Outer frame
  const frameX = originX - framePad;
  const frameY = originY - framePad;
  const frameSize = boardPx + framePad * 2;
  svg.appendChild(
    el('rect', {
      x: frameX,
      y: frameY,
      width: frameSize,
      height: frameSize,
      rx: 18,
      fill: opts.bw ? '#111827' : 'var(--board-frame, #2a303c)',
    }),
  );

  // Inner well
  svg.appendChild(
    el('rect', {
      x: originX - 4,
      y: originY - 4,
      width: boardPx + 8,
      height: boardPx + 8,
      rx: 10,
      fill: opts.bw ? '#e5e7eb' : 'var(--board-well, #d8d3c9)',
    }),
  );

  // Exit cutout slot on row 3 (index 2) right edge
  const exitY = originY + EXIT_ROW * cell + 6;
  const exitH = cell - 12;
  svg.appendChild(
    el('rect', {
      x: originX + boardPx + 1,
      y: exitY,
      width: framePad + 8,
      height: exitH,
      rx: 3,
      fill: opts.bw ? '#ffffff' : 'var(--board-cell, #ebe7df)',
    }),
  );

  // Exit arrow outside frame
  const ax = originX + boardPx + framePad + 4;
  const ay = originY + EXIT_ROW * cell + cell / 2;
  svg.appendChild(
    el('polygon', {
      points: `${ax},${ay - 12} ${ax + 15},${ay} ${ax},${ay + 12}`,
      fill: opts.bw ? '#111827' : '#e63946',
    }),
  );

  // 36 recessed cells
  const cellsLayer = el('g');
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cellRect = el('rect', {
        x: originX + c * cell + 2.5,
        y: originY + r * cell + 2.5,
        width: cell - 5,
        height: cell - 5,
        rx: 6,
        fill: opts.bw ? '#ffffff' : 'var(--board-cell, #ebe7df)',
        stroke: opts.bw ? '#d1d5db' : 'none',
        'stroke-width': opts.bw ? 1 : 0,
      });
      if (opts.onCellClick) {
        cellRect.style.cursor = 'pointer';
        cellRect.addEventListener('click', () => opts.onCellClick!(r, c));
      }
      cellsLayer.appendChild(cellRect);
    }
  }
  svg.appendChild(cellsLayer);

  // Optional A-F / 1-6 setup coordinates
  if (opts.showCoordinates) {
    const coordFill = opts.bw ? '#374151' : 'var(--board-coord, #586070)';
    for (let c = 0; c < BOARD_SIZE; c++) {
      const t = el('text', {
        x: originX + c * cell + cell / 2,
        y: frameY - 8,
        'text-anchor': 'middle',
        'font-family': 'ui-sans-serif, system-ui, sans-serif',
        'font-weight': 700,
        'font-size': 13,
        fill: coordFill,
      });
      t.textContent = COL_LABELS[c];
      svg.appendChild(t);
    }
    for (let r = 0; r < BOARD_SIZE; r++) {
      const t = el('text', {
        x: frameX - 10,
        y: originY + r * cell + cell / 2,
        'text-anchor': 'end',
        'dominant-baseline': 'central',
        'font-family': 'ui-sans-serif, system-ui, sans-serif',
        'font-weight': 700,
        'font-size': 13,
        fill: coordFill,
      });
      t.textContent = ROW_LABELS[r];
      svg.appendChild(t);
    }
  }

  // Vehicles
  const carsLayer = el('g', { class: 'board-cars-layer' });
  cars.forEach((car, i) => {
    const node = buildVehicleNode(car, i, cell, originX, originY, {
      bw: opts.bw,
      interactive: opts.interactive,
      isHinted: opts.hintMove?.carIndex === i,
      isSelected: opts.selectedCarIndex === i,
    });
    carsLayer.appendChild(node);
  });
  svg.appendChild(carsLayer);

  // Hint overlay arrow
  if (opts.hintMove) {
    const hintLayer = el('g', { 'pointer-events': 'none' });
    drawHintOverlay(hintLayer, cars, opts.hintMove, cell, originX, originY);
    svg.appendChild(hintLayer);
  }

  return { cell, originX, originY, carsLayer };
}

export function renderStaticBoardSvg(
  cars: Car[],
  opts: BoardRenderOptions = {},
): SVGSVGElement {
  const svg = el('svg', {
    role: 'img',
    'aria-label': `Rush Hour 6 by 6 puzzle board with ${cars.length} vehicles`,
  });
  drawBoardBase(svg, cars, {
    showCoordinates: opts.showCoordinates ?? true,
    bw: opts.bw ?? false,
    interactive: false,
    hintMove: opts.hintMove ?? null,
    selectedCarIndex: opts.selectedCarIndex ?? null,
  });
  return svg;
}

export interface InteractiveBoardOptions extends BoardRenderOptions {
  onMove?: (move: Move) => void;
  onCarClick?: (carIndex: number, ev: MouseEvent) => void;
  onCarContextMenu?: (carIndex: number, ev: MouseEvent) => void;
  onCellClick?: (row: number, col: number) => void;
  draggable?: boolean;
}

export function renderInteractiveBoard(
  container: HTMLElement,
  cars: Car[],
  opts: InteractiveBoardOptions = {},
): SVGSVGElement {
  const svg = el('svg', {
    role: 'group',
    'aria-label': `Interactive Rush Hour 6 by 6 board with ${cars.length} vehicles`,
  });
  const showCoords = opts.showCoordinates ?? true;
  const draggable = opts.draggable ?? true;

  const { cell, originX, originY, carsLayer } = drawBoardBase(svg, cars, {
    showCoordinates: showCoords,
    bw: false,
    interactive: true,
    hintMove: opts.hintMove ?? null,
    selectedCarIndex: opts.selectedCarIndex ?? null,
    onCellClick: opts.onCellClick,
  });

  const pad = 4.5;
  const carGroups = Array.from(carsLayer.querySelectorAll<SVGGElement>('.board-car-group'));

  carGroups.forEach((group) => {
    const idx = Number(group.dataset.carIndex);
    const car = cars[idx];
    if (!car) return;

    if (opts.onCarContextMenu) {
      group.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        opts.onCarContextMenu!(idx, ev);
      });
    }

    // Keyboard arrow-key movement
    group.addEventListener('keydown', (ev) => {
      if (!draggable || !opts.onMove) {
        if ((ev.key === 'Enter' || ev.key === ' ') && opts.onCarClick) {
          ev.preventDefault();
          opts.onCarClick(idx, ev as unknown as MouseEvent);
        }
        return;
      }

      const bounds = getCarSlideBounds(cars, idx);
      const curPos = car.isHorizontal ? car.col : car.row;
      if (car.isHorizontal) {
        if (ev.key === 'ArrowLeft' && curPos > bounds.minPos) {
          ev.preventDefault();
          opts.onMove({ carIndex: idx, id: car.id, dir: 'L', dist: 1 });
        } else if (ev.key === 'ArrowRight' && curPos < bounds.maxPos) {
          ev.preventDefault();
          opts.onMove({ carIndex: idx, id: car.id, dir: 'R', dist: 1 });
        }
      } else {
        if (ev.key === 'ArrowUp' && curPos > bounds.minPos) {
          ev.preventDefault();
          opts.onMove({ carIndex: idx, id: car.id, dir: 'U', dist: 1 });
        } else if (ev.key === 'ArrowDown' && curPos < bounds.maxPos) {
          ev.preventDefault();
          opts.onMove({ carIndex: idx, id: car.id, dir: 'D', dist: 1 });
        }
      }
    });

    if (!draggable) {
      if (opts.onCarClick) {
        group.style.cursor = 'pointer';
        group.addEventListener('click', (ev) => {
          ev.stopPropagation();
          opts.onCarClick!(idx, ev);
        });
      }
      return;
    }

    // Pointer dragging along unobstructed legal slide range
    group.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || !opts.onMove) return;
      ev.preventDefault();
      group.setPointerCapture(ev.pointerId);
      group.classList.add('is-dragging');

      const rect = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      const scaleX = vb.width / Math.max(1, rect.width);
      const scaleY = vb.height / Math.max(1, rect.height);

      const startClientX = ev.clientX;
      const startClientY = ev.clientY;
      const curPos = car.isHorizontal ? car.col : car.row;
      const bounds = getCarSlideBounds(cars, idx);
      const minDeltaPx = (bounds.minPos - curPos) * cell;
      const maxDeltaPx = (bounds.maxPos - curPos) * cell;
      let latestDeltaPx = 0;

      const baseX = originX + car.col * cell + pad;
      const baseY = originY + car.row * cell + pad;

      const onMoveEv = (mv: PointerEvent) => {
        const rawDelta = car.isHorizontal
          ? (mv.clientX - startClientX) * scaleX
          : (mv.clientY - startClientY) * scaleY;
        latestDeltaPx = Math.max(minDeltaPx, Math.min(maxDeltaPx, rawDelta));
        const tx = car.isHorizontal ? baseX + latestDeltaPx : baseX;
        const ty = car.isHorizontal ? baseY : baseY + latestDeltaPx;
        group.setAttribute('transform', `translate(${tx}, ${ty})`);
      };

      const finish = (upEv: PointerEvent) => {
        group.removeEventListener('pointermove', onMoveEv);
        group.removeEventListener('pointerup', finish);
        group.removeEventListener('pointercancel', finish);
        group.classList.remove('is-dragging');
        if (group.hasPointerCapture(upEv.pointerId)) {
          group.releasePointerCapture(upEv.pointerId);
        }

        let cellDelta = Math.round(latestDeltaPx / cell);
        if (Math.abs(latestDeltaPx) < 6 && upEv.type === 'pointerup') {
          if (curPos < bounds.maxPos) cellDelta = 1;
          else if (curPos > bounds.minPos) cellDelta = -1;
        }

        const clampedTarget = Math.max(bounds.minPos, Math.min(bounds.maxPos, curPos + cellDelta));
        const dist = clampedTarget - curPos;
        if (dist !== 0 && opts.onMove) {
          const dir = car.isHorizontal
            ? dist > 0
              ? 'R'
              : 'L'
            : dist > 0
              ? 'D'
              : 'U';
          opts.onMove({
            carIndex: idx,
            id: car.id,
            dir,
            dist: Math.abs(dist),
          });
        } else {
          group.setAttribute('transform', `translate(${baseX}, ${baseY})`);
        }
      };

      group.addEventListener('pointermove', onMoveEv);
      group.addEventListener('pointerup', finish);
      group.addEventListener('pointercancel', finish);
    });
  });

  container.replaceChildren(svg);
  return svg;
}
