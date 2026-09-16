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
): ApiClientError {
  return new ApiClientError({
    code,
    message,
    kind,
    status,
    isNetworkError: kind === "network" || kind === "timeout",
  });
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
