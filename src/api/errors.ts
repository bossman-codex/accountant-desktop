import type { ApiError, ApiErrorKind } from "../shared/ipc.types";

export class ApiClientError extends Error {
  constructor(public readonly error: ApiError) {
    super(error.message);
    this.name = "ApiClientError";
  }
}

export function clientError(
  code: string,
  message: string,
  kind: ApiErrorKind,
  status: number | null = null,
  details?: ApiError["details"],
): ApiClientError {
  return new ApiClientError({
    code,
    message,
    kind,
    status,
    isNetworkError: kind === "network" || kind === "timeout",
    ...(details ? { details } : {}),
  });
}

/**
 * Accepts only short scalar business facts. Anything else the service might one
 * day attach -- nested objects, arrays, long strings -- is dropped rather than
 * carried into the renderer.
 */
function safeDetails(value: unknown): ApiError["details"] | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,40}$/.test(key)) continue;
    if (typeof entry === "string") out[key] = entry.slice(0, 200);
    else if (typeof entry === "number" && Number.isFinite(entry))
      out[key] = entry;
    else if (typeof entry === "boolean") out[key] = entry;
  }
  return Object.keys(out).length ? out : undefined;
}

export function httpError(status: number, body: unknown): ApiClientError {
  const kind: ApiErrorKind =
    status === 401 || status === 403
      ? "authentication"
      : status === 400 || status === 422
        ? "validation"
        : status >= 500
          ? "server"
          : "http";
  if (typeof body === "object" && body !== null && "error" in body) {
    const value = (body as { error: unknown }).error;
    if (
      typeof value === "object" &&
      value !== null &&
      "code" in value &&
      "message" in value &&
      typeof value.code === "string" &&
      typeof value.message === "string"
    )
      return clientError(
        value.code.slice(0, 150),
        value.message.slice(0, 2000),
        kind,
        status,
        "details" in value ? safeDetails(value.details) : undefined,
      );
  }
  return clientError(
    "API_HTTP_ERROR",
    status >= 500
      ? "The API returned a server error."
      : "The API request was not accepted.",
    kind,
    status,
  );
}
