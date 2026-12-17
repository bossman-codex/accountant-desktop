import type { HealthResponse, Result } from "../shared/ipc.types";
import type { ApiClient } from "./client";
import { ApiClientError } from "./errors";

function parseHealth(value: unknown): HealthResponse {
  if (
    typeof value === "object" &&
    value !== null &&
    (value as { status?: unknown }).status === "ok" &&
    Object.keys(value).length === 1
  )
    return { status: "ok" };
  throw new Error("Unexpected health payload");
}

/** Liveness only. A connected API does not imply an authenticated session. */
export async function checkHealth(
  client: ApiClient,
): Promise<Result<HealthResponse>> {
  try {
    return { ok: true, data: await client.request("/health", parseHealth) };
  } catch (error) {
    if (error instanceof ApiClientError)
      return { ok: false, error: error.error };
    throw error;
  }
}
