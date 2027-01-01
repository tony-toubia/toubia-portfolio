import { players, clubFrame, kitStep } from './gridiron-story.js';

// Ease into a short still interval without moving the native scrollbar.
// A user who stops between two chapters can keep inspecting that transition.
export function storyProgress(raw, settled = false) {
  const chapter = Math.round(raw),
    delta = raw - chapter;
  const distance = Math.abs(delta);
  const rest = 0.075;
  if (distance <= rest) return chapter;
  const t = (distance - rest) / (0.5 - rest);
  const ramp = t * t * (2 - t);
  // Converge on a nearby stop, but keep the same position in the
  // middle of the journey, even when the user lets go.
  const u = settled ? Math.max(0, Math.min(1, (distance - 0.16) / 0.2)) : 1;
  return chapter + Math.sign(delta) * 0.5 * ramp * u * u * (3 - 2 * u);
}

// Each transition samples 16 steps. Align the live stand and its overlay
// for the same half-step on either side of the completed poster.
export function atLineup(progress) {
  return Math.abs(progress - 15) <= 1 / 32;
}

// A fling can span several chapters between draws on a slower phone.
// Show each assembled stop, even when the next native scroll event is far ahead.
export function nextPose(current, target, damping) {
  const delta = target - current;
  if (!delta) return target;
  const limit = delta > 0 ? Math.floor(current) + 1 : Math.ceil(current) - 1;
  const step = Math.min(
    Math.abs(delta) < 0.002 ? Math.abs(delta) : Math.abs(delta) * damping,
    // Give both the outgoing and incoming brick assemblies a full
    // sequence even when a swipe crosses several player displays.
    current >= players[0].frame - 1 && current <= clubFrame ? kitStep : 1 / 16,
    Math.abs(limit - current),
  );
  return current + Math.sign(delta) * step;
}
