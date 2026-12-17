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
    installBridge({
      getStartupInfo: () =>
        Promise.resolve({ ...STARTUP, environment: "production" }),
    });
    window.location.hash = "#/lab";
    const { unmount } = render(<App />);
    await screen.findByRole("heading", {
      level: 1,
      name: "Financial overview",
    });
    expect(screen.queryByRole("link", { name: "UI Lab" })).toBeNull();
    unmount();
    installBridge();
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "UI Lab" });
    expect(
      screen.getByRole("link", { name: "UI Lab" }).getAttribute("aria-current"),
    ).toBe("page");
    // The Lab opens on the approved pattern: a table of records.
    expect(
      screen
        .getByRole("tab", { name: "Table → record → form" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByRole("grid", { name: "Demo records" })).toBeTruthy();
    // No spreadsheet entry surface is offered anywhere in the Lab.
    expect(screen.queryByRole("tab", { name: /sheet|grid/i })).toBeNull();
  });

  it("goes table → record → form and back, editing through the structured form", async () => {
    const user = userEvent.setup();
    installBridge();
    window.location.hash = "#/lab";
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "UI Lab" });
    const table = screen.getByRole("grid", { name: "Demo records" });
    const row = within(table).getByText("DEMO-002").closest("tr")!;
    // A single click opens the record; double-click and Enter do the same.
    await user.click(row);

    // Record detail: values are read, not editable inputs.
    expect(
      screen.getByRole("heading", { level: 1, name: "DEMO-002" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("toolbar", { name: "Record actions" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("table", { name: "Demo record lines" }),
    ).toBeTruthy();
    expect(screen.getByRole("main").querySelectorAll("input")).toHaveLength(0);

    // Edit is explicit and opens the structured form with the record loaded.
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Edit DEMO-002" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText(/^Reference/) as HTMLInputElement).value,
    ).toBe("DEMO-002");
    const lines = screen.getByRole("table", { name: "Demo line items" });
    expect(within(lines).getAllByRole("button", { name: "Edit" })).toHaveLength(
      1,
    );

    await user.clear(screen.getByLabelText(/^Name/));
    await user.type(screen.getByLabelText(/^Name/), "Renamed example");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "DEMO-002" }),
    ).toBeTruthy();
    expect(screen.getAllByText("Renamed example").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Demo records" }));
    expect(screen.getByRole("grid", { name: "Demo records" })).toBeTruthy();
  });

  it("creates a demo record with the line-item form and review table", async () => {
    const user = userEvent.setup();
    installBridge();
    window.location.hash = "#/lab";
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "UI Lab" });
    await user.click(screen.getByRole("button", { name: "New demo record" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "New demo record" }),
    ).toBeTruthy();

    // Validation is inline, next to each field.
    await user.click(screen.getByRole("button", { name: "Save record" }));
    expect(screen.getByText("Enter a reference.")).toBeTruthy();
    expect(screen.getByText("Add at least one line.")).toBeTruthy();

    await user.type(screen.getByLabelText(/^Reference/), "DEMO-900");
    await user.type(screen.getByLabelText(/^Name/), "Created in the Lab");
    await user.type(screen.getByLabelText(/^Date/), "2026-09-20");
    await user.type(screen.getByLabelText(/^Party/), "Example Party A");
    await user.click(
      await screen.findByRole("option", { name: /Example Party A/ }),
    );

    await user.type(screen.getByLabelText(/^Description/), "Demo line");
    await user.type(screen.getByLabelText(/^Account/), "4000");
    await user.click(await screen.findByRole("option", { name: /4000/ }));
    await user.clear(screen.getByLabelText(/^Quantity/));
    await user.type(screen.getByLabelText(/^Quantity/), "3");
    await user.type(screen.getByLabelText(/^Rate/), "10");
    await user.click(screen.getByRole("button", { name: "Add item" }));

    const lines = screen.getByRole("table", { name: "Demo line items" });
    const body = [...lines.querySelectorAll("tbody tr")];
    expect(body).toHaveLength(1);
    expect(body[0]?.textContent).toContain("30.00");

    await user.click(screen.getByRole("button", { name: "Save record" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "DEMO-900" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Demo records" }));
    expect(
      within(screen.getByRole("grid", { name: "Demo records" })).getByText(
        "DEMO-900",
      ),
    ).toBeTruthy();
  });

  it("keeps component demos free of real financial vocabulary and persists nothing", async () => {
    const user = userEvent.setup();
    installBridge();
    window.location.hash = "#/lab";
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "UI Lab" });
    expect(screen.getByRole("main").textContent).not.toMatch(
      /invoice|customer|supplier|VAT|₦|\$/i,
    );
    await user.click(screen.getByRole("tab", { name: "Inputs & validation" }));
    expect(screen.getByRole("main").textContent).not.toMatch(
      /zenith|access bank|gtbank|first bank|uba/i,
    );
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
