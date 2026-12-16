import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { evidence, receipt, reports, root, snapshot, status, suites, type Receipt } from './evidence.ts';

const npm = process.env.npm_execpath;
if (!npm) {
  throw new Error('Run npm --prefix backend run coverage:architecture');
}
const run: Receipt = { ...snapshot(), outcomes: {} };
if (process.argv.includes('--resume') && fs.existsSync(receipt)) {
  const prior: Receipt = JSON.parse(fs.readFileSync(receipt, 'utf8'));
  for (const suite of suites) {
    if (status(prior, run, suite, evidence(suite)?.hash) === 'passed') {
      run.outcomes[suite.id] = prior.outcomes[suite.id];
    }
  }
}
fs.mkdirSync(reports, { recursive: true });
function save() {
  fs.writeFileSync(receipt, JSON.stringify(run, null, 2) + '\n');
}
save();
for (const suite of suites) {
  if (run.outcomes[suite.id]) {
    console.log(suite.id, 'verified prior result');
    continue;
  }
  const start = Date.now();
  const result = spawnSync(process.execPath, [npm, 'run', suite.script], {
    cwd: path.join(root, suite.app),
    stdio: 'inherit',
    env: { ...process.env, VITEST_BROWSER_INSTANCES: 'chromium' },
  });
  const output = evidence(suite);
  const passed = result.status === 0;
  const hash = output && output.mtime >= start ? output.hash : null;
  run.outcomes[suite.id] = { passed, hash };
  save();
  console.log(suite.id, passed ? (hash ? 'passed' : 'missing coverage') : 'failed');
  if (!passed || !hash) {
    process.exitCode = 1;
  }
}
const end = snapshot();
if (run.commit !== end.commit || run.fingerprint !== end.fingerprint) {
  throw new Error('Inputs changed during collection. Re-run the coverage suites.');
}
