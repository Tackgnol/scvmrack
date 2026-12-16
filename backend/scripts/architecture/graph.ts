import { createHash } from 'node:crypto';
import path from 'node:path';
import ts from 'typescript';

export type Edge = {
  target: string;
  symbol: string;
  type: boolean;
  line: number;
  calls?: Site[];
};

export type Site = { operation: string; id: string; line: number };
export type Module = {
  valuesOnly: boolean;
  edges: Edge[];
  sites: Site[];
  forwards: Map<string, Edge>;
  stars: Edge[];
};
export type Graph = Map<string, Module>;

function resolver(root: string, app: string) {
  const base = path.join(root, app);
  const config = ts.readConfigFile(path.join(base, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) {
    throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  }
  const { options, errors } = ts.convertCompilerOptionsFromJson(config.config.compilerOptions, base);
  if (errors.length) {
    throw new Error(ts.flattenDiagnosticMessageText(errors[0].messageText, '\n'));
  }
  const cache = ts.createModuleResolutionCache(base, (name) => name, options);
  const aliases = Object.keys(options.paths ?? {}).map((key) => key.split('*')[0]);
  return (source: string, specifier: string) => {
    const fromBase = options.baseUrl && specifier.startsWith('src/');
    if (!fromBase && !specifier.startsWith('.') && !aliases.some((prefix) => specifier.startsWith(prefix))) {
      return specifier;
    }
    const name = specifier.split('?')[0];
    const found = ts.resolveModuleName(name, source, options, ts.sys, cache).resolvedModule;
    if (!found && !/\.(css|scss|png|jpe?g|webp|svg|gif|woff2?|mp3|wav|webm|avif|ico)$/i.test(name)) {
      throw new Error('Unresolved import ' + specifier + ' in ' + source);
    }
    return found ? path.relative(root, found.resolvedFileName).replaceAll('\\', '/') : specifier;
  };
}

function readModule(filename: string, resolve: ReturnType<typeof resolver>): Module {
  const source = ts.createSourceFile(filename, ts.sys.readFile(filename)!, ts.ScriptTarget.Latest, true);
  const valuesOnly = source.statements.every(
    (statement) =>
      ts.isTypeAliasDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      (ts.isVariableStatement(statement) && !!(statement.declarationList.flags & ts.NodeFlags.Const))
  );
  const mod: Module = { valuesOnly, edges: [], sites: [], forwards: new Map(), stars: [] };
  const locals = new Map<string, Edge>();
  const line = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

  function add(node: ts.Node, target: string, symbol: string, type: boolean, local?: string) {
    const edge = { target, symbol, type, line: line(node) };
    mod.edges.push(edge);
    if (local) {
      locals.set(local, edge);
    }
    return edge;
  }

  for (const node of source.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const target = resolve(filename, node.moduleSpecifier.text);
      const clause = node.importClause;
      const names = clause?.namedBindings;
      if (clause?.name) {
        add(node, target, 'default', clause.isTypeOnly, clause.name.text);
      }
      if (names && ts.isNamedImports(names) && names.elements.length) {
        for (const part of names.elements) {
          add(
            part,
            target,
            (part.propertyName ?? part.name).text,
            clause!.isTypeOnly || part.isTypeOnly,
            part.name.text
          );
        }
      } else if (names || !clause?.name) {
        add(
          node,
          target,
          '*',
          !!clause?.isTypeOnly,
          names && ts.isNamespaceImport(names) ? names.name.text : undefined
        );
      }
    }
  }

  function record(node: ts.Node, operation: string, sites = mod.sites) {
    let owner: ts.Node | undefined = node.parent;
    while (
      owner &&
      !ts.isFunctionDeclaration(owner) &&
      !ts.isMethodDeclaration(owner) &&
      !ts.isVariableDeclaration(owner)
    ) {
      owner = owner.parent;
    }
    const text = ((owner?.name?.getText(source) ?? '') + ':' + node.getText(source)).replaceAll('\r', '');
    const id = createHash('sha256').update(text).digest('hex').slice(0, 12);
    sites.push({ operation, id, line: line(node) });
  }

  function visit(node: ts.Node) {
    if (
      ts.isFunctionLike(node) ||
      ts.isCallExpression(node) ||
      ts.isNewExpression(node) ||
      ts.isPropertyAccessExpression(node) ||
      ts.isElementAccessExpression(node)
    ) {
      mod.valuesOnly = false;
    }
    if (ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) {
      const original = locals.get(node.expression.text);
      if (original) {
        mod.forwards.set('default', original);
      }
    }
    if (ts.isExportDeclaration(node)) {
      const target =
        node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)
          ? resolve(filename, node.moduleSpecifier.text)
          : undefined;
      const names = node.exportClause;
      if (names && ts.isNamedExports(names)) {
        for (const part of names.elements) {
          const key = (part.propertyName ?? part.name).text;
          const type = node.isTypeOnly || part.isTypeOnly;
          const edge = target ? add(part, target, key, type) : locals.get(key);
          if (edge) {
            mod.forwards.set(part.name.text, { ...edge, type: type || edge.type });
          }
        }
      } else if (target) {
        const edge = add(node, target, '*', node.isTypeOnly);
        if (names) {
          mod.forwards.set(names.name.text, edge);
        } else {
          mod.stars.push(edge);
        }
      }
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      add(node, resolve(filename, node.argument.literal.text), node.qualifier?.getText() ?? '*', true);
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const name = node.moduleReference.expression;
      if (ts.isStringLiteral(name)) {
        add(node, resolve(filename, name.text), '*', node.isTypeOnly, node.name.text);
      }
    }
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      /^(?:(?:window|globalThis)\.)?fetch$/.test(node.initializer.getText(source))
    ) {
      record(node, 'fetch');
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const expr = node.expression;
      const callee = expr.getText(source);
      if (expr.kind === ts.SyntaxKind.ImportKeyword || callee === 'require') {
        const arg = node.arguments?.[0];
        if (arg && ts.isStringLiteralLike(arg)) {
          add(node, resolve(filename, arg.text), '*', false);
        } else {
          record(node, 'computed-import');
        }
      } else {
        const method = ts.isPropertyAccessExpression(expr)
          ? expr.name.text
          : ts.isElementAccessExpression(expr) && ts.isStringLiteralLike(expr.argumentExpression)
            ? expr.argumentExpression.text
            : callee;
        const imported = locals.get(callee);
        const name = imported?.symbol ?? method;
        if (imported && imported.target.startsWith('frontend/')) {
          record(node, name, (imported.calls ??= []));
        }
        if (/^(?:[\w$]+\.)*prisma\./i.test(callee)) {
          record(node, 'prisma');
        }
        if (
          /^(fetch|XMLHttpRequest|EventSource|WebSocket|sendBeacon|useQuery|useMutation|useQueryClient|useInfiniteQuery|useSuspenseQuery|useQueries|setQueryData|setQueriesData|getQueryData|getQueriesData|invalidateQueries|cancelQueries|removeQueries|resetQueries|refetchQueries|prefetchQuery|ensureQueryData|fetchQuery|clearQueryCache)$/.test(
            name
          )
        ) {
          record(node, name);
        }
        if (
          /^(Math\.random|Date\.now|crypto\.randomUUID|crypto\.getRandomValues)$/.test(callee) ||
          (callee === 'Date' && !node.arguments?.length)
        ) {
          record(node, callee);
        }
      }
    }
    if (ts.isIdentifier(node) && /^(localStorage|sessionStorage|indexedDB)$/.test(node.text)) {
      record(
        node.parent.parent && ts.isCallExpression(node.parent.parent) ? node.parent.parent : node.parent,
        node.text
      );
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'env' &&
      node.expression.getText(source) === 'process'
    ) {
      record(node.parent, 'process.env');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return mod;
}

export function scan(root: string): Graph {
  const graph: Graph = new Map();
  for (const app of ['backend', 'frontend']) {
    const resolve = resolver(root, app);
    const files = ts.sys.readDirectory(path.join(root, app, 'src'), [
      '.ts',
      '.tsx',
      '.mts',
      '.cts',
      '.js',
      '.jsx',
    ]);
    if (!files.length) {
      throw new Error('No sources for ' + app);
    }
    for (const filename of files.sort()) {
      const file = path.relative(root, filename).replaceAll('\\', '/');
      if (!file.endsWith('.d.ts') && file !== 'frontend/src/api/schema.ts') {
        graph.set(file, readModule(filename, resolve));
      }
    }
  }
  return graph;
}

// Keep the actual module hops for cycles, even if a barrel forwards a symbol elsewhere.
export function* origins(graph: Graph, edge: Edge, seen = new Set<string>()): Generator<Edge> {
  const mod = graph.get(edge.target);
  const key = edge.target + '#' + edge.symbol;
  if (!mod || seen.has(key)) {
    return;
  }
  seen.add(key);
  const named = mod.forwards.get(edge.symbol);
  const next = edge.symbol === '*' ? [...mod.forwards.values(), ...mod.stars] : named ? [named] : mod.stars;
  for (const hop of next) {
    const origin = {
      ...hop,
      symbol: hop.symbol === '*' && mod.stars.includes(hop) ? edge.symbol : hop.symbol,
      type: edge.type || hop.type,
    };
    if (!edge.type && hop.type) {
      continue;
    }
    yield origin;
    yield* origins(graph, origin, seen);
  }
}

export function cycles(graph: Graph) {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const active = new Set<string>();
  const stack: string[] = [];
  const groups: string[][] = [];

  function visit(file: string) {
    const start = index.size;
    index.set(file, start);
    low.set(file, start);
    stack.push(file);
    active.add(file);
    let loop = false;
    for (const { target, type } of graph.get(file)!.edges) {
      if (type || !graph.has(target)) {
        continue;
      }
      loop ||= target === file;
      if (!index.has(target)) {
        visit(target);
        low.set(file, Math.min(low.get(file)!, low.get(target)!));
      } else if (active.has(target)) {
        low.set(file, Math.min(low.get(file)!, index.get(target)!));
      }
    }
    if (low.get(file) === start) {
      const group: string[] = [];
      let member: string;
      do {
        member = stack.pop()!;
        active.delete(member);
        group.push(member);
      } while (member !== file);
      if (loop || group.length > 1) {
        groups.push(group.sort());
      }
    }
  }
  for (const file of graph.keys()) {
    if (!index.has(file)) {
      visit(file);
    }
  }
  return groups;
}
