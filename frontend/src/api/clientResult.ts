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

export type UnwrapApiOptions = {
  signal?: AbortSignal;
  /** Reject 2xx responses that resolved without a body (e.g. 204 / empty 200) using `fallbackMessage`. */
  requireData?: boolean;
};

export async function unwrapApiResult<T>(
  resultOrPromise: ApiResult<T> | Promise<ApiResult<T>>,
  fallbackMessage: string,
  options?: UnwrapApiOptions,
): Promise<T> {
  const signal = options?.signal;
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
  if (options?.requireData && result.data === undefined) {
    throw new Error(fallbackMessage);
  }

  return result.data as T;
}
