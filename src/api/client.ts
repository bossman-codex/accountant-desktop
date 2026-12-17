import type { ApiError, DesktopConfig } from "../shared/ipc.types";
import { ApiClientError, clientError, httpError } from "./errors";

/**
 * - "session":  attach session headers when signed in; a 401 means the session
 *               is no longer valid and is reported centrally.
 * - "optional": attach session headers when signed in, but a 401 is an
 *               ordinary result (e.g. accepting an invitation for another user).
 * - "none":     never attach session headers (login, bootstrap, public status).
 */
export type RequestAuth = "session" | "optional" | "none";

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Readonly<Record<string, string>>;
  auth?: RequestAuth;
}

/** Central session injection and invalidation, owned by the main process. */
export interface ClientSecurity {
  /** Session headers to attach, or an empty object when signed out. */
  headers: () => Readonly<Record<string, string>>;
  /** Called once for a 401 on a session-bound request that carried a session. */
  unauthorized: (error: ApiError) => void;
}

const MAX_RESPONSE_BYTES = 1048576;

/**
 * Main-process HTTP client for the one configured API origin. Relative
 * endpoint paths only, bounded JSON responses, no redirects, no retries and no
 * accounting logic. Raw transport exceptions are normalized to ApiError and
 * never reach the renderer. Authorization headers are added here, centrally;
 * renderer code never sees them.
 */
export class ApiClient {
  constructor(
    private readonly config: DesktopConfig,
    private readonly transport: typeof fetch = fetch,
    private readonly security?: ClientSecurity,
  ) {}

  get baseUrl(): string {
    return this.config.apiBaseUrl;
  }

  async request<T>(
    path: string,
    validate: (value: unknown) => T,
    options: RequestOptions = {},
  ): Promise<T> {
    if (!/^\/[a-z0-9][a-z0-9/_-]*$/i.test(path) || path.startsWith("/api/"))
      throw clientError(
        "API_PATH_INVALID",
        "Use a relative endpoint without the version prefix.",
        "configuration",
      );
    const auth = options.auth ?? "session";
    const sessionHeaders =
      auth === "none" ? {} : (this.security?.headers() ?? {});
    const carriedSession = Object.keys(sessionHeaders).length > 0;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.timeoutMs);
    try {
      const response = await this.transport(
        this.config.apiBaseUrl +
          path +
          (options.query
            ? "?" + new URLSearchParams(options.query).toString()
            : ""),
        {
          method: options.method ?? "GET",
          headers: {
            accept: "application/json",
            ...sessionHeaders,
            ...(options.body === undefined
              ? {}
              : { "content-type": "application/json" }),
          },
          body:
            options.body === undefined
              ? undefined
              : JSON.stringify(options.body),
          signal: controller.signal,
          redirect: "error",
          credentials: "omit",
        },
      );
      const content = await readBounded(response);
      let body: unknown;
      try {
        body = content ? JSON.parse(content) : null;
      } catch {
        if (!response.ok) throw httpError(response.status, null);
        throw clientError(
          "API_RESPONSE_INVALID",
          "The API returned malformed JSON.",
          "malformed",
          response.status,
        );
      }
      if (!response.ok) {
        const error = httpError(response.status, body);
        if (response.status === 401 && auth === "session" && carriedSession)
          this.security?.unauthorized(error.error);
        throw error;
      }
      try {
        return validate(body);
      } catch {
        throw clientError(
          "API_RESPONSE_INVALID",
          "The API response does not match the expected contract.",
          "malformed",
          response.status,
        );
      }
    } catch (error) {
      if (error instanceof ApiClientError) throw error;
      if (timedOut)
        throw clientError(
          "API_TIMEOUT",
          "The accounting service did not respond in time.",
          "timeout",
        );
      throw clientError(
        "API_UNAVAILABLE",
        "The accounting service could not be reached at the configured address.",
        "network",
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

async function readBounded(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let content = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw clientError(
          "API_RESPONSE_TOO_LARGE",
          "The API response exceeds the client limit.",
          "malformed",
          response.status,
        );
      }
      content += decoder.decode(value, { stream: true });
    }
    content += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return content;
}
