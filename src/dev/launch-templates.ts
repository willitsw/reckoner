import type { ProcessRepository } from '@/src/ports/process-repository';
import type { UserId } from '@/src/domain/types';

import {
  seedProcessSpecs,
  type ProcessSpec,
  type SeedProcessLibraryOptions,
} from '@/src/dev/process-seed';

/**
 * Launch niche templates (GROWTH-004 / reckoner-8dw.10).
 *
 * Positioning (docs/marketing-plan.md): reusable checklists for serious
 * hobbyists — pack-outs, tune-ups, setup routines, and maintenance checks.
 * Photography demonstrates nestable live processes (the differentiator).
 *
 * ## Demo-only vs importable
 *
 * **Decision: importable starter content, not a marketplace.**
 *
 * - Templates seed as real, editable `Process` rows through `ProcessRepository`
 *   (ports over vendors). Users can rename, edit steps, and re-run them.
 * - They are **not** auto-seeded for new production accounts (open question #26 /
 *   reckoner-gq3). Opt-in only: `__DEV__` "Load sample processes", or a future
 *   onboarding CTA that calls `seedLaunchTemplates`.
 * - Official public snapshots (`/t/{category}/{slug}`, attribution Reckoner) are
 *   seeded from these specs via `official-shared-templates.ts` (reckoner-8dw.16).
 */
export const LAUNCH_TEMPLATES: readonly ProcessSpec[] = [
  {
    key: 'camera-body',
    title: 'Camera body check',
    notes: 'Reusable readiness check before the body goes in the bag.',
    steps: [
      { body: 'Before mounting', kind: 'heading' },
      { body: 'Insert charged battery' },
      { body: 'Confirm card has space', notes: 'Format only if you already offloaded.' },
      { body: 'Wipe sensor / rear element', optional: true },
      { body: 'Attach preferred lens' },
      { body: 'Confirm dial mode and ISO for the shoot', kind: 'note' },
    ],
  },
  {
    key: 'camera-bag',
    title: 'Camera bag pack-out',
    notes:
      'Weekend shoot kit. Nested body check stays live everywhere you include it.',
    pin: true,
    steps: [
      { body: 'Power and media', kind: 'heading' },
      { body: 'Charge spare batteries' },
      { body: 'Pack spare cards in labeled pouch' },
      { body: 'Body and glass', kind: 'heading' },
      { body: 'Camera body check', include: 'camera-body' },
      { body: 'Pack 35mm and 85mm' },
      { body: 'Toss microfiber cloth', optional: true },
      { body: 'Weather cover for forecast rain', optional: true },
      { body: 'Strap, release, and lens caps before you leave', kind: 'note' },
    ],
  },
  {
    key: 'bike-tune',
    title: 'Bike tune-up',
    notes: 'Pre-ride checklist before a long ride.',
    pin: true,
    steps: [
      { body: 'Safety first', kind: 'heading' },
      { body: 'Check tire pressure to preferred PSI' },
      { body: 'Inspect brake pads and lever feel' },
      { body: 'Wipe and lube chain' },
      { body: 'Spin wheels; true if needed', optional: true },
      { body: 'Test gears under load' },
      { body: 'Fill bottle and pack multi-tool + tube', kind: 'note' },
    ],
  },
  {
    key: 'printer-maint',
    title: '3D printer maintenance',
    notes: 'Run between prints so the next job starts clean.',
    pin: true,
    steps: [
      { body: 'Cold checks', kind: 'heading' },
      { body: 'Clear bed of debris and old adhesive' },
      { body: 'Check nozzle for stringing or clogs' },
      { body: 'Re-level bed' },
      { body: 'Dry filament if the air is humid', optional: true },
      { body: 'Run a small calibration cube', optional: true },
      { body: 'Note filament and nozzle size for the next job', kind: 'note' },
    ],
  },
];

export const LAUNCH_TEMPLATE_KEYS = LAUNCH_TEMPLATES.map((spec) => spec.key);

/**
 * Imports the curated launch niches into the owner's library as editable
 * processes. Prefer this for onboarding/demo of photography, cycling, and
 * 3D printing; use `seedDemoLibrary` when a fuller hobby sample set is useful.
 */
export async function seedLaunchTemplates(
  processes: ProcessRepository,
  ownerId: UserId,
  options: SeedProcessLibraryOptions = {},
): Promise<{ seeded: boolean; count: number }> {
  return seedProcessSpecs(processes, ownerId, LAUNCH_TEMPLATES, options);
}
