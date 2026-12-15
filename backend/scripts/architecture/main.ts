import { fileURLToPath } from 'node:url';
import { check } from './check.ts';

const result = check(fileURLToPath(new URL('../../../', import.meta.url)));
console.log(result.summary.join('\n'));
if (process.argv.includes('--list')) {
  console.log(result.sites.join('\n'));
}
if (result.errors.length) {
  console.error(result.errors.join('\n'));
  process.exitCode = 1;
}
