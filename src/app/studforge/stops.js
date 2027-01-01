// The homepage plays five scenes from a longer storyboard. Each stop is a
// frame of journey.js. Scenes that were not neighbors leave their first frame,
// then arrive at the next one: both halves are mid-flight, so the cut is hidden
// by loose bricks. Nothing in the storyboard itself changes.
export const scenes = [
  { id: 'explode', name: 'Start', frame: 0 },
  { id: 'scan', name: 'Scan your bricks', frame: 7 },
  { id: 'gap', name: 'See the gap', frame: 10 },
  { id: 'piece', name: 'Get the piece', frame: 13 },
  { id: 'build', name: 'Build it', frame: 9 },
];
export const lastScene = scenes.length - 1;

/** Storyboard position for a scene position, e.g. 1.25 is a quarter of the way from Scan to See the gap. */
export function storyPosition(at) {
  const i = Math.max(0, Math.min(lastScene, Math.floor(at)));
  const from = scenes[i].frame;
  const t = Math.max(0, at - i);
  if (!t || i === lastScene) return from;
  const to = scenes[i + 1].frame;
  return t < 0.5 ? from + t : to - 1 + t;
}

// The still and reversible image sheets needed around a scene position.
export function nearbyArt(at) {
  const sheets = new Set(),
    stills = new Set();
  const i = Math.max(0, Math.min(lastScene, Math.floor(at)));
  for (let n = Math.max(0, i - 1); n <= Math.min(lastScene, i + 1); n++) stills.add(scenes[n].frame);
  for (const n of [i - 1, i]) {
    if (n < 0 || n >= lastScene) continue;
    sheets.add(scenes[n].frame);
    sheets.add(scenes[n + 1].frame - 1);
  }
  return { sheets, stills };
}

// Links to chapters of the old, longer story. Numbers stay on this page.
export const anchors = {
  '#rocket': 0,
  '#explore': 0,
  '#explode': 0,
  '#scan': 1,
  '#vault': 1,
  '#gap': 2,
  '#piece': 3,
  '#guide': 4,
  '#build': 4,
};
export const moved = {
  '#camera': '/studforge/parts-lab?shape=Bracket',
  '#helmet': '/studforge/parts-lab?shape=Stand',
  '#gridiron': '/studforge/app?idea=KC%20Gridiron&v=1',
  '#mahomes': '/studforge/app?idea=KC%20Gridiron&v=1',
  '#kelce': '/studforge/app?idea=KC%20Gridiron&v=3',
  '#walker': '/studforge/app?idea=KC%20Gridiron&v=5',
  '#clubs': '/studforge/clubs',
  '#business': '/studforge/business',
};
