export const kitStep = 1 / 40;
export const players = [
  { id: 'mahomes', first: 'Patrick', name: 'Mahomes', number: 15, variant: 1, count: 980, pose: 'Throw' },
  { id: 'kelce', first: 'Travis', name: 'Kelce', number: 87, variant: 3, count: 982, pose: 'Catch' },
  { id: 'walker', first: 'Kenneth', name: 'Walker', number: 9, variant: 5, count: 968, pose: 'Run' },
].map((player, i) => ({
  ...player,
  frame: 16 + i,
  text: [
    'Turn his waist and draw back the throwing arm. Add the helmet to finish the look.',
    'Bring the gloves together for a catch. Adjust the elbows and turn his head toward the ball.',
    'Drive one knee up and tuck the ball against his side. Try a longer stride.',
  ][i],
  href: '/studforge/app?idea=KC%20Gridiron&v=' + player.variant,
}));

export const clubFrame = 16 + players.length;

// One still and one reversible 5 × 3 sheet per kit. Only the completed
// still includes the portrait. Both the WebGL and poster paths share this clock.
export function gridironFrame(position) {
  const player = players.find((p) => p.frame === Math.round(position));
  if (!player) return null;
  const distance = Math.abs(position - player.frame);
  // At an exact half chapter, one of the neighbors owns the boundary.
  // Keep the first tile for a full tick on either side of that boundary.
  const tile = Math.max(0, Math.min(15, Math.ceil((0.5 - distance) / kitStep - 1e-8) - 1));
  return { player, tile };
}

// A direct chapter selection bypasses previous chapters but still builds
// the selected kit. Restored scroll positions between chapters stay intact.
export function chapterStart(target, reducedMotion) {
  return !reducedMotion && players.some((p) => p.frame === target) ? target - 0.5 : target;
}

export function kitArt(id, bricks = false) {
  return '/studforge/story/kc-' + id + (bricks ? '-bricks' : '') + '.webp';
}
