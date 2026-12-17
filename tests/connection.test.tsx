import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import { HEALTHY, failure, installBridge } from "./helpers";

describe("API connection state", () => {
  it("stays quiet when the main-process health probe succeeds", async () => {
    const bridge = installBridge();
    render(<App />);
    await screen.findByRole("heading", {
      level: 1,
      name: "Financial overview",
    });
    await vi.waitFor(() => expect(bridge.checkHealth).toHaveBeenCalledTimes(1));
    expect(document.querySelector("[data-connection]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("shows a human-readable unavailable state without raw transport errors", async () => {
    installBridge({
      checkHealth: () =>
        Promise.resolve(
          failure("network", "connect ECONNREFUSED 127.0.0.1:3000"),
        ),
    });
    const { container } = render(<App />);
    expect(
      await screen.findAllByText("Accounting service unavailable"),
    ).toHaveLength(2);
    expect(
      document
        .querySelector("[data-connection]")
        ?.getAttribute("data-connection"),
    ).toBe("unavailable");
    expect(container.textContent).not.toContain("ECONNREFUSED");
    expect(container.textContent).not.toContain("raw transport text");
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 1, name: "Financial overview" }),
    ).toBeTruthy();
  });

  it("re-runs the same safe probe on Retry and recovers", async () => {
    let calls = 0;
    const bridge = installBridge({
      checkHealth: vi.fn(() =>
        Promise.resolve(++calls === 1 ? failure("timeout") : HEALTHY),
      ),
    });
    render(<App />);
    const retry = await screen.findByRole("button", { name: "Retry" });
    await userEvent.setup().click(retry);
    await vi.waitFor(() =>
      expect(screen.queryByRole("button", { name: "Retry" })).toBeNull(),
    );
    expect(bridge.checkHealth).toHaveBeenCalledTimes(2);
  });

  it("surfaces authored configuration messages", async () => {
    installBridge({
      checkHealth: () =>
        Promise.resolve(
          failure(
            "configuration",
            "Production API configuration requires HTTPS.",
          ),
        ),
    });
    render(<App />);
    expect(await screen.findAllByText("API configuration needed")).toHaveLength(
      2,
    );
    expect(
      screen.getByText("Production API configuration requires HTTPS."),
    ).toBeTruthy();
  });

  it("stays stable when the preload bridge is missing", async () => {
    render(<App />);
    expect(
      await screen.findByText("Accounting service unavailable"),
    ).toBeTruthy();
    expect(screen.getByText(/Restart the application/)).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
