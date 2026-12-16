import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const reports = path.join(root, 'backend/reports');
export const receipt = path.join(reports, 'architecture-coverage.json');
export const suites = [
  { id: 'backend-unit', app: 'backend', script: 'test:coverage:backend', directory: 'coverage-backend' },
  { id: 'frontend-unit', app: 'frontend', script: 'test:coverage:unit', directory: 'coverage-unit' },
  {
    id: 'frontend-chromium',
    app: 'frontend',
    script: 'test:coverage:browser',
    directory: 'coverage-browser',
  },
] as const;
export type Suite = (typeof suites)[number];
export type Outcome = { passed: boolean; hash: string | null };
export type Receipt = {
  commit: string;
  fingerprint: string;
  outcomes: Partial<Record<Suite['id'], Outcome>>;
};

export function snapshot() {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const hash = createHash('sha256');
  const files = ['backend/src', 'frontend/src', 'backend/tests/unit-be', 'frontend/test'].flatMap((folder) =>
    ts.sys.readDirectory(
      path.join(root, folder),
      ['.ts', '.tsx', '.js', '.jsx', '.json', '.mts', '.cts'],
      ['**/node_modules/**']
    )
  );
  for (const app of ['backend', 'frontend']) {
    files.push(
      ...['package.json', 'package-lock.json', 'tsconfig.json'].map((name) => path.join(root, app, name))
    );
  }
  files.push(
    ...[
      'frontend/vite.config.ts',
      'frontend/vitest.browser.config.ts',
      'backend/tests/unit-be/package.json',
    ].map((name) => path.join(root, name))
  );
  for (const file of files.sort()) {
    hash.update(path.relative(root, file).replaceAll('\\', '/')).update('\0');
    hash.update(fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n')).update('\0');
  }
  return { commit, fingerprint: hash.digest('hex') };
}

export function evidence(suite: Suite) {
  const file = path.join(root, suite.app, suite.directory, 'coverage-final.json');
  if (!fs.existsSync(file)) {
    return;
  }
  const bytes = fs.readFileSync(file);
  return { hash: createHash('sha256').update(bytes).digest('hex'), bytes, mtime: fs.statSync(file).mtimeMs };
}

export function status(
  run: Receipt | undefined,
  current: ReturnType<typeof snapshot>,
  suite: Suite,
  hash?: string
) {
  if (!run) {
    return 'not-run';
  }
  if (run.commit !== current.commit || run.fingerprint !== current.fingerprint) {
    return 'stale';
  }
  const outcome = run.outcomes[suite.id];
  if (!outcome) {
    return 'not-run';
  }
  if (!outcome.passed) {
    return 'failed';
  }
  if (!hash || !outcome.hash) {
    return 'missing';
  }
  return outcome.hash === hash ? 'passed' : 'mismatched';
}
