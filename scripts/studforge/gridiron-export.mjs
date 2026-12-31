// Rebuild the editable helmeted player after changing the CAD design.
// Run with node scripts/studforge/gridiron-export.mjs.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import '../../public/studforge/js/articulation-core.js';
globalThis.window = globalThis;
await import('../../public/studforge/js/gridiron.js');
const m = StudForgeGridiron.build();
const colors = {
  RED: 4,
  GOLD: 297,
  GREEN: 288,
  YELLOW: 14,
  BLACK: 0,
  WHITE: 15,
  BROWN: 70,
  DARK_GREY: 72,
  DARK_RED: 320,
  TRANS_BLUE: 43,
};
const owner = m.bricks.map((_, i) => (i < m.bodyStart ? 'Field' : i >= m.headStart ? 'Helmet' : 'Body'));
const origins = { Field: [0, 0, 0], Body: [0, 0, 0], Helmet: [0, m.bricks[m.headStart].y - 0.4, 0] },
  children = { Body: ['Field'], Field: [], Helmet: [] };
for (const control of m.motion.controls) {
  const j = control.joints[0];
  origins[control.id] = j.pivot;
  children[control.id] = [];
  children[control.parent || 'Body'].push(control.id);
  for (const i of j.members) if (i < m.headStart) owner[i] = control.id;
}
children.helmet.push('Helmet');
const ids = ['Body', ...Object.keys(origins).filter((k) => k !== 'Body')];
const files = Object.fromEntries(
  ids.map((id) => [id, id === 'Body' ? 'KC-Gridiron.ldr' : id === 'helmet' ? 'Neck.ldr' : id + '.ldr']),
);
const T = ([x, y, z]) => [x, -y, -z].map((v) => Math.round(v * 20));
const matrix = (m) => m.map((v, i) => ([1, 2, 3, 6].includes(i) ? -v : v));
const lines = [];
for (const id of ids) {
  const title =
    id === 'Body' ? `KC Gridiron - ${m.bricks.length} piece prototype` : id.replace(/([A-Z])/g, ' $1').trim();
  lines.push(
    '0 FILE ' + files[id],
    '0 ' + title,
    '0 Name: ' + files[id],
    '0 Author: StudForge',
    '0 !LDRAW_ORG Unofficial_Model',
  );
  if (id === 'Body')
    lines.push('0 // Unofficial fan concept. Check fit, color availability and stability before ordering.');
  const relative = (pt) => T(pt.map((v, i) => v - origins[id][i]));
  let layer = -1;
  m.bricks.forEach((b, i) => {
    if (owner[i] !== id) return;
    if (layer !== b.layer) {
      if (layer !== -1) lines.push('0 STEP');
      lines.push('0 // ' + m.stages[b.layer].replaceAll('•', '-').replaceAll('×', 'x'));
      layer = b.layer;
    }
    assert.ok(Number.isInteger(colors[b.color]));
    if (b.ink) lines.push('0 // Optional label ' + b.ink.label + ' ' + b.ink.style);
    lines.push(
      [1, colors[b.color], ...relative([b.x, b.y, b.z]), ...matrix(b.matrix), b.partId + '.dat'].join(' '),
    );
  });
  for (const child of children[id])
    lines.push(
      '0 STEP',
      [1, 16, ...relative(origins[child]), 1, 0, 0, 0, 1, 0, 0, 0, 1, files[child]].join(' '),
    );
  lines.push('0 NOFILE', '');
}
const dst = new URL('../../public/studforge/designs/kc-gridiron.mpd', import.meta.url);
fs.writeFileSync(dst, lines.join('\r\n'));
