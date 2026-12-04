import type { ProcessRepository } from '@/src/ports/process-repository';
import type { UserId } from '@/src/domain/types';

import { LAUNCH_TEMPLATES } from '@/src/dev/launch-templates';
import {
  seedProcessSpecs,
  type ProcessSpec,
  type SeedProcessLibraryOptions,
} from '@/src/dev/process-seed';

/**
 * Extra hobby samples beyond the launch niches. Useful in `__DEV__` to exercise
 * pins, notes, optional steps, and URLs without bloating the launch set.
 */
const EXTRA_HOBBY_SAMPLES: readonly ProcessSpec[] = [
  {
    key: 'glaze',
    title: 'Glaze sequence',
    notes: 'Same order every firing day.',
    steps: [
      { body: 'Prep', kind: 'heading' },
      { body: 'Wipe bisque dust' },
      { body: 'Wax foot' },
      { body: 'Stir glaze bucket fully' },
      { body: 'Dip or brush in planned layers' },
      { body: 'Clean glaze drips from foot' },
      { body: 'Log glaze combo on shelf tag', kind: 'note' },
    ],
  },
  {
    key: 'sourdough',
    title: 'Sourdough bake day',
    steps: [
      { body: 'Morning', kind: 'heading' },
      { body: 'Feed starter; wait until peaked' },
      { body: 'Autolyse flour and water' },
      { body: 'Mix in salt and starter' },
      { body: 'Bulk ferment with folds' },
      { body: 'Shape, proof, score, bake' },
      { body: 'Cool at least an hour before slicing', kind: 'note' },
    ],
  },
  {
    key: 'weekend-pack',
    title: 'Weekend pack-out',
    steps: [
      { body: 'Shelter and sleep', kind: 'heading' },
      { body: 'Pack tent and stakes' },
      { body: 'Sleeping bag + pad' },
      { body: 'Kitchen', kind: 'heading' },
      { body: 'Stove, fuel, lighter' },
      { body: 'Meals and water filter' },
      { body: 'Headlamp with spare batteries', optional: true },
    ],
  },
  {
    key: 'guitar',
    title: 'Guitar practice setup',
    steps: [
      { body: 'Tune to concert pitch' },
      { body: 'Set metronome for the session' },
      { body: 'Warm-up scales (5 min)' },
      { body: 'Work the focus piece' },
      { body: 'Record a take', optional: true },
      { body: 'Loosen strings slightly if storing long-term', kind: 'note' },
    ],
  },
  {
    key: 'garden',
    title: 'Garden bed prep',
    steps: [
      { body: 'Clear weeds and spent growth' },
      { body: 'Loosen soil in planting zone' },
      { body: 'Amend with compost' },
      { body: 'Water deeply before planting' },
      { body: 'Mulch after planting', optional: true },
    ],
  },
  {
    key: 'oil-change',
    title: 'Car oil change',
    steps: [
      { body: 'Warm engine briefly; park level' },
      { body: 'Drain oil; replace crush washer' },
      { body: 'Swap oil filter' },
      { body: 'Refill to spec; check for leaks' },
      { body: 'Reset oil-life indicator' },
      {
        body: 'Dispose of oil at recycler',
        url: 'https://www.example.com/oil-recycle',
      },
    ],
  },
];

/** Launch niches + extra hobby samples for a full DEV demo library. */
export const DEMO_LIBRARY_SPECS: readonly ProcessSpec[] = [
  ...LAUNCH_TEMPLATES,
  ...EXTRA_HOBBY_SAMPLES,
];

export type SeedDemoLibraryOptions = SeedProcessLibraryOptions;

/**
 * Seeds a realistic hobby library through the process port.
 *
 * Product decision (reckoner-gq3 / open question #26): **opt-in only for v1**.
 * Do not auto-seed for new accounts in production. Keep this helper behind
 * `__DEV__` UI (library empty-state "Load sample processes") so engineers can
 * exercise nesting, pins, and media-adjacent flows. Launch niches alone live in
 * `seedLaunchTemplates` for a future onboarding CTA.
 *
 * Safe to call from __DEV__ UI; no-ops when the owner already has live processes
 * unless `force` is set.
 */
export async function seedDemoLibrary(
  processes: ProcessRepository,
  ownerId: UserId,
  options: SeedDemoLibraryOptions = {},
): Promise<{ seeded: boolean; count: number }> {
  return seedProcessSpecs(processes, ownerId, DEMO_LIBRARY_SPECS, options);
}
