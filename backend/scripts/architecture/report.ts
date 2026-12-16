import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { check } from './check.ts';
import { scan, type Graph } from './graph.ts';
import { complexity, mergeHits, score, type IstanbulFile } from './metrics.ts';
import { evidence, receipt, reports, root, snapshot, status, suites, type Receipt } from './evidence.ts';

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

function collect() {
  const current = snapshot();
  const graph = scan(root);
  const boundaries = check(root, graph);
  const run: Receipt | undefined = fs.existsSync(receipt)
    ? JSON.parse(fs.readFileSync(receipt, 'utf8'))
    : undefined;
  const coverage = suites.map((suite) => {
    const data = run ? evidence(suite) : undefined;
    const state = status(run, current, suite, data?.hash);
    const entries = new Map<string, IstanbulFile>();
    if (state === 'passed' && data) {
      const files: Record<string, IstanbulFile> = JSON.parse(data.bytes.toString('utf8'));
      for (const [name, file] of Object.entries(files)) {
        const key = path.relative(root, path.resolve(root, suite.app, name)).replaceAll('\\', '/');
        if (key.startsWith(suite.app + '/src/') && graph.has(key)) {
          entries.set(key, file);
        }
      }
    }
    return { id: suite.id, state, app: suite.app, entries };
  });

  const files = [...graph.keys()].sort().map((file) => {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const required = coverage.filter((item) => file.startsWith(item.app + '/'));
    const maps = required.flatMap((item) => item.entries.get(file) ?? []);
    const complete = maps.length === required.length;
    const hits = complete ? mergeHits(maps, text) : undefined;
    const functions = score(complexity(file, text), hits, file.startsWith('backend/'));
    return {
      file,
      mapping: !complete ? 'incomplete' : !hits ? 'mismatched' : !hits.size ? 'empty' : 'mapped',
      functions,
    };
  });

  const functions = files.flatMap((item) => item.functions);
  const known = functions.filter((fn) => fn.crap !== null);
  const require = createRequire(import.meta.url);
  const version = (file: string) => {
    try {
      return require(file).version as string;
    } catch {
      return null;
    }
  };
  const totals = {
    modules: graph.size,
    cycles: boundaries.groups.length,
    debt: boundaries.matches.filter((item) => item.kind === 'debt').length,
    approved: boundaries.deviations,
    new: boundaries.matches.filter((item) => item.kind === 'new').length,
    staleDebt: boundaries.staleDebt,
    staleApprovals: boundaries.staleApprovals,
    functions: functions.length,
    knownCrap: known.length,
    unknownCrap: functions.length - known.length,
    ccOver10: functions.filter((fn) => fn.cc > 10).length,
    crapOver30: known.length ? known.filter((fn) => fn.crap! > 30).length : null,
  };
  return {
    format: 1,
    ...current,
    tools: {
      node: process.version,
      eslint: version('eslint/package.json'),
      parser: version('@typescript-eslint/parser/package.json'),
      typescript: version('typescript/package.json'),
      c8: version('c8/package.json'),
      vitest: version('../../../frontend/node_modules/vitest/package.json'),
      istanbul: version('../../../frontend/node_modules/@vitest/coverage-istanbul/package.json'),
    },
    scope: {
      source: ['backend/src', 'frontend/src'],
      excluded: ['*.d.ts', 'frontend/src/api/schema.ts', 'implicit class initializers and static blocks'],
      coverageExcluded: ['frontend/src/main.tsx', 'integration, protocol and e2e suites'],
      complexity: 'ESLint classic, nested functions and callbacks scored independently',
      coverage:
        'Original statement ranges, OR by exact range across frontend suites. Innermost function owns each start. Mapped c8 lines use the innermost unambiguous owner.',
      formula: 'CC + CC^2 * (1 - covered / total)^3',
    },
    suites: coverage.map(({ id, state, entries }) => ({ id, state, mappedFiles: entries.size })),
    totals,
    directories: directoryGraph(graph),
    cycles: boundaries.groups,
    boundaries: boundaries.matches.map((item) => ({
      ...item,
      detail: /^[\w./#*@ -]+(?: -> [\w./#*@ -]+)?$/.test(item.detail) ? item.detail : '<redacted>',
    })),
    files,
  };
}

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--compare')) {
  throw new Error('Expected --compare <previous report.json>');
}
const report = collect();
if (args.length) {
  const prior: typeof report = JSON.parse(fs.readFileSync(path.resolve(root, args[1]), 'utf8'));
  if (prior.format !== report.format) {
    throw new Error('Incompatible report format');
  }
  const comparable =
    JSON.stringify(prior.scope) === JSON.stringify(report.scope) &&
    JSON.stringify(prior.tools) === JSON.stringify(report.tools) &&
    prior.suites.every((s) => s.state === 'passed') &&
    report.suites.every((s) => s.state === 'passed');
  const changes = Object.keys(report.totals).map((name) => {
    const key = name as keyof typeof report.totals;
    const before = prior.totals[key];
    const after = report.totals[key];
    const skip = key === 'crapOver30' && !comparable;
    return {
      metric: key,
      before,
      after,
      delta: !skip && typeof before === 'number' && after !== null ? after - before : null,
    };
  });
  console.table(changes);
  if (!comparable) {
    console.warn('Check the scope, versions and suite outcomes before comparing coverage.');
  }
}
fs.mkdirSync(reports, { recursive: true });
fs.writeFileSync(path.join(reports, 'architecture.json'), JSON.stringify(report, null, 2) + '\n');
console.log('backend/reports/architecture.json', report.totals, report.suites);
if (report.suites.some((suite) => suite.state === 'failed')) {
  process.exitCode = 1;
}
