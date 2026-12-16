import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import ts from 'typescript';

export type Point = { line: number; column: number };
export type Span = { start: Point; end: Point };
export type Measured = Span & { name: string; cc: number };
export type Hits = Map<string, boolean>;

export function crap(cc: number, covered: number, total: number) {
  if (!Number.isInteger(covered) || !Number.isInteger(total) || total < 1 || covered < 0 || covered > total) {
    return null;
  }
  return Number((cc + cc ** 2 * (1 - covered / total) ** 3).toFixed(3));
}

function label(node: ts.FunctionLikeDeclaration) {
  const parent = node.parent;
  const name =
    node.name ??
    (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)
      ? parent.name
      : undefined);
  return name && ts.isIdentifier(name)
    ? name.text
    : ts.isConstructorDeclaration(node)
      ? 'constructor'
      : '<anonymous>';
}

const linter = new Linter();

export function complexity(file: string, text: string): Measured[] {
  const messages = linter.verify(
    text,
    {
      files: ['**/*.{ts,tsx,mts,cts,js,jsx}'],
      languageOptions: { parser },
      rules: { complexity: ['error', { max: 0, variant: 'classic' }] },
    },
    { filename: file, allowInlineConfig: false }
  );
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const functions: ts.FunctionLikeDeclaration[] = [];
  function visit(node: ts.Node) {
    if (ts.isFunctionLike(node) && 'body' in node && node.body) {
      functions.push(node as ts.FunctionLikeDeclaration);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  const measured = new Map<ts.FunctionLikeDeclaration, number>();
  for (const msg of messages) {
    if (/^Class (field initializer|static block) /.test(msg.message)) {
      continue;
    }
    const match = / has a complexity of (\d+)\. Maximum allowed is 0\.$/.exec(msg.message);
    if (!match || msg.ruleId !== 'complexity') {
      throw new Error('Cannot measure ' + file + ' at line ' + msg.line);
    }
    // ESLint points to the arrow or method key. The innermost matching TS range owns that diagnostic.
    const pos = source.getPositionOfLineAndCharacter(msg.line - 1, msg.column - 1);
    const fn = functions.findLast((node) => {
      const parent = node.parent;
      const start =
        (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) && parent.initializer === node
          ? parent.getStart(source)
          : node.getStart(source);
      return start <= pos && pos < node.end;
    });
    if (!fn || measured.has(fn)) {
      throw new Error('Ambiguous function in ' + file + ' at line ' + msg.line);
    }
    measured.set(fn, Number(match[1]));
  }
  return functions.map((fn) => {
    const cc = measured.get(fn);
    if (!cc) {
      throw new Error('Missing complexity in ' + file + ' at offset ' + fn.pos);
    }
    const point = (pos: number) => {
      const { line, character } = source.getLineAndCharacterOfPosition(pos);
      return { line: line + 1, column: character };
    };
    return { name: label(fn), start: point(fn.getStart(source)), end: point(fn.end), cc };
  });
}

export type IstanbulFile = {
  statementMap: Record<string, { start: Point; end: { line: number; column: number | null } }>;
  s: Record<string, number>;
};

function position(a: Point, b: Point) {
  return a.line - b.line || a.column - b.column;
}

// Statement IDs are local to the instrumented build. Join only by original source coordinates.
export function mergeHits(sources: IstanbulFile[], text: string): Hits | undefined {
  const lines = text.split(/\r?\n/);
  const hits: Hits = new Map();
  const valid = (p: Point) =>
    p &&
    Number.isInteger(p.line) &&
    p.line > 0 &&
    p.line <= lines.length &&
    Number.isInteger(p.column) &&
    p.column >= 0 &&
    p.column <= lines[p.line - 1].length;
  for (const source of sources) {
    if (!source?.statementMap || !source.s) {
      return;
    }
    for (const [id, span] of Object.entries(source.statementMap)) {
      const count = source.s[id];
      if (!span?.end || !valid(span.start) || !Number.isInteger(count) || count < 0) {
        return;
      }
      // Istanbul serializes an open-ended source-map range as a null end column.
      const end = {
        line: span.end.line,
        column: span.end.column === null ? lines[span.end.line - 1]?.length : span.end.column,
      };
      if (!valid(end) || position(span.start, end) > 0) {
        return;
      }
      const key = [span.start.line, span.start.column, end.line, end.column].join(':');
      hits.set(key, !!hits.get(key) || count > 0);
    }
  }
  return hits;
}

export function score(functions: Measured[], hits: Hits | undefined, lineMap: boolean) {
  const counts = functions.map(() => ({ covered: 0, total: 0 }));
  for (const [key, hit] of hits ?? []) {
    const [line, column] = key.split(':').map(Number);
    const point = { line, column };
    const owners = functions.filter((fn) =>
      lineMap
        ? fn.start.line <= line && line <= fn.end.line
        : position(fn.start, point) <= 0 && position(point, fn.end) < 0
    );
    const inner = owners.at(-1);
    if (!inner) {
      continue;
    }
    if (
      lineMap &&
      owners.some(
        (fn) => fn !== inner && (position(fn.start, inner.start) > 0 || position(fn.end, inner.end) < 0)
      )
    ) {
      continue;
    }
    const count = counts[functions.indexOf(inner)];
    count.total++;
    if (hit) {
      count.covered++;
    }
  }
  return functions.map((fn, i) => {
    const { covered, total } = counts[i];
    return { ...fn, coverage: total ? { covered, total } : null, crap: crap(fn.cc, covered, total) };
  });
}
