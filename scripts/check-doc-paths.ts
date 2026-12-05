/**
 * Fails when a doc names a repo path that does not exist.
 *
 *   npm run docs:check
 *
 * Checks backticked paths and local markdown links in AGENTS.md, README.md, docs/feature-map.md,
 * docs/verification.md and every README.md / AGENTS.md under app/, src/, e2e/, supabase/, scripts/, tests/.
 */
import { resolve } from 'node:path';

import { defaultDocFiles, findBrokenDocPaths } from './lib/doc-paths';

const root = resolve(__dirname, '..');
const broken = findBrokenDocPaths({ root, files: defaultDocFiles(root) });

if (broken.length > 0) {
  console.error(`Docs reference ${broken.length} path(s) that do not exist:`);
  for (const { file, line, path } of broken) console.error(`  ${file}:${line}  ${path}`);
  process.exit(1);
}
console.log('docs:check ok');
