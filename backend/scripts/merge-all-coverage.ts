import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import istanbul from 'istanbul-lib-coverage';
import report from 'istanbul-lib-report';
import reporters from 'istanbul-reports';

const backend = fileURLToPath(new URL('../', import.meta.url));
const coverageMap = istanbul.createCoverageMap({});
for (const dir of ['coverage-backend', '../frontend/coverage-unit', '../frontend/coverage-browser']) {
  const file = resolve(backend, dir, 'coverage-final.json');
  const input = JSON.parse(readFileSync(file, 'utf8'));
  if (!Object.keys(input).length) {
    throw new Error('Empty coverage input from ' + dir);
  }
  coverageMap.merge(input);
}

const context = report.createContext({ dir: resolve(backend, 'coverage'), coverageMap });
reporters.create('html').execute(context);
reporters.create('text').execute(context);
reporters.create('lcov', { projectRoot: resolve(backend, '..') }).execute(context);
reporters.create('json').execute(context);
