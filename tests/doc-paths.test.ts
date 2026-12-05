import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { findBrokenDocPaths } from '../scripts/lib/doc-paths';

describe('findBrokenDocPaths (docs:check)', () => {
  let root: string;

  function write(path: string, contents = '') {
    const abs = join(root, path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, contents);
  }

  function check(files: string[]) {
    return findBrokenDocPaths({ root, files });
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'doc-paths-'));
    write('src/ports/runs.ts');
    write('src/adapters/supabase/README.md');
    write('tests/account.test.ts');
    write('package.json', '{}');
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('accepts backticked paths that exist, relative to the repo root or the doc', () => {
    write(
      'README.md',
      'Ports in `src/ports/runs.ts`, tests in `/tests`, see `src/adapters/supabase/README.md:12`.\n' +
        'Also [supabase](./src/adapters/supabase/README.md#apple) and `package.json`.\n',
    );
    assert.deepEqual(check(['README.md']), []);
  });

  it('reports the file, line and text of a path that does not exist', () => {
    write(
      'README.md',
      'ok `src/ports/runs.ts`\n\nbroken `src/ports/missing.ts`\nand [x](./docs/gone.md)\n',
    );
    assert.deepEqual(check(['README.md']), [
      { file: 'README.md', line: 3, path: 'src/ports/missing.ts' },
      { file: 'README.md', line: 4, path: './docs/gone.md' },
    ]);
  });

  it('resolves relative paths from the doc that contains them', () => {
    write('src/README.md', '`./ports/runs.ts` and `./adapters/nope.ts`\n');
    assert.deepEqual(check(['src/README.md']), [
      { file: 'src/README.md', line: 1, path: './adapters/nope.ts' },
    ]);
  });

  it('ignores fenced blocks, urls, globs, commands, routes, env vars and local-only paths', () => {
    write(
      'README.md',
      [
        '```bash',
        'cat src/nope/in-fence.ts',
        '```',
        '`https://example.com/a/b.ts` `src/**/*.test.ts` `npm run test:db` `/early-access`',
        '`EXPO_PUBLIC_E2E=1` `refs/dolt/data` `.plans/v1-scope.md` `data/signups.jsonl`',
      ].join('\n'),
    );
    assert.deepEqual(check(['README.md']), []);
  });

  it('treats a bare filename as a shorthand when that file exists anywhere in the repo', () => {
    write('README.md', '`runs.ts` exists, `ghost.ts` does not.\n');
    assert.deepEqual(check(['README.md']), [{ file: 'README.md', line: 1, path: 'ghost.ts' }]);
  });

  it('skips doc files that do not exist yet', () => {
    assert.deepEqual(check(['docs/feature-map.md']), []);
  });
});
