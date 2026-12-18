import { expect, test } from 'vitest';

test('a language prefix sets the detector cache before history initializes and preserves the rest of the URL', async () => {
    window.history.replaceState({}, '', '/pl/characters?sort=name#sheet');
    const { appHistory } = await import('@/router/history');
    try {
        expect(localStorage.getItem('i18nextLng')).toBe('pl');
        expect(appHistory.location.href).toBe('/characters?sort=name#sheet');
    } finally {
        appHistory.destroy();
        localStorage.removeItem('i18nextLng');
        window.history.replaceState({}, '', '/');
    }
});
