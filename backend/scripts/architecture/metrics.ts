import { Linter, type Rule } from 'eslint';
import { builtinRules } from 'eslint/use-at-your-own-risk';
import parser from '@typescript-eslint/parser';
import type { FileCoverageData, Location, Range } from 'istanbul-lib-coverage';

type Measured = Range & { name: string; cc: number };
type Statements = Pick<FileCoverageData, 'statementMap' | 's'>;

export function crap(cc: number, covered: number, total: number) {
  if (!Number.isInteger(covered) || !Number.isInteger(total) || total < 1 || covered < 0 || covered > total) {
    return null;
  }
  return Number((cc + cc ** 2 * (1 - covered / total) ** 3).toFixed(3));
}

function label(node: Rule.Node) {
  const parent = node.parent;
  if ('id' in node && node.id?.type === 'Identifier') {
    return node.id.name;
  }
  const name = parent?.type === 'VariableDeclarator' ? parent.id : parent && 'key' in parent && parent.key;
  return name && name.type === 'Identifier' ? name.name : '<anonymous>';
}

const linter = new Linter();
const position = (a: Location, b: Location) => a.line - b.line || a.column - b.column;

export function complexity(file: string, text: string) {
  const functions: Measured[] = [];
  const classic = builtinRules.get('complexity')!;
  // Capture the built-in rule's numeric result before ESLint formats its diagnostic.
  const measure: Rule.RuleModule = {
    meta: classic.meta,
    create(context) {
      let cc: number;
      const report = ({ data }: Rule.ReportDescriptor) => {
        cc = Number(data?.complexity);
      };
      const listeners = classic.create(Object.create(context, { report: { value: report } }));
      return {
        ...listeners,
        onCodePathEnd(path, node) {
          cc = 0;
          listeners.onCodePathEnd!(path, node);
          if (path.origin === 'function') {
            if (!node.loc || !Number.isInteger(cc) || cc < 1) {
              throw new Error('Missing ESLint complexity data');
            }
            functions.push({ name: label(node), start: node.loc.start, end: node.loc.end, cc });
          }
        },
      };
    },
  };
  const errors = linter.verify(
    text,
    {
      files: ['**/*.{ts,tsx,mts,cts,js,jsx}'],
      languageOptions: { parser },
      plugins: { metrics: { rules: { measure } } },
      rules: { 'metrics/measure': ['error', { max: 0, variant: 'classic' }] },
    },
    { filename: file, allowInlineConfig: false }
  );
  if (errors.length) {
    throw new Error('ESLint could not measure ' + file + ' at line ' + errors[0].line);
  }
  return functions.sort((a, b) => position(a.start, b.start) || position(b.end, a.end));
}

export function score(functions: Measured[], file: Statements | undefined, lineMap: boolean) {
  const counts = functions.map(() => ({ covered: 0, total: 0 }));
  for (const [id, { start }] of Object.entries(file?.statementMap ?? {})) {
    const owners = functions.filter((fn) =>
      lineMap
        ? fn.start.line <= start.line && start.line <= fn.end.line
        : position(fn.start, start) <= 0 && position(start, fn.end) < 0
    );
    const inner = owners.at(-1);
    // Mapped c8 lines shared by sibling functions have no unique owner.
    if (!inner || (lineMap && owners.some((fn) => position(fn.end, inner.end) < 0))) {
      continue;
    }
    const count = counts[functions.indexOf(inner)];
    count.total++;
    if (file!.s[id] > 0) {
      count.covered++;
    }
  }
  return functions.map((fn, i) => {
    const { covered, total } = counts[i];
    return { ...fn, coverage: total ? { covered, total } : null, crap: crap(fn.cc, covered, total) };
  });
}
