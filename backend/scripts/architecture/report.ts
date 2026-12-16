import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { FileCoverageData } from 'istanbul-lib-coverage';
import { check } from './check.ts';
import { scan, type Graph } from './graph.ts';
import { complexity, score } from './metrics.ts';

function directoryGraph(graph: Graph) {
  const edges = new Map<string, Set<string>>();
  for (const [file, mod] of graph) {
    for (const { target, type } of mod.edges) {
      if (!graph.has(target)) {
        continue;
      }
      const key = [path.posix.dirname(file), path.posix.dirname(target), type ? 'type' : 'runtime'].join(
        '\0'
      );
      const pairs = edges.get(key) ?? new Set<string>();
      pairs.add(file + '\0' + target);
      edges.set(key, pairs);
    }
  }
  return [...edges.keys()].sort().map((key) => {
    const [from, to, kind] = key.split('\0');
    return { from, to, kind, pairs: edges.get(key)!.size };
  });
}

const root = fileURLToPath(new URL('../../../', import.meta.url));
const backend = createRequire(import.meta.url);
const frontend = createRequire(path.join(root, 'frontend/package.json'));
const input = path.join(root, 'backend/coverage/coverage-final.json');
if (!fs.existsSync(input)) {
  throw new Error('Missing merged coverage. Run npm --prefix backend run test:coverage first.');
}
const coverage: Record<string, FileCoverageData> = JSON.parse(fs.readFileSync(input, 'utf8'));
const byPath = new Map(Object.entries(coverage).map(([file, data]) => [path.normalize(file), data]));
const graph = scan(root);
const boundaries = check(root, graph);
const files = [...graph.keys()].sort().map((file) => {
  const full = path.join(root, file);
  const text = fs.readFileSync(full, 'utf8');
  const data = byPath.get(full);
  const lines = text.split(/\r?\n/);
  const valid =
    data?.statementMap &&
    Object.entries(data.statementMap).every(
      ([id, { start, end }]) =>
        Number.isInteger(data.s?.[id]) &&
        data.s[id] >= 0 &&
        start.column >= 0 &&
        start.column <= lines[start.line - 1]?.length &&
        (end.column ?? 0) <= lines[end.line - 1]?.length
    );
  try {
    const functions = score(complexity(file, text), valid ? data : undefined, file.startsWith('backend/'));
    return { file, mapping: valid ? 'mapped' : data ? 'mismatched' : 'missing', functions };
  } catch (error) {
    console.warn('Could not measure complexity in ' + file, error instanceof Error ? error.message : error);
    return { file, mapping: 'unmeasured', functions: [] };
  }
});
const functions = files.flatMap((item) => item.functions);
const known = functions.filter((fn) => fn.crap !== null);
const report = {
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  tools: {
    node: process.version,
    typescript: backend('typescript/package.json').version,
    eslint: backend('eslint/package.json').version,
    parser: backend('@typescript-eslint/parser/package.json').version,
    c8: backend('c8/package.json').version,
    istanbul: backend('istanbul-lib-coverage/package.json').version,
    vitest: frontend('vitest/package.json').version,
  },
  scope: {
    coverage:
      'test:coverage merged backend c8 and frontend unit and browser statements. Innermost function owns each start. Ambiguous sibling lines are skipped.',
    excluded: ['*.d.ts', 'frontend/src/api/schema.ts', 'implicit class initializers and static blocks'],
    coverageExcluded: ['frontend/src/main.tsx', 'integration, protocol and e2e suites'],
  },
  totals: {
    modules: graph.size,
    cycles: boundaries.groups.length,
    debt: boundaries.matches.filter((item) => item.kind === 'debt').length,
    approved: boundaries.deviations,
    staleDebt: boundaries.staleDebt,
    staleApprovals: boundaries.staleApprovals,
    new: boundaries.matches.filter((item) => item.kind === 'new').length,
    unmeasuredFiles: files.filter((item) => item.mapping === 'unmeasured').length,
    functions: functions.length,
    knownCrap: known.length,
    unknownCrap: functions.length - known.length,
    ccOver10: functions.filter((fn) => fn.cc > 10).length,
    crapOver30: known.length ? known.filter((fn) => fn.crap! > 30).length : null,
  },
  directories: directoryGraph(graph),
  cycles: boundaries.groups,
  boundaries: boundaries.matches,
  files,
};
const dir = path.join(root, 'backend/reports');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'architecture.json'), JSON.stringify(report, null, 2) + '\n');
console.log('backend/reports/architecture.json', report.totals);
if (report.totals.unmeasuredFiles) {
  process.exitCode = 1;
}
