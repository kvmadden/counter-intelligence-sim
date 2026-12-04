// Heights at the stage's native render width. The capture script uses the same
// sizes as the game, so it can reproduce each camera framing without a UI overlay.
export const STILL_HEIGHTS = { panoramic: 100, wide: 150, square: 200, portrait: 252, tall: 304 };

export function closestStill(nativeHeight) {
  let best = "square";
  let bestFit = 0;
  for (const [name, height] of Object.entries(STILL_HEIGHTS)) {
    // Proportion of the viewport occupied by this frame when it is fitted whole.
    const fit = Math.min(height / nativeHeight, nativeHeight / height);
    if (fit > bestFit) {
      best = name;
      bestFit = fit;
    }
  }
  return best;
}
