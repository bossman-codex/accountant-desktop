import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/renderer/app/App";
import {
  MEMBERSHIP_A,
  STARTUP,
  authenticatedSnapshot,
  fakeIdentity,
  installBridge,
} from "./helpers";

describe("application shell", () => {
  it("renders the frame with banner, primary navigation, main landmark and the dashboard", async () => {
    installBridge();
    render(<App />);
    expect(await screen.findByRole("banner")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(screen.getByRole("main")).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 1, name: "Financial overview" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.querySelector(".sidebar")).toBeNull();
    expect(document.querySelector(".app-shell")?.children).toHaveLength(3);
  });

  it("keeps build details out of the top bar and shows the working period in the context row", async () => {
    installBridge();
    render(<App />);
    const banner = await screen.findByRole("banner");
    expect(within(banner).queryByText("Development")).toBeNull();
    expect(within(banner).queryByText("v0.1.0")).toBeNull();
    expect(within(banner).queryByText("Connected")).toBeNull();
    expect(
      within(banner).queryByRole("group", { name: "Working period" }),
    ).toBeNull();
    expect(screen.getByRole("group", { name: "Working period" })).toBeTruthy();
    expect(screen.getByLabelText("Period from")).toBeTruthy();
    expect(screen.getByLabelText("Period to")).toBeTruthy();
    expect(screen.queryByText("http://127.0.0.1:3000/api/v1")).toBeNull();
  });

  it("offers accounting periods as working-period shortcuts", async () => {
    const period = {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Fictional FY",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      status: "open" as const,
    };
    installBridge(
      {
        periods: {
          list: () =>
            Promise.resolve({
              ok: true,
              data: { items: [period], limit: 200, offset: 0, hasMore: false },
            }),
          get: () => Promise.reject(),
          create: () => Promise.reject(),
        },
      } as never,
      fakeIdentity(
        authenticatedSnapshot({
          memberships: [
            {
              ...MEMBERSHIP_A,
              permissions: [...MEMBERSHIP_A.permissions, "periods.view"],
            },
          ],
        }),
      ),
    );
    render(<App />);
    const select = (await screen.findByRole("combobox", {
      name: "Accounting period",
    })) as HTMLSelectElement;
    expect(
      within(select).getByRole("option", { name: "Fictional FY (open)" }),
    ).toBeTruthy();
  });

  it("shows the real company and user from identity state", async () => {
    installBridge();
    render(<App />);
    expect(await screen.findByText("Fictional Company Ltd")).toBeTruthy();
    expect(screen.getByText("Fictional Owner")).toBeTruthy();
    expect(screen.queryByText("No company selected")).toBeNull();
  });

  it("lists build details in the user menu", async () => {
    installBridge({
      getStartupInfo: () =>
        Promise.resolve({ ...STARTUP, environment: "development" }),
    });
    render(<App />);
    await screen.findByText("Fictional Owner");
    screen.getByRole("button", { name: /Account menu/ }).click();
    expect(
      await screen.findByText("Desktop v0.1.0 · development build"),
    ).toBeTruthy();
  });

  it("shows a compact breadcrumb below the top navigation", async () => {
    installBridge();
    window.location.hash = "#/sales";
    render(<App />);
    expect((await screen.findByLabelText("Breadcrumb")).textContent).toBe(
      "Sales/Invoices",
    );
  });
});
