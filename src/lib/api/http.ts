/**
 * Small typed fetch wrapper shared by the client API modules.
 *
 * - always sends cookies
 * - never throws a raw JSON parse error for empty / HTML error bodies
 * - surfaces the server's `message` (or `detail` / `error`) on failures
 */

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;

  constructor(
    message: string,
    options: { status: number; code?: string; data?: unknown },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.data = options.data;
  }
}

interface ErrorBody {
  message?: string;
  detail?: string;
  error?: string;
  error_key?: string;
  code?: string;
}

export async function apiFetch<T>(
  input: string,
  init: RequestInit & { json?: unknown } = {},
  fallbackMessage = "Something went wrong. Please try again.",
): Promise<T> {
  const { json, headers, ...rest } = init;

  const response = await fetch(input, {
    credentials: "include",
    ...rest,
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });

  const body = (await response.json().catch(() => null)) as
    | (T & ErrorBody)
    | null;

  if (!response.ok) {
    throw new ApiError(
      body?.message || body?.detail || body?.error || fallbackMessage,
      {
        status: response.status,
        code: body?.code || body?.error_key,
        data: body,
      },
    );
  }

  return body as T;
}
