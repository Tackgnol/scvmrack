import { afterEach, describe, it, expect } from 'vitest';
import {
  isAuthPath,
  authKeys,
  obrCharacterAccessMiddleware,
  resetRedirectControl,
} from '../../../src/api/index';
import { setObrCharacterAccessContext } from '../../../src/obr/obrCharacterAccess';

// We don't necessarily need to test the full client integration here as it involves many mocks,
// but we can test the exported logic.

afterEach(() => {
  resetRedirectControl();
});

describe('api utils', () => {
  describe('isAuthPath', () => {
    it('should return true for auth paths', () => {
      expect(isAuthPath('/api/auth/login')).toBe(true);
      expect(isAuthPath('/api/auth/oauth2/login/logto')).toBe(true);
    });

    it('should return false for non-auth paths', () => {
      expect(isAuthPath('/characters')).toBe(false);
      expect(isAuthPath('/equipment')).toBe(false);
      expect(isAuthPath('/')).toBe(false);
    });
  });

  describe('authKeys', () => {
    it('should return correct query keys', () => {
      expect(authKeys.all).toEqual(['auth']);
      expect(authKeys.session()).toEqual(['auth', 'session']);
      expect(authKeys.me()).toEqual(['auth', 'me']);
    });
  });

  describe('obrCharacterAccessMiddleware', () => {
    const id = '7b9fdd7d-5c5d-475c-9352-b38c0f02dc0d';
    const improvementId = 'd24ac091-af57-47b8-9a1f-003cf4f274b9';

    it.each([
      ['GET', `http://api.test/api/characters/${id}?locale=en`],
      ['PATCH', `http://api.test/api/characters/${id}?locale=en`],
      ['POST', `http://api.test/api/characters/${id}/improvements/preview?locale=en`],
      [
        'POST',
        `http://api.test/api/characters/${id}/improvements/${improvementId}/reroll/hp?locale=en`,
      ],
      [
        'POST',
        `http://api.test/api/characters/${id}/improvements/${improvementId}/apply?locale=en`,
      ],
    ])('attaches Owlbear access headers on %s %s', (method, url) => {
      setObrCharacterAccessContext({
        roomId: 'room-1',
        playerId: 'player-1',
        connectionId: 'conn-1',
      });

      const next = obrCharacterAccessMiddleware.onRequest?.({
        request: new Request(url, { method }),
      } as never) as Request;

      expect(next.headers.get('x-obr-room-id')).toBe('room-1');
      expect(next.headers.get('x-obr-player-id')).toBe('player-1');
      expect(next.headers.get('x-obr-connection-id')).toBe('conn-1');
    });

    it.each([
      ['DELETE', `http://api.test/api/characters/${id}`],
      ['POST', 'http://api.test/api/characters/new?locale=en'],
      ['POST', 'http://api.test/api/characters/draft?locale=en'],
    ])('does not attach Owlbear access headers on %s %s', (method, url) => {
      setObrCharacterAccessContext({
        roomId: 'room-1',
        playerId: 'player-1',
      });

      const next = obrCharacterAccessMiddleware.onRequest?.({
        request: new Request(url, { method }),
      } as never) as Request;

      expect(next.headers.get('x-obr-room-id')).toBeNull();
      expect(next.headers.get('x-obr-player-id')).toBeNull();
    });
  });
});
