import { describe, expect, it } from "vitest";
import { ApiClient } from "../src/api/client";
import { checkHealth } from "../src/api/health.api";
import { DEVELOPMENT_API_BASE_URL, readDesktopConfig } from "../src/config/api";

const config = {
  apiBaseUrl: DEVELOPMENT_API_BASE_URL,
  timeoutMs: 1000,
  environment: "test" as const,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("desktop API configuration", () => {
  it("defaults to the loopback development API", () => {
    const result = readDesktopConfig({});
    expect(result.ok && result.data.apiBaseUrl).toBe(
      "http://127.0.0.1:3000/api/v1",
    );
    expect(result.ok && result.data.environment).toBe("development");
  });

  it("requires exactly the /api/v1 prefix", () => {
    const result = readDesktopConfig({
      DESKTOP_API_BASE_URL: "http://127.0.0.1:3000/",
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.kind).toBe("configuration");
  });

  it("refuses plain HTTP for remote hosts and production", () => {
    expect(
      readDesktopConfig({
        DESKTOP_API_BASE_URL: "http://accounts.example/api/v1",
      }).ok,
    ).toBe(false);
    expect(
      readDesktopConfig(
        { DESKTOP_API_BASE_URL: "http://127.0.0.1:3000/api/v1" },
        true,
      ).ok,
    ).toBe(false);
    expect(readDesktopConfig({}, true).ok).toBe(false);
  });
});

describe("main-process HTTP client", () => {
  it("reports a healthy API", async () => {
    const calls: string[] = [];
    const client = new ApiClient(config, async (input) => {
      calls.push(String(input));
      return json({ status: "ok" });
    });
    expect(await checkHealth(client)).toEqual({
      ok: true,
      data: { status: "ok" },
    });
    expect(calls).toEqual(["http://127.0.0.1:3000/api/v1/health"]);
  });

  it("normalizes transport failures to an authored API_UNAVAILABLE error", async () => {
    const client = new ApiClient(config, async () => {
      throw new TypeError("fetch failed: connect ECONNREFUSED 127.0.0.1:3000");
    });
    const result = await checkHealth(client);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("API_UNAVAILABLE");
      expect(result.error.kind).toBe("network");
      expect(result.error.isNetworkError).toBe(true);
      expect(result.error.message).not.toContain("ECONNREFUSED");
    }
  });

  it("rejects payloads that do not match the health contract", async () => {
    const client = new ApiClient(config, async () =>
      json({ status: "degraded" }),
    );
    const result = await checkHealth(client);
    expect(!result.ok && result.error.code).toBe("API_RESPONSE_INVALID");
  });

  it("only accepts relative endpoint paths", async () => {
    const client = new ApiClient(config, async () => json({}));
    for (const path of [
      "/api/v1/health",
      "https://example.invalid/",
      "health",
      "/../x",
    ])
      await expect(client.request(path, (v) => v)).rejects.toMatchObject({
        error: { code: "API_PATH_INVALID" },
      });
  });
});
