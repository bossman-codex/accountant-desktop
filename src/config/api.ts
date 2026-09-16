import type { DesktopConfig, Result } from "../shared/ipc.types";

export const API_TIMEOUT_MS = 10000;
/** Loopback development default; matches the API's own default port and prefix. */
export const DEVELOPMENT_API_BASE_URL = "http://127.0.0.1:3000/api/v1";
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

export function readDesktopConfig(
  env: Record<string, string | undefined>,
  packaged = false,
): Result<DesktopConfig> {
  const environment = packaged
    ? "production"
    : (env.DESKTOP_ENV ?? "development");
  if (!["development", "production", "test"].includes(environment))
    return invalid("DESKTOP_ENV must be development, test or production.");
  const value =
    env.DESKTOP_API_BASE_URL?.trim() ||
    (environment === "production" ? "" : DEVELOPMENT_API_BASE_URL);
  if (!value)
    return invalid("API base URL is not configured. Set DESKTOP_API_BASE_URL.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalid("API base URL is invalid. Check DESKTOP_API_BASE_URL.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    return invalid(
      "API URL must use HTTP or HTTPS without credentials, query or fragment.",
    );
  if (environment === "production" && url.protocol !== "https:")
    return invalid("Production API configuration requires HTTPS.");
  if (url.protocol === "http:" && !LOOPBACK_HOSTS.includes(url.hostname))
    return invalid("Remote API connections require HTTPS.");
  const path = url.pathname.replace(/\/+$/, "");
  if (path !== "/api/v1")
    return invalid("API base URL must end with exactly /api/v1.");
  return {
    ok: true,
    data: {
      apiBaseUrl: url.origin + path,
      timeoutMs: API_TIMEOUT_MS,
      environment: environment as DesktopConfig["environment"],
    },
  };
}

function invalid(message: string): Result<DesktopConfig> {
  return {
    ok: false,
    error: {
      code: "API_CONFIGURATION_ERROR",
      message,
      status: null,
      kind: "configuration",
      isNetworkError: false,
    },
  };
}
