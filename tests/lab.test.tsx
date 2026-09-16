import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/renderer/app/App";
import { resolveRoute } from "../src/renderer/app/router";
import { STARTUP, installBridge } from "./helpers";

describe("development Component Lab", () => {
  it("is routable and listed in the sidebar only in development", async () => {
    expect(resolveRoute("#/lab", true)).toEqual({ id: "lab" });
    expect(resolveRoute("#/lab", false)).toEqual({ id: "home" });
    installBridge({ getStartupInfo: () => Promise.resolve({ ...STARTUP, environment: "production" }) });
    window.location.hash = "#/lab";
    const { unmount } = render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Dashboard" });
    expect(screen.queryByRole("link", { name: "UI Lab" })).toBeNull();
    unmount();
    installBridge();
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "UI Lab" });
    expect(screen.getByRole("link", { name: "UI Lab" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("heading", { level: 1, name: "UI Lab" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Sheet" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("grid", { name: "Journal sheet" })).toBeTruthy();
  });

  it("opens a demo record from the work list and returns to the list", async () => {
    const user = userEvent.setup();
    installBridge();
    window.location.hash = "#/lab";
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "UI Lab" });
    await user.click(screen.getByRole("tab", { name: "Work list → record" }));
    const table = screen.getByRole("grid", { name: "Demo records" });
    const row = within(table).getByText("DEMO-002").closest("tr")!;
    await user.click(row);
    expect(row.getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { level: 1, name: "DEMO-002" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "General" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("table", { name: "Demo lines" })).toBeTruthy();
    expect(screen.getByRole("toolbar", { name: "Record actions" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Demo records" }));
    expect(screen.getByRole("grid", { name: "Demo records" })).toBeTruthy();
    expect(within(screen.getByRole("grid")).getByText("DEMO-002").closest("tr")?.getAttribute("aria-selected")).toBe("true");
  });

  it("keeps component demos free of real financial vocabulary and persists nothing", async () => {
    const user = userEvent.setup();
    installBridge();
    window.location.hash = "#/lab";
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "UI Lab" });
    // The Sheet tab deliberately uses accounting-shaped sample data (fictional
    // accounts and customers) so the grid can be tried on realistic pastes.
    expect(screen.getByRole("grid", { name: "Journal sheet" }).textContent).not.toMatch(/zenith|access bank|gtbank|first bank|uba/i);
    await user.click(screen.getByRole("tab", { name: "Work list → record" }));
    expect(screen.getByRole("main").textContent).not.toMatch(/invoice|customer|supplier|VAT|₦|\$/i);
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
