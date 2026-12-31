import { test } from 'node:test';
import assert from 'node:assert/strict';
import { racer, rocket, robot, castle, plane, matchPieces } from '../../src/app/studforge/models.js';

const kits = [racer(), rocket(), robot(), castle(), plane()];

test('the story carries every identical copy exactly once between neighboring builds', () => {
  for (let step = 1; step < kits.length; step++) {
    const from = kits[step - 1],
      to = kits[step];
    const { pairs, usedFrom, usedTo } = matchPieces(from, to);
    assert.ok(pairs.length >= 10);
    assert.equal(usedFrom.size, pairs.length);
    assert.equal(usedTo.size, pairs.length);
    for (const { i, j, turn } of pairs) {
      const a = from[i],
        b = to[j];
      assert.deepEqual(
        [a.shape, a.studs, a.c, a.h, a.w, a.d],
        [b.shape, b.studs, b.c, b.h, turn ? b.d : b.w, turn ? b.w : b.d],
      );
    }
    const leftover = matchPieces(
      from.filter((_, i) => !usedFrom.has(i)),
      to.filter((_, j) => !usedTo.has(j)),
    );
    assert.equal(leftover.pairs.length, 0);
    assert.deepEqual(matchPieces(from, to).pairs, pairs);
  }
});

test('a rotated brick can transfer, but color, height and smooth tiles are distinct', () => {
  const piece = { shape: 'box', w: 1, d: 2, h: 1, studs: true, c: 0xff0000 };
  const turned = { ...piece, w: 2, d: 1 };
  const candidates = [{ ...piece, c: 0xff8800 }, { ...piece, h: 0.3 }, { ...piece, studs: false }, turned];
  assert.deepEqual(matchPieces([piece, piece], candidates).pairs, [{ i: 0, j: 3, turn: true }]);
});
