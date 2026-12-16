import { fixes, inspect, type Finding } from './policy.ts';
import { scan } from './graph.ts';
import fs from 'node:fs';
import path from 'node:path';

export function identity({ rule, file, detail }: Finding) {
  return [rule, file, detail].join(' ');
}

function approvals(adr: string, today: string) {
  const sections = adr.split(/^## Exception register\s*$/m);
  if (sections.length !== 2) {
    throw new Error('Expected exactly one ADR 0002 exception register');
  }
  const section = sections[1].split(/^## /m)[0];
  const records = new Map<string, string>();
  const entries = section.matchAll(/^\x60{3}json\r?\n([\s\S]*?)^\x60{3}/gm);
  for (const [, json] of entries) {
    const row: Record<string, unknown> = JSON.parse(json);
    for (const field of [
      'site',
      'owner',
      'issue',
      'constraint',
      'attempt',
      'test',
      'reviewer',
      'revision',
      'expires',
      'removal',
    ]) {
      if (typeof row[field] !== 'string' || !row[field].trim()) {
        throw new Error('Missing ADR exception field ' + field);
      }
    }
    const { site, issue, expires, revision } = row as Record<string, string>;
    if (
      records.has(site) ||
      !/^RPG-\d+$/.test(issue) ||
      !/^[a-f0-9]{40}$/.test(revision) ||
      new Date(expires).toISOString().slice(0, 10) !== expires ||
      expires <= today
    ) {
      throw new Error('Invalid, duplicate or expired ADR exception ' + site);
    }
    records.set(site, issue);
  }
  if (section.includes('Approved deviations: none.') !== (records.size === 0)) {
    throw new Error('ADR exception register disagrees with its approval entries');
  }
  return records;
}

export function compare(findings: Finding[], debt: string, adr: string, today: string) {
  const approved = approvals(adr, today);
  const deviations = approved.size;
  const baseline = new Map<string, string>();
  for (const row of debt.split(/\r?\n/).filter(Boolean)) {
    const match = /^(RPG-\d+) (.+)$/.exec(row);
    if (!match || baseline.has(match[2])) {
      throw new Error('Invalid or duplicate baseline entry ' + row);
    }
    baseline.set(match[2], match[1]);
  }
  const errors: string[] = [];
  const matches = [];
  for (const item of findings) {
    const key = identity(item);
    const site = key + ' line ' + item.line;
    const ticket = baseline.get(key) ?? approved.get(site);
    const kind = baseline.delete(key) ? 'debt' : approved.delete(site) ? 'approved' : 'new';
    matches.push({ ...item, kind, ticket, remediation: fixes[item.rule] });
    if (kind === 'new') {
      errors.push('NEW ' + site + '\n  ' + fixes[item.rule]);
    }
  }
  for (const [key, issue] of baseline) {
    errors.push('STALE ' + issue + ' ' + key + ' — remove from the migration baseline');
  }
  for (const [site, issue] of approved) {
    errors.push('STALE approval ' + issue + ' ' + site + ' — review the ADR register');
  }
  return {
    errors: errors.sort(),
    deviations,
    matches,
    staleDebt: baseline.size,
    staleApprovals: approved.size,
  };
}

export function check(root: string, graph = scan(root)) {
  const { findings, groups } = inspect(graph);
  const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
  const result = compare(
    findings,
    read('backend/scripts/architecture/baseline.txt'),
    read('docs/adr/0002-operation-ownership.md'),
    new Date().toISOString().slice(0, 10)
  );
  const counts = Object.keys(fixes)
    .sort()
    .map((rule) => rule + ' ' + findings.filter((f) => f.rule === rule).length);
  return {
    ...result,
    groups,
    sites: findings.map((item) => identity(item) + ' line ' + item.line).sort(),
    summary: [
      'ADR 0002 | ' +
        graph.size +
        ' modules | ' +
        findings.length +
        ' findings | ' +
        result.deviations +
        ' approved deviations',
      ...counts,
      ...groups.map((group) => 'Cycle: ' + group.join(', ')),
    ],
  };
}
