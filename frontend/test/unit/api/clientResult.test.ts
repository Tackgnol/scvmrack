import { describe, expect, it } from 'vitest';
import { unwrapApiResult } from '@/api/clientResult';
import { getApiErrorCode, getApiErrorStatus } from '@/utils/errorUtils';

describe('unwrapApiResult', () => {
  it('returns data for a resolved ok result and preserves undefined for 204 responses by default', async () => {
    await expect(unwrapApiResult({ data: { id: 1 }, response: new Response(null, { status: 200 }) }, 'fallback')).resolves.toEqual({
      id: 1,
    });
    await expect(unwrapApiResult({ data: undefined, response: new Response(null, { status: 204 }) }, 'fallback')).resolves.toBeUndefined();
  });

  it('rejects empty 2xx results with the fallback message when requireData is set', async () => {
    await expect(
      unwrapApiResult(
        { data: undefined, response: new Response(null, { status: 204 }) },
        'Empty response fallback',
        { requireData: true },
      ),
    ).rejects.toThrow('Empty response fallback');
  });

  it('throws ApiClientError on error responses when not aborted', async () => {
    const response = new Response(null, { status: 404 });
    await expect(
      unwrapApiResult({ error: { code: 'NOT_FOUND', message: 'Missing' }, response }, 'fallback'),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof Error &&
        err.name === 'ApiClientError' &&
        getApiErrorStatus(err) === 404 &&
        getApiErrorCode(err) === 'NOT_FOUND',
    );
  });

  it('throws AbortError when signal is aborted on an error result or rejected parse failure', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      unwrapApiResult(
        { error: { message: 'fail' }, response: new Response(null, { status: 500 }) },
        'fallback',
        { signal: controller.signal },
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof DOMException && err.name === 'AbortError');

    await expect(
      unwrapApiResult(
        Promise.reject(new SyntaxError('Unexpected end of JSON input')),
        'fallback',
        { signal: controller.signal },
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof DOMException && err.name === 'AbortError');
  });

  it('rethrows non-abort rejections when signal is not aborted', async () => {
    const controller = new AbortController();
    const parseError = new SyntaxError('Unexpected token');

    await expect(
      unwrapApiResult(Promise.reject(parseError), 'fallback', { signal: controller.signal }),
    ).rejects.toBe(parseError);
  });
});
