import { VEHICLES } from './pieces.ts';
import { validateCars } from './solver.ts';
import type { Car, VehicleId } from './types.ts';

export interface DecodedPuzzlePayload {
  cars: Car[];
  cardNumber?: number;
  title?: string;
  creator?: string;
}

/**
 * Compact URL-safe encoding:
 * Each car = 2 chars: [idChar][posBase36]
 *   - Uppercase idChar = horizontal, lowercase idChar = vertical
 *   - posBase36 = (row * 6 + col).toString(36) in '0'..'z'
 * Optional metadata appended with '~': ~cardNum~title~creator
 */
export function encodePuzzle(
  cars: Car[],
  meta?: { cardNumber?: number; title?: string; creator?: string },
): string {
  const parts: string[] = [];
  for (const c of cars) {
    const idChar = c.isHorizontal ? c.id.toUpperCase() : c.id.toLowerCase();
    const posChar = (c.row * 6 + c.col).toString(36);
    parts.push(idChar + posChar);
  }
  let code = parts.join('');
  if (meta && (meta.cardNumber !== undefined || meta.title || meta.creator)) {
    const numStr = meta.cardNumber !== undefined ? String(meta.cardNumber) : '';
    const titleStr = meta.title ? encodeURIComponent(meta.title) : '';
    const creatorStr = meta.creator ? encodeURIComponent(meta.creator) : '';
    if (creatorStr) {
      code += `~${numStr}~${titleStr}~${creatorStr}`;
    } else if (titleStr) {
      code += `~${numStr}~${titleStr}`;
    } else if (numStr) {
      code += `~${numStr}`;
    }
  }
  return code;
}

export function decodePuzzle(rawCode: string): DecodedPuzzlePayload | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const trimmed = rawCode.trim();
  const [boardPart, numPart, titlePart, creatorPart] = trimmed.split('~');
  if (!boardPart || boardPart.length % 2 !== 0 || boardPart.length < 2) {
    return null;
  }

  const cars: Car[] = [];
  for (let i = 0; i < boardPart.length; i += 2) {
    const idChar = boardPart[i];
    const posChar = boardPart[i + 1];
    const upperId = idChar.toUpperCase() as VehicleId;
    const def = VEHICLES[upperId];
    if (!def) return null;

    const pos = parseInt(posChar, 36);
    if (Number.isNaN(pos) || pos < 0 || pos >= 36) return null;

    const row = Math.floor(pos / 6);
    const col = pos % 6;
    const isHorizontal = idChar === upperId;

    cars.push({
      id: upperId,
      row,
      col,
      length: def.length,
      isHorizontal,
    });
  }

  // Ensure X is at index 0 if encoded out of order
  const redIdx = cars.findIndex((c) => c.id === 'X');
  if (redIdx > 0) {
    const [red] = cars.splice(redIdx, 1);
    cars.unshift(red);
  }

  if (!validateCars(cars).valid) return null;

  let cardNumber: number | undefined;
  if (numPart) {
    const parsed = parseInt(numPart, 10);
    if (!Number.isNaN(parsed) && parsed > 0) cardNumber = parsed;
  }

  let title: string | undefined;
  let creator: string | undefined;
  try {
    if (titlePart) title = decodeURIComponent(titlePart);
    if (creatorPart) creator = decodeURIComponent(creatorPart);
  } catch {
    // Ignore malformed URI components
  }

  return { cars, cardNumber, title, creator };
}

/**
 * Canonical layout fingerprint independent of cosmetic vehicle IDs/colors (except X).
 * Used to prevent duplicate puzzles even if piece colors were shuffled.
 */
export function computeFingerprint(cars: Car[]): string {
  const red = cars[0];
  const rest = cars
    .slice(1)
    .map((c) => `${c.row},${c.col},${c.length},${c.isHorizontal ? 'H' : 'V'}`)
    .sort();
  return `X:${red.row},${red.col}|${rest.join(';')}`;
}
