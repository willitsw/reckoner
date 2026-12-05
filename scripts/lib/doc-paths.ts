import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export type BrokenDocPath = {
  file: string;
  line: number;
  path: string;
};

export type DocPathOptions = {
  root: string;
  /** Doc files to check, relative to root. Missing files are skipped. */
  files: string[];
  /** Top-level names that exist only locally (gitignored) and are never checked. */
  localOnly?: string[];
};

const DEFAULT_LOCAL_ONLY = ['.plans', 'node_modules', 'data', 'private-notes', 'ios', 'android'];

const FILE_EXTENSIONS = /\.(md|mdc|ts|tsx|js|mjs|json|sql|ya?ml|sh|toml)$/;

/** Doc files an agent is expected to trust: root docs plus every README/AGENTS under code dirs. */
export function defaultDocFiles(root: string): string[] {
  const files = ['AGENTS.md', 'README.md', 'docs/feature-map.md', 'docs/verification.md'];
  for (const dir of ['app', 'src', 'e2e', 'supabase', 'scripts', 'tests']) {
    files.push(...findDocs(root, dir));
  }
  return files;
}

function findDocs(root: string, dir: string): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  const found: string[] = [];
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') found.push(...findDocs(root, rel));
    } else if (entry.name === 'README.md' || entry.name === 'AGENTS.md') {
      found.push(rel);
    }
  }
  return found;
}

/** Inline code spans and local markdown link targets, outside fenced code blocks. */
function extractCandidates(markdown: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  let fence: string | null = null;
  markdown.split('\n').forEach((line, index) => {
    const fenceMatch = /^\s*(```+|~~~+)/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      fence = fence === null ? marker : fence === marker ? null : fence;
      return;
    }
    if (fence !== null) return;
    for (const m of line.matchAll(/`([^`\n]+)`/g)) out.push({ line: index + 1, text: m[1] });
    for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) out.push({ line: index + 1, text: m[1] });
  });
  return out;
}

function toPathCandidate(raw: string, rootEntries: Set<string>): string | null {
  let text = raw.trim();
  if (/\s/.test(text) || /:\/\/|^mailto:|^#/.test(text)) return null;
  if (/[*<>{}$|\\@=,]|\.\.\./.test(text)) return null;
  text = text
    .replace(/#.*$/, '')
    .replace(/:\d+(-\d+)?$/, '')
    .replace(/\/+$/, '');
  if (text === '') return null;

  const explicit = text.startsWith('./') || text.startsWith('../');
  const stripped = text.replace(/^\.\//, '').replace(/^\//, '');
  const first = stripped.split('/')[0];
  const hasSlash = stripped.includes('/');

  if (explicit) return text;
  if (hasSlash && rootEntries.has(first)) return stripped;
  if (!hasSlash && FILE_EXTENSIONS.test(stripped) && !text.startsWith('/')) return stripped;
  return null;
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.expo', 'dist', 'web-build', '.beads']);

function collectBasenames(dir: string, into: Set<string>): Set<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) collectBasenames(join(dir, entry.name), into);
    } else {
      into.add(entry.name);
    }
  }
  return into;
}

export function findBrokenDocPaths(options: DocPathOptions): BrokenDocPath[] {
  const root = resolve(options.root);
  const localOnly = new Set(options.localOnly ?? DEFAULT_LOCAL_ONLY);
  const rootEntries = new Set(readdirSync(root));
  const broken: BrokenDocPath[] = [];
  let basenames: Set<string> | null = null;

  for (const file of options.files) {
    const abs = join(root, file);
    if (!existsSync(abs)) continue;
    const docDir = dirname(abs);
    const markdown = readFileSync(abs, 'utf8');

    for (const { line, text } of extractCandidates(markdown)) {
      const candidate = toPathCandidate(text, rootEntries);
      if (candidate === null) continue;

      const topLevel = relative(root, resolve(docDir, candidate)).split('/')[0];
      if (localOnly.has(candidate.split('/')[0]) || localOnly.has(topLevel)) continue;

      if (!candidate.includes('/')) {
        basenames ??= collectBasenames(root, new Set());
        if (basenames.has(candidate)) continue;
      }

      const targets = [resolve(docDir, candidate)];
      if (!candidate.startsWith('./') && !candidate.startsWith('../'))
        targets.push(resolve(root, candidate));
      if (!targets.some((target) => existsSync(target))) {
        broken.push({ file, line, path: text.trim() });
      }
    }
  }
  return broken;
}
