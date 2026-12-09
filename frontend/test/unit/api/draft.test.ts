import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreationScope } from '@/api/creationScope';
import { confirmDraft, createDraft, fetchClasses, rerollDraftSection, type CharacterDraft } from '@/api/draft';

const client = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
vi.mock('@/api', () => ({ client }));

const draft: CharacterDraft = {
  classId: 1,
  classless: false,
  seeds: { name: '', stats: '', omens: '', silver: '', origin: '', abilities: '', gear: '', personality: '' },
};

const cases: Array<[CreationScope, string, string]> = [
  [{ kind: 'standalone' }, '', ''],
  [{ kind: 'party-invite', inviteToken: 'invite /+' }, '&invite=invite%20%2F%2B', '&invite=invite%20%2F%2B'],
  [
    { kind: 'obr-room', roomId: 'room /+', playerId: 'player /+' },
    '&obrRoom=room%20%2F%2B&obrPlayer=player%20%2F%2B',
    '&obrRoom=room%20%2F%2B',
  ],
];

describe('draft request scope', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    client.GET.mockResolvedValue({ data: {} });
    client.POST.mockResolvedValue({ data: {} });
  });

  it.each(cases)('preserves the query parameters for %o', async (scope, writeQuery, classQuery) => {
    const { signal } = new AbortController();
    await fetchClasses('pl', signal, scope);
    await createDraft({ classId: 1 }, 'pl', signal, scope);
    await rerollDraftSection(draft, 'stats', 'pl', signal, scope);
    await confirmDraft(draft, 'pl', signal, true, scope);

    expect(client.GET).toHaveBeenCalledWith(`/api/characters/classes?locale=pl${classQuery}`, { signal });
    expect(client.POST.mock.calls).toEqual([
      [`/api/characters/draft?locale=pl${writeQuery}`, { body: { classId: 1 }, signal }],
      [`/api/characters/draft/reroll/stats?locale=pl${writeQuery}`, { body: { draft }, signal }],
      [`/api/characters/new?locale=pl${writeQuery}`, { body: { draft, replace: true }, signal }],
    ]);
  });
});
