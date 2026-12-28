// The drawn skies (TOWER_SPEC.md §9.1): five that follow the climb's tiers in turn, and what drifts in each.
const SKIES = ['dawn', 'noon', 'dusk', 'night', 'aurora'] as const;
export type Sky = (typeof SKIES)[number];

/** The sky's picture for a tier. */
export function skyArt(tier: number): Sky {
  return SKIES[(tier - 1) % SKIES.length];
}

/** Which cloud drawing each of a sky's three clouds shows. */
export const SKY_CLOUDS: Record<Sky, string> = { dawn: 'aba', noon: 'aab', dusk: 'aba', night: 'aba', aurora: 'aba' };
