import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compare, identity } from './check.ts';
import { complexity, crap, score } from './metrics.ts';
import { scan } from './graph.ts';
import { inspect, type Finding } from './policy.ts';

const today = '2026-12-15';
const register = '## Exception register\n\n**Approved deviations: none.**\n\n## Next\n';
const frontend = 'frontend/src/';
const backend = 'backend/src/';

function fixture(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scvm-architecture-'));
  const config = (moduleResolution: string) =>
    JSON.stringify({
      compilerOptions: { moduleResolution, baseUrl: '.', paths: { '~/*': ['src/*'] } },
    });
  try {
    for (const [file, text] of Object.entries({
      'frontend/tsconfig.json': config('bundler'),
      'backend/tsconfig.json': config('nodenext'),
      'frontend/src/empty.ts': '',
      'backend/src/empty.ts': '',
      ...files,
    })) {
      const dest = path.join(root, file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, text);
    }
    return inspect(scan(root));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('route inputs, navigation, static UI, narrow public hooks and shared providers pass', () => {
  const { findings } = fixture({
    [frontend + 'router/index.ts']: "export const entry = () => import('~/pages/New')",
    [frontend + 'pages/New.tsx']: [
      "import {useNavigate, useParams} from '@tanstack/react-router'",
      "import {useTranslation} from 'react-i18next'",
      "import type {View} from '~/features/session'",
      "import {Screen} from '~/components/Screen'",
      "export function New() {return <Screen id={useParams().id} label={useTranslation().t('title')} done={useNavigate()}/>}",
    ].join('\n'),
    [frontend + 'pages/Static.tsx']: 'export default () => <div/>',
    [frontend + 'features/session/index.ts']: "export {useStatus} from './status'; export type View = string",
    [frontend + 'features/session/status.ts']:
      "import {useQuery} from '@tanstack/react-query'; export const useStatus = () => useQuery({})",
    [frontend + 'components/Screen.tsx']:
      "import {useStatus} from '~/features/session'; export const Screen = () => <p>{useStatus()}</p>",
    [frontend + 'CoreProviders.tsx']:
      "import {QueryClient, QueryClientProvider} from '@tanstack/react-query'; export const wrap = child => <QueryClientProvider client={new QueryClient()}>{child}</QueryClientProvider>",
    [frontend + 'obr-entry.tsx']:
      "import {Screen} from '~/components/Screen'; import {wrap} from './CoreProviders'; wrap(<Screen/>)",
    [backend + 'routes/example.ts']:
      "import {run} from '../services/example.js'; import {schema} from '../schemas/example.js'; import {parse} from '../http/header.js'",
    [backend + 'http/header.ts']: 'export const parse = headers => headers.room',
    [backend + 'schemas/example.ts']:
      "import {values} from '../lib/values.js'; export type DTO = string; export const schema = {enum:values}",
    [backend + 'lib/values.ts']: "export const values = ['a','b'] as const",
    [backend + 'services/example.ts']:
      "import type {DTO} from '../schemas/example.js'; import {load} from '../repositories/data.js'; export const run = () => load()",
    [backend + 'repositories/data.ts']: 'export const load = () => 1',
  });
  assert.deepEqual(findings, []);
});

test('named, star, local alias, default, namespace and lazy barrels reach the original hook', () => {
  const { findings } = fixture({
    [frontend + 'hooks/auth.ts']: 'export const useAuth = () => true',
    [frontend + 'bridge.ts']:
      "import {useAuth as a} from '~/hooks/auth'; export {a as obtain}; export default a",
    [frontend + 'bridge/index.ts']: "export * from '../bridge'; export {default} from '../bridge'",
    [frontend + 'pages/A.tsx']: "import {obtain as session} from '~/bridge/index'; session()",
    [frontend + 'pages/B.tsx']: "import * as facade from '~/bridge/index'; facade.obtain()",
    [frontend + 'router/guard.ts']: "const beforeLoad = () => import('~/bridge/index')",
    [frontend + 'routes/Lazy.tsx']:
      "import callback from '~/bridge'; export default () => <View load={callback}/>",
    [frontend + 'utils/read.ts']:
      "import {useAuth} from '~/hooks/auth'; export function read(){return useAuth()}",
    [frontend + 'pages/C.tsx']: "import {read} from '~/utils/read'; read()",
  });
  const blocked = findings.filter((f) => f.rule === 'page-feature');
  assert.equal(new Set(blocked.map((f) => f.file)).size, 5);
  assert.ok(blocked.some((f) => f.detail.includes('hooks/auth.ts#useAuth')));
});

test('direct context and transport access cannot hide in components or providers', () => {
  const { findings } = fixture({
    [frontend + 'CharacterContext/context.ts']:
      'export const CharacterContext = {}; export function useCharacter(){}',
    [frontend + 'pages/Sheet.tsx']: "import {useCharacter as read} from '~/CharacterContext/context'; read()",
    [frontend + 'pages/List.tsx']:
      "import {CharacterContext as ctx} from '~/CharacterContext/context'; useContext(ctx)",
    [frontend + 'api/schema.ts']: "export type paths = {}; fetch('generated')",
    [frontend + 'features/save.ts']: 'export const commit = () => 1',
    [frontend + 'components/Dialog.tsx']: [
      "import {useQuery as data} from '@tanstack/react-query'",
      "import {commit} from '~/features/save'",
      "import {Sheet} from '~/pages/Sheet'",
      "import type {paths} from '~/api/schema'",
      "import OBR from '@owlbear-rodeo/sdk'",
      "client.setQueryData(key, value); sessionStorage.getItem('k'); window.fetch(url)",
    ].join('\n'),
    [frontend + 'CoreProviders.tsx']: "import {useMutation} from '@tanstack/react-query'",
  });
  assert.equal(new Set(findings.filter((f) => f.rule === 'page-feature').map((f) => f.file)).size, 2);
  assert.ok(findings.some((f) => f.rule === 'ui-upward'));
  assert.ok(!findings.some((f) => f.file.endsWith('/api/schema.ts')));
  for (const name of [
    '#useQuery',
    '#commit',
    'schema.ts#paths',
    'owlbear-rodeo',
    'setQueryData@',
    'sessionStorage@',
    'fetch@',
    '#useMutation',
  ]) {
    assert.ok(
      findings.some((f) => f.rule === 'ui-internals' && f.detail.includes(name)),
      name
    );
  }
});

test('NodeNext routes, HTTP helpers, services and domain code cannot bypass ownership', () => {
  const { findings } = fixture({
    [backend + 'repositories/user.ts']: 'export const read = () => 1',
    [backend + 'bridge/index.ts']: "export {read as lookup} from '../repositories/user.js'",
    [backend + 'routes/user.ts']:
      "import {lookup} from '../bridge/index.js'; import type {Prisma} from '@prisma/client'; const run = () => fetch(url)",
    [backend + 'http/header.ts']: "import {read} from '../repositories/user.js'",
    [backend + 'services/user.ts']: "import '../routes/user.js'; import type {FastifyRequest} from 'fastify'",
    [backend + 'domain/user.ts']:
      "import {read} from '../repositories/user.js'; import {readFile} from 'node:fs'; Math.random(); process.env.NODE_ENV; Date.now()",
    [backend + 'schemas/unsafe.ts']: "export * from '../services/user.js'",
    [backend + 'routes/dynamic.ts']: "import('../repositories/user.js'); import(name)",
  });
  const has = (rule: string, value: string) =>
    assert.ok(
      findings.some((f) => f.rule === rule && f.detail.includes(value)),
      rule + ' ' + value
    );
  has('route-service', 'repositories/user.ts#read');
  has('route-service', '@prisma/client#Prisma');
  has('route-service', 'fetch@');
  has('route-service', 'repositories/user.ts#*');
  has('computed-import', 'computed-import@');
  has('service-layer', 'routes/user.ts');
  has('service-layer', 'FastifyRequest');
  has('schema-runtime', 'services/user.ts');
  for (const value of ['#read', 'node:fs', 'Math.random@', 'process.env@', 'Date.now@']) {
    has('domain-io', value);
  }
});

test('runtime SCCs count edges, including chords, mixed imports and side effects, but exclude erased types', () => {
  const files = {
    [frontend + 'a.ts']: "import '~/group'; export type A = string; export const a = 1",
    [frontend + 'group/index.ts']: "export {c} from '../c'",
    [frontend + 'c.ts']: "import {type A, a} from './a'; export const c = a",
    [frontend + 'type.ts']: "import type {other} from './other'",
    [frontend + 'other.ts']: "import './type'",
  };
  const before = fixture(files);
  assert.deepEqual(before.groups, [[frontend + 'a.ts', frontend + 'c.ts', frontend + 'group/index.ts']]);
  assert.equal(before.findings.length, 3);
  const debt = before.findings.map((item) => 'RPG-430 ' + identity(item)).join('\r\n');
  const after = fixture({ ...files, [frontend + 'a.ts']: files[frontend + 'a.ts'] + "; import('./c')" });
  const { errors } = compare(after.findings, debt, register, today);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /NEW runtime-cycle.*a\.ts.*c\.ts/);
});

test('a same-count substitution, duplicate caller and stale baseline all fail', () => {
  const run = (key: string) =>
    fixture({ [frontend + 'components/Box.tsx']: "client.setQueryData('" + key + "', value)" }).findings;
  const before = run('a');
  const debt = 'RPG-432 ' + identity(before[0]);
  assert.deepEqual(compare(before, debt, register, today).errors, []);
  const swapped = compare(run('b'), debt, register, today);
  assert.equal(swapped.errors.length, 2);
  assert.match(swapped.errors[0], /^NEW/);
  assert.match(swapped.errors[1], /^STALE/);
  assert.equal(compare([...before, ...before], debt, register, today).errors.length, 1);
});

test('the ADR alone can authorize an exact, current site', () => {
  const finding: Finding = {
    rule: 'route-service',
    file: backend + 'routes/a.ts',
    detail: 'fetch@123',
    line: 42,
  };
  const row = {
    site: identity(finding) + ' line 42',
    owner: 'team',
    issue: 'RPG-419',
    constraint: 'SDK',
    attempt: 'adapter',
    reviewer: 'reviewer',
    test: 'fixture',
    revision: 'a'.repeat(40),
    expires: '2027-01-01',
    removal: 'upgrade SDK',
  };
  const adr = '## Exception register\n\n\x60\x60\x60json\n' + JSON.stringify(row) + '\n\x60\x60\x60\n';
  assert.deepEqual(compare([finding], '', adr, today).errors, []);
  assert.equal(compare([{ ...finding, line: 43 }], '', adr, today).errors.length, 2);
  assert.equal(compare([], '', adr, today).errors.length, 1);
  assert.throws(() => compare([finding], '', adr, row.expires), /expired/);
  assert.throws(() => compare([finding], '', register + adr, today));
});
test('a type-only path to a private dependency and a cross-app source import fail', () => {
  const { findings } = fixture({
    [backend + 'domain/amount.ts']: 'export type Amount = number',
    [frontend + 'features/items/internal/key.ts']: 'export type Key = string',
    [frontend + 'pages/Test.tsx']:
      "import type {Key} from '~/features/items/internal/key'; type Amount = import('../../../backend/src/domain/amount').Amount",
  });
  assert.deepEqual(findings.map((f) => f.rule).sort(), ['app-boundary', 'ui-internals']);
});

test('each page hook caller is tracked even when the import already exists', () => {
  const sheet = frontend + 'pages/Sheet.tsx';
  const code = "import {useAuth as read} from '~/hooks/useAuth'; const first = () => read()";
  const files = { [sheet]: code, [frontend + 'hooks/useAuth.ts']: 'export function useAuth(){}' };
  const debt = fixture(files)
    .findings.map((f) => 'RPG-432 ' + identity(f))
    .join('\n');
  const current = fixture({ ...files, [sheet]: code + '; const second = () => read()' });
  assert.equal(compare(current.findings, debt, register, today).errors.length, 1);
});
test('baseUrl imports, cross-feature internals and indirect HTTP I/O cannot bypass the rules', () => {
  const { findings } = fixture({
    [frontend + 'api/client.ts']: 'export const load = () => 1',
    [frontend + 'components/Profile.tsx']: "import {load} from 'src/api/client'",
    [frontend + 'features/one/internal/key.ts']: "export const key = 'private'",
    [frontend + 'features/one/useMine.ts']: "import {key} from './internal/key'",
    [frontend + 'features/two/useOther.ts']: "import {key} from '../one/internal/key'",
    [backend + 'extra.ts']: 'export const send = () => fetch(url)',
    [backend + 'routes/mail.ts']: "import {send} from '../extra.js'",
  });
  assert.deepEqual(findings.map((f) => f.rule).sort(), ['route-service', 'ui-internals', 'ui-internals']);
});

test('classic complexity separates callbacks, default arguments and switch cases', () => {
  const functions = complexity(
    'frontend/src/example.ts',
    [
      'export function choose(value = 0) {',
      '  switch (value) {',
      '    case 1: return 1;',
      '    case 2: return 2;',
      '    default: return [value].map(x => x ? 3 : 4);',
      '  }',
      '}',
    ].join('\n')
  );
  assert.deepEqual(
    functions.map((f) => [f.name, f.cc]),
    [
      ['choose', 4],
      ['<anonymous>', 2],
    ]
  );
  assert.equal(crap(4, 0, 8), 20);
  assert.equal(crap(4, 4, 8), 6);
  assert.equal(crap(4, 8, 8), 4);
  assert.equal(crap(4, 0, 0), null);
  assert.equal(crap(4, 9, 8), null);
  assert.equal(score(functions, undefined, false)[0].crap, null);
});

test('nested statements belong to the callback and ambiguous c8 lines stay unknown', () => {
  const text =
    'const a = () => 1; const b = () => 2;\nfunction c() {\n  const cb = () => 42;\n  return cb();\n}';
  const span = (line: number, column: number) => ({
    start: { line, column },
    end: { line, column: column + 1 },
  });
  const functions = complexity('backend/src/other.ts', text);
  const hits = { statementMap: { 1: span(1, 0), 2: span(3, 19), 3: span(4, 2) }, s: { 1: 1, 2: 0, 3: 1 } };
  assert.deepEqual(
    score(functions, hits, true).map((f) => f.crap),
    [null, null, 1, 2]
  );
  assert.deepEqual(
    score(functions, hits, false).map((f) => f.crap),
    [null, null, 1, 2]
  );
});

test('class fields and static blocks do not contribute implicit functions', () => {
  const functions = complexity(
    'frontend/src/methods.ts',
    'class A { static { if (x) { f(); } } field = () => x?.y ?? 0; run() { return this.field(); } }'
  );
  assert.deepEqual(
    functions.map((f) => [f.name, f.cc]),
    [
      ['field', 3],
      ['run', 1],
    ]
  );
});

test('multiline binding and call IDs survive LF and CRLF checkouts', () => {
  const page = [
    "import {useDraft} from '~/hooks/useDraft'",
    'const {',
    '  draft,',
    '  update,',
    '} = useDraft({',
    '  id: 1,',
    '})',
  ];
  const sites = (eol: string) => fixture({
    [frontend + 'hooks/useDraft.ts']: 'export function useDraft() {}',
    [frontend + 'pages/Edit.tsx']: page.join(eol),
  }).findings.map(identity);
  const lf = sites('\n');
  assert.ok(lf.some((site) => site.includes('useDraft@')));
  assert.deepEqual(sites('\r\n'), lf);
});

test('a removed page import cannot pay for a loader or a component bypass', () => {
  const features = { [frontend + 'hooks/auth.ts']: 'export function useAuth() {}' };
  const existing = fixture({
    ...features,
    [frontend + 'pages/Old.tsx']: "import {useAuth} from '~/hooks/auth'",
  });
  const debt = 'RPG-432 ' + identity(existing.findings[0]);
  for (const [file, text, rule] of [
    [
      'router/load.ts',
      "import {useAuth as load} from '~/hooks/auth'; export const beforeLoad = load",
      'page-feature',
    ],
    ['components/Panel.tsx', "import {useQuery} from '@tanstack/react-query'", 'ui-internals'],
  ]) {
    const { findings } = fixture({ ...features, [frontend + file]: text });
    const result = compare(findings, debt, register, today);
    assert.equal(result.staleDebt, 1);
    assert.equal(result.matches[0].kind, 'new');
    assert.equal(result.matches[0].rule, rule);
    assert.ok(result.errors.some((error) => error.includes(file)));
  }
});

test('component barrel reintroduction through project aliases is caught as a runtime cycle', () => {
  const frontendConfig = JSON.stringify({
    compilerOptions: {
      moduleResolution: 'bundler',
      baseUrl: '.',
      paths: {
        '@/*': ['src/*'],
        '@components/*': ['src/components/*'],
      },
    },
  });
  const baseFiles = {
    'frontend/tsconfig.json': frontendConfig,
    [frontend + 'components/atoms/AnimatedNumber.tsx']: 'export default function AnimatedNumber() { return <span />; }',
    [frontend + 'components/atoms/AbilityModifierValue.tsx']:
      "import AnimatedNumber from '@components/atoms/AnimatedNumber'; export default function AbilityModifierValue() { return <AnimatedNumber />; }",
    [frontend + 'components/molecules/ability/AbilityCard.tsx']:
      "import AbilityModifierValue from '@components/atoms/AbilityModifierValue'; export default function AbilityCard() { return <AbilityModifierValue />; }",
    [frontend + 'components/molecules/summary/SummaryBar.tsx']:
      "import AnimatedNumber from '@components/atoms/AnimatedNumber'; export default function SummaryBar() { return <AnimatedNumber />; }",
    [frontend + 'components/index.ts']: [
      "export { default as AnimatedNumber } from './atoms/AnimatedNumber';",
      "export { default as AbilityCard } from './molecules/ability/AbilityCard';",
      "export { default as SummaryBar } from './molecules/summary/SummaryBar';",
    ].join('\n'),
  };

  const clean = fixture(baseFiles);
  assert.deepEqual(clean.groups, []);
  assert.deepEqual(clean.findings, []);

  const viaComponentsIndex = fixture({
    ...baseFiles,
    [frontend + 'components/atoms/AbilityModifierValue.tsx']:
      "import { AnimatedNumber } from '@components/index'; export default function AbilityModifierValue() { return <AnimatedNumber />; }",
  });
  assert.deepEqual(viaComponentsIndex.groups, [
    [
      frontend + 'components/atoms/AbilityModifierValue.tsx',
      frontend + 'components/index.ts',
      frontend + 'components/molecules/ability/AbilityCard.tsx',
    ],
  ]);
  const indexErrors = compare(viaComponentsIndex.findings, '', register, today).errors;
  assert.ok(indexErrors.some((error) => /NEW runtime-cycle.*AbilityModifierValue\.tsx.*components\/index\.ts/.test(error)));

  const viaAtComponents = fixture({
    ...baseFiles,
    [frontend + 'components/molecules/summary/SummaryBar.tsx']:
      "import { AnimatedNumber } from '@/components'; export default function SummaryBar() { return <AnimatedNumber />; }",
  });
  assert.deepEqual(viaAtComponents.groups, [
    [frontend + 'components/index.ts', frontend + 'components/molecules/summary/SummaryBar.tsx'],
  ]);
  const aliasErrors = compare(viaAtComponents.findings, '', register, today).errors;
  assert.ok(aliasErrors.some((error) => /NEW runtime-cycle.*SummaryBar\.tsx.*components\/index\.ts/.test(error)));
});

test('component imports from pages, page styles and indirect re-exports fail ui-upward', () => {
  const frontendConfig = JSON.stringify({
    compilerOptions: {
      moduleResolution: 'bundler',
      baseUrl: '.',
      paths: {
        '@/*': ['src/*'],
        '@components/*': ['src/components/*'],
      },
    },
  });
  const { findings } = fixture({
    'frontend/tsconfig.json': frontendConfig,
    [frontend + 'pages/CharacterPage.tsx']: 'export function CharacterPage() { return <div />; }',
    [frontend + 'pages/gmPages.styles.ts']: 'export const gmHeaderSx = { p: 1 };',
    [frontend + 'styles/gmBridge.ts']: [
      "export { gmHeaderSx } from '@/pages/gmPages.styles';",
      "export * from '@/pages/CharacterPage';",
    ].join('\n'),
    [frontend + 'utils/gmStyleHelper.ts']:
      "import { gmHeaderSx } from '@/pages/gmPages.styles'; export const readGmHeaderSx = () => gmHeaderSx;",
    [frontend + 'components/GmBanner.tsx']:
      'export function GmBanner(_props: { sx: unknown; onDone: () => void }) { return <div />; }',
    [frontend + 'pages/GmViewPage.tsx']: [
      "import { gmHeaderSx } from '@/pages/gmPages.styles';",
      "import { GmBanner } from '@components/GmBanner';",
      'export function GmViewPage() { return <GmBanner sx={gmHeaderSx} onDone={() => {}} />; }',
    ].join('\n'),
    [frontend + 'components/obr/ObrLegacyTokenCleanup.tsx']:
      "import { CharacterPage } from '@/pages/CharacterPage'; export function ObrLegacyTokenCleanup() { return <CharacterPage />; }",
    [frontend + 'components/GmPanel.tsx']:
      "import { gmHeaderSx } from '@/pages/gmPages.styles'; export const GmPanel = () => gmHeaderSx;",
    [frontend + 'components/GmIndirectBarrel.tsx']:
      "import { gmHeaderSx, CharacterPage } from '@/styles/gmBridge'; export const GmIndirectBarrel = () => [gmHeaderSx, CharacterPage];",
    [frontend + 'components/GmIndirectHelper.tsx']:
      "import { readGmHeaderSx } from '@/utils/gmStyleHelper'; export const GmIndirectHelper = () => readGmHeaderSx();",
  });

  assert.equal(
    findings.filter((f) => f.file.endsWith('GmViewPage.tsx') || f.file.endsWith('GmBanner.tsx')).length,
    0
  );
  const upward = findings.filter((f) => f.rule === 'ui-upward');
  assert.ok(
    upward.some(
      (f) =>
        f.file === frontend + 'components/obr/ObrLegacyTokenCleanup.tsx' &&
        f.detail === frontend + 'pages/CharacterPage.tsx#CharacterPage'
    )
  );
  assert.ok(
    upward.some(
      (f) =>
        f.file === frontend + 'components/GmPanel.tsx' &&
        f.detail === frontend + 'pages/gmPages.styles.ts#gmHeaderSx'
    )
  );
  assert.ok(
    upward.some(
      (f) =>
        f.file === frontend + 'components/GmIndirectBarrel.tsx' &&
        f.detail.includes(frontend + 'pages/gmPages.styles.ts#gmHeaderSx')
    )
  );
  assert.ok(
    upward.some(
      (f) =>
        f.file === frontend + 'components/GmIndirectBarrel.tsx' &&
        f.detail.includes(frontend + 'pages/CharacterPage.tsx#CharacterPage')
    )
  );
  assert.ok(
    upward.some(
      (f) =>
        f.file === frontend + 'components/GmIndirectHelper.tsx' &&
        f.detail === frontend + 'utils/gmStyleHelper.ts#readGmHeaderSx'
    )
  );
});

test('HTTP helpers and neutral context types separate transport parsing from service authorization', () => {
  const clean = fixture({
    [backend + 'types/obr-character-access.ts']:
      'export type ObrCharacterAccessContext = { roomId: string; playerId: string };',
    [backend + 'http/rate-limits.ts']:
      'export const limitMax = (max: number) => max; export const reportLimit = { rateLimit: { max: 5 } };',
    [backend + 'http/obr-character-access.ts']: [
      "import type { ObrCharacterAccessContext } from '../types/obr-character-access.js';",
      'export const readObrCharacterAccessHeaders = (): ObrCharacterAccessContext | null => null;',
    ].join('\n'),
    [backend + 'repositories/obr-bindings-repository.ts']:
      'export const obrBindingsRepository = { getPlayerBinding: async () => null };',
    [backend + 'services/obr-character-access-service.ts']: [
      "import { obrBindingsRepository } from '../repositories/obr-bindings-repository.js';",
      "import type { ObrCharacterAccessContext } from '../types/obr-character-access.js';",
      'export const hasObrPlayerCharacterAccess = async (ctx: ObrCharacterAccessContext | null) => Boolean(ctx && (await obrBindingsRepository.getPlayerBinding()));',
    ].join('\n'),
    [backend + 'routes/characters/index.ts']: [
      "import { readObrCharacterAccessHeaders } from '../../http/obr-character-access.js';",
      "import { limitMax } from '../../http/rate-limits.js';",
      "import { hasObrPlayerCharacterAccess } from '../../services/obr-character-access-service.js';",
      'export const run = () => ({ max: limitMax(10), allowed: hasObrPlayerCharacterAccess(readObrCharacterAccessHeaders()) });',
    ].join('\n'),
  });
  assert.deepEqual(clean.findings, []);

  const violations = fixture({
    [backend + 'lib/rate-limits.ts']: 'export const limitMax = (max: number) => max;',
    [backend + 'http/obr-character-access.ts']: 'export type Context = { roomId: string }; export const parse = () => null;',
    [backend + 'repositories/obr-bindings-repository.ts']: 'export const repo = { read: () => null };',
    [backend + 'routes/bad.ts']: "import { limitMax } from '../lib/rate-limits.js'; export const max = limitMax(5);",
    [backend + 'http/leaky.ts']: "import { repo } from '../repositories/obr-bindings-repository.js'; export const read = () => repo.read();",
    [backend + 'services/leaky.ts']: "import type { Context } from '../http/obr-character-access.js'; export const check = (c: Context) => c;",
  });
  assert.ok(
    violations.findings.some(
      (f) => f.rule === 'route-service' && f.file === backend + 'routes/bad.ts' && f.detail.includes('lib/rate-limits.ts#limitMax')
    )
  );
  assert.ok(
    violations.findings.some(
      (f) => f.rule === 'route-service' && f.file === backend + 'http/leaky.ts' && f.detail.includes('obr-bindings-repository.ts#repo')
    )
  );
  assert.ok(
    violations.findings.some(
      (f) => f.rule === 'service-layer' && f.file === backend + 'services/leaky.ts' && f.detail.includes('http/obr-character-access.ts#Context')
    )
  );
});
