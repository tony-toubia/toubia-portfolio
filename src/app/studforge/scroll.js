// Ease into a short still interval without moving the native scrollbar.
// A user who stops between two chapters can keep inspecting that transition.
export function storyProgress(raw, settled=false) {
  const chapter=Math.round(raw), delta=raw-chapter;
  const distance=Math.abs(delta);
  const rest=.075;
  if(distance<=rest)return chapter;
  const t=(distance-rest)/(.5-rest);
  const ramp=t*t*(2-t);
  // Converge on a nearby stop, but keep the same position in the
  // middle of the journey, even when the user lets go.
  const u=settled ? Math.max(0,Math.min(1,(distance-.16)/.20)) : 1;
  return chapter+Math.sign(delta)*.5*ramp*u*u*(3-2*u);
}

// Each transition samples 16 steps. Align the live stand and its overlay
// for the same half-step on either side of the completed poster.
export function atLineup(progress) {
  return Math.abs(progress - 15) <= 1 / 32;
}
