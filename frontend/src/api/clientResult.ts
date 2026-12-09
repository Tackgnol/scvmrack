import { toApiClientError } from "@/utils/errorUtils";

export type ApiResult<T = unknown> = {
  data?: T;
  error?: unknown;
  response?: Response;
};

export type UntypedApiClient = {
  GET: <T>(
    path: string,
    init?: Record<string, unknown>,
  ) => Promise<ApiResult<T>>;
  POST: <T>(
    path: string,
    init?: Record<string, unknown>,
  ) => Promise<ApiResult<T>>;
  PUT: <T>(
    path: string,
    init?: Record<string, unknown>,
  ) => Promise<ApiResult<T>>;
  PATCH: <T>(
    path: string,
    init?: Record<string, unknown>,
  ) => Promise<ApiResult<T>>;
  DELETE: <T>(
    path: string,
    init?: Record<string, unknown>,
  ) => Promise<ApiResult<T>>;
};

export async function unwrapApiResult<T>(
  resultOrPromise: ApiResult<T> | Promise<ApiResult<T>>,
  fallbackMessage: string,
  signal?: AbortSignal,
): Promise<T> {
  let result: ApiResult<T>;
  try {
    result = await resultOrPromise;
  } catch (err) {
    if (signal?.aborted) {
      throw new DOMException("The operation was aborted.", "AbortError");
    }
    throw err;
  }

  if (signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  const responseOk = result.response?.ok ?? !result.error;
  if (result.error || !responseOk) {
    throw toApiClientError(result.error, result.response, fallbackMessage);
  }

  return result.data as T;
}
