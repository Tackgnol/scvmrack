import { cycles, origins, type Edge, type Graph, type Site } from './graph.ts';

export const fixes = {
  'app-boundary': 'Use the OpenAPI wire contract. Keep fixtures outside production.',
  'page-feature': 'Pass route inputs and callbacks to a component that calls a public feature hook.',
  'ui-internals': 'Move transport, storage and cache access behind a public feature hook.',
  'ui-upward': 'Move shared UI below pages. Pass navigation callbacks as props.',
  'feature-routing': 'Report an outcome to the router instead of changing history inside a feature.',
  'route-service': 'Delegate the operation to a service. Keep HTTP helpers transport-only.',
  'service-layer': 'Use a repository or adapter and accept plain inputs in the service.',
  'domain-io': 'Pass data, time and rolls into pure calculations. Move I/O to an adapter.',
  'schema-runtime': 'Extract dependency-free values. Keep schemas free of application logic.',
  'persistence-layer': 'Keep persistence and external adapters independent of services and routes.',
  'plugin-io': 'Delegate application-owned persistence to a service or repository adapter.',
  'computed-import': 'Use literal imports so every target can be reviewed.',
  'runtime-cycle': 'Break the dependency cycle. Import the defining module or lift shared code.',
};
export type Rule = keyof typeof fixes;
export type Finding = { rule: Rule; file: string; line: number; detail: string };

const page = /^frontend\/src\/(?:(pages|router|routes)\/|.*(?:Page|RouteGuard)\.tsx$)/;
const component = /^frontend\/src\/components\//;
const hook = /^use[A-Z]/;
const query = /^@tanstack\/(react-query|query-core)(\/|$)/;
const transport =
  /^(frontend\/src\/(api|auth|adapters|storage)\/|@owlbear-rodeo\/|@tackgnol\/rpgtools-shared-auth|openapi-fetch|openapi-react-query|axios$)/;
const feature = /^frontend\/src\/(features|hooks|obr|store|[^/]*Context)\//;
const presentation =
  /\/(useMinimumVisible|useValuePulse|useStableIds|useIntegerFieldBuffer|useMorkBorgModal)\.ts$/;
const backendHttp = /^(backend\/src\/(routes|http|controllers|schemas)\/|fastify$|@fastify\/)/;
const persistence = /^(backend\/src\/(repositories\/|lib\/prisma\.|adapters\/)|@prisma\/|prisma$)/;
const network = /^(node:)?(https?|http2|net|tls|undici|axios|node-fetch|got)(\/|$)/;
const domain = /^backend\/src\/(domain|lib)\//;
const infrastructure = /\/lib\/(prisma|rate-limits|env-int|auth-callback-errors)\.ts$/;
const http = /^backend\/src\/(?:(routes|controllers|http)\/|lib\/(rate-limits|auth-callback-errors)\.ts$)/;
const externalIo = /^(prisma|fetch|XMLHttpRequest|EventSource|WebSocket|sendBeacon)$/;
const domainEffect = /^(process\.env|Date|Math\.|crypto\.)/;
const roots = /^frontend\/src\/(CoreProviders|main|obr-entry)\.tsx$/;

function uiImport(file: string, { target, symbol, type }: Edge): Rule | undefined {
  const isPage = page.test(file);
  const isUi = isPage || component.test(file) || (file.endsWith('.tsx') && !feature.test(file));
  if (
    feature.test(file) &&
    !type &&
    /^(frontend\/src\/(router|pages)\/|@tanstack\/react-router)/.test(target)
  ) {
    return 'feature-routing';
  }
  const privateFeature = /^frontend\/src\/features\/([^/]+)\/(private|internal)\//.exec(target);
  if (privateFeature && !file.startsWith('frontend/src/features/' + privateFeature[1] + '/')) {
    return 'ui-internals';
  }
  if (!isUi) {
    return;
  }
  if (!isPage && !roots.test(file) && /^frontend\/src\/pages\//.test(target)) {
    return 'ui-upward';
  }
  if (type) {
    if (target.endsWith('/api/schema.ts')) {
      return 'ui-internals';
    }
    return;
  }
  if (
    query.test(target) &&
    roots.test(file) &&
    /^(QueryClient|QueryCache|MutationCache|QueryClientProvider)$/.test(symbol)
  ) {
    return;
  }
  if (transport.test(target) || query.test(target)) {
    return 'ui-internals';
  }
  const provider = /^(?:[A-Z]\w*)?Provider$/.test(symbol);
  const context = /Context$/.test(symbol) && target.startsWith('frontend/');
  const publicHook = hook.test(symbol) || (symbol === 'default' && /\/use[A-Z]/.test(target));
  const owned = feature.test(target) && !presentation.test(target) && !target.endsWith('/hooks/utils.ts');
  if (
    (isPage || roots.test(file)) &&
    (owned || context || (publicHook && target.startsWith('frontend/') && !presentation.test(target))) &&
    !provider
  ) {
    return 'page-feature';
  }
  if (context || (owned && !publicHook && !provider)) {
    return 'ui-internals';
  }
}

function backendImport(file: string, { target, type, symbol }: Edge): Rule | undefined {
  const service = target.startsWith('backend/src/services/');
  const io = persistence.test(target) || (!type && network.test(target));
  if (http.test(file)) {
    const business = domain.test(target) && !target.endsWith('/lib/rate-limits.ts');
    if (io || (!type && business) || (service && file.includes('/http/'))) {
      return 'route-service';
    }
  }
  if (file.startsWith('backend/src/services/')) {
    if (
      (backendHttp.test(target) && !(type && target.includes('/schemas/'))) ||
      (io && !/\/(repositories|adapters)\//.test(target))
    ) {
      return 'service-layer';
    }
  }
  if (file.startsWith('backend/src/schemas/')) {
    if (io || service || (!type && (domain.test(target) || target.includes('/routes/')))) {
      return 'schema-runtime';
    }
  }
  if (domain.test(file) && !infrastructure.test(file)) {
    if (
      service ||
      io ||
      (backendHttp.test(target) && !(type && target.includes('/schemas/'))) ||
      (!type &&
        /^(node:)?(fs|crypto|child_process|timers)(\/|$)/.test(target) &&
        !['createHash', 'timingSafeEqual'].includes(symbol))
    ) {
      return 'domain-io';
    }
  }
  if (
    /^backend\/src\/(repositories|adapters)\//.test(file) &&
    (service || (backendHttp.test(target) && !(type && target.includes('/schemas/'))))
  ) {
    return 'persistence-layer';
  }
  if (file.startsWith('backend/src/plugins/') && /^(backend\/src\/lib\/prisma\.|@prisma\/)/.test(target)) {
    return 'plugin-io';
  }
}

function dependency(graph: Graph, file: string, edge: Edge) {
  const target = edge.target;
  const front = file.startsWith('frontend/');
  if (
    /^(frontend|backend)\//.test(target) &&
    (front !== target.startsWith('frontend/') ||
      !target.includes('/src/') ||
      /\/(__tests__|fixtures)\//.test(target))
  ) {
    return 'app-boundary';
  }
  if (file.startsWith('backend/src/schemas/') && domain.test(target) && graph.get(target)?.valuesOnly) {
    return;
  }
  return front ? uiImport(file, edge) : backendImport(file, edge);
}

function call(file: string, { operation }: Site): Rule | undefined {
  if (operation === 'computed-import') {
    return 'computed-import';
  }
  if (operation === 'prisma' && file.startsWith('backend/src/plugins/')) {
    return 'plugin-io';
  }
  if (file.startsWith('frontend/')) {
    if (
      (page.test(file) || component.test(file) || (file.endsWith('.tsx') && !feature.test(file))) &&
      !domainEffect.test(operation)
    ) {
      return 'ui-internals';
    }
  } else if (
    domain.test(file) &&
    !infrastructure.test(file) &&
    (domainEffect.test(operation) || externalIo.test(operation))
  ) {
    return 'domain-io';
  } else if (externalIo.test(operation)) {
    if (file.startsWith('backend/src/services/')) {
      return 'service-layer';
    }
    if (file.startsWith('backend/src/schemas/')) {
      return 'schema-runtime';
    }
    if (http.test(file)) {
      return 'route-service';
    }
  }
}

// Stop at the next architectural role. Continue through otherwise unclassified helpers.
function viaHelper(graph: Graph, file: string, edge: Edge, seen: Set<string>): Rule | undefined {
  const mod = graph.get(edge.target);
  if (edge.type || !mod || seen.has(edge.target) || mod.forwards.size || mod.stars.length) {
    return;
  }
  if (http.test(file)) {
    if (
      /^backend\/src\/((services|schemas|routes|controllers|http|plugins|lib|config)\/|errors\.ts$)/.test(
        edge.target
      )
    ) {
      return;
    }
  } else if (
    edge.target.endsWith('.tsx') ||
    page.test(edge.target) ||
    (feature.test(edge.target) &&
      !presentation.test(edge.target) &&
      !edge.target.endsWith('/hooks/utils.ts')) ||
    (component.test(edge.target) && !page.test(file))
  ) {
    return;
  }
  seen.add(edge.target);
  for (const site of mod.sites) {
    const rule = call(file, site);
    if (rule) {
      return rule;
    }
  }
  for (const child of mod.edges) {
    const rule = dependency(graph, file, child) ?? viaHelper(graph, file, child, seen);
    if (rule) {
      return rule;
    }
  }
}

export function inspect(graph: Graph) {
  const findings: Finding[] = [];
  const groups = cycles(graph);
  const members = new Map(groups.flatMap((group) => group.map((file) => [file, group] as const)));
  for (const [file, mod] of graph) {
    const cycleTargets = new Set<string>();
    for (const edge of mod.edges) {
      const { line, target } = edge;
      if (!edge.type && members.get(file)?.includes(target) && !cycleTargets.has(target)) {
        findings.push({ rule: 'runtime-cycle', file, line, detail: target });
        cycleTargets.add(target);
      }
      const describe = (e: Edge) => (e.type ? 'type ' : '') + e.target + '#' + e.symbol;
      for (const origin of [edge, ...origins(graph, edge)]) {
        const rule =
          dependency(graph, file, origin) ??
          (http.test(file) || page.test(file) || (component.test(file) && !hook.test(origin.symbol))
            ? viaHelper(graph, file, origin, new Set())
            : undefined);
        if (rule) {
          const via = origin === edge ? '' : describe(edge) + ' -> ';
          const detail = via + describe(origin);
          findings.push({ rule, file, line, detail });
          if (rule === 'page-feature') {
            for (const site of edge.calls ?? []) {
              findings.push({ rule, file, line: site.line, detail: detail + '@' + site.id });
            }
          }
          break;
        }
      }
    }
    for (const site of mod.sites) {
      const rule = call(file, site);
      if (rule) {
        findings.push({ rule, file, line: site.line, detail: site.operation + '@' + site.id });
      }
    }
  }
  return { findings, groups };
}
