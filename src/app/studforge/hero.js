import { racer } from './models.js';

// Facts about the car on the homepage, counted from the model that is drawn.
const names = new Map([
  [0xe92314, 'Red'],
  [0xffbb00, 'Yellow'],
  [0x0766ca, 'Blue'],
  [0xfffaf0, 'White'],
  [0x1a1b21, 'Black'],
  [0x18171b, 'Black'],
  [0x0b3e57, 'Dark blue'],
]);
const fmt = (w, d) => Math.min(w, d) + ' × ' + Math.max(w, d);

/** The same size-based estimate as buy.js uses for parts without a listed price. */
export function pieceInfo(p) {
  const color = names.get(p.c) ?? 'Mixed';
  const studs = Math.round(p.w * p.d);
  if (p.shape === 'tire') return { name: 'Wheel and tire', color, price: 0.35 };
  if (p.shape === 'disc')
    return { name: 'Round ' + fmt(p.w, p.d) + (p.h > 1 ? ' brick' : p.studs ? ' plate' : ' tile'), color, price: 0.06 + 0.04 * studs };
  if (p.h > 1) return { name: fmt(p.w, p.d) + ' brick', color, price: 0.05 + 0.025 * studs };
  if (!p.studs) return { name: fmt(p.w, p.d) + ' tile', color, price: 0.04 + 0.03 * studs };
  return { name: fmt(p.w, p.d) + ' plate', color, price: 0.03 + 0.02 * studs };
}

export function heroStats() {
  const parts = racer();
  const price = parts.reduce((sum, p) => sum + pieceInfo(p).price, 0);
  return {
    pieces: parts.length,
    layers: new Set(parts.map((p) => p.layer).filter(Number.isFinite)).size,
    price: Math.round(price),
  };
}

// A burst lasts 700ms, plus a stagger of 6ms a brick that is capped at 300ms.
export const burst = { travel: 700, stagger: 300 };
export const burstTime = burst.travel + burst.stagger;

/** One brick's progress (0 fitted, 1 loose) for an overall 0..1 value. Reversible. */
export function looseness(value, rank) {
  const share = burst.stagger / burstTime;
  const t = Math.max(0, Math.min(1, (value - rank * share) / (1 - share)));
  return 1 - (1 - t) ** 3;
}
