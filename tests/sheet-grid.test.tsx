import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { SheetGrid } from "../src/renderer/ui/sheet/SheetGrid";
import type { SheetColumn, SheetRow } from "../src/renderer/ui/sheet/types";

const ACCOUNTS = [
  { id: "acc-6000", label: "6000 — Rent", match: ["6000", "Rent"] },
  { id: "acc-1010", label: "1010 — Bank current", match: ["1010", "Bank current"] },
];

const columns: SheetColumn[] = [
  { key: "date", header: "Date", type: "date", required: true },
  { key: "account", header: "Account", type: "lookup", required: true, options: ACCOUNTS },
  { key: "amount", header: "Amount", type: "money", total: true },
  { key: "double", header: "Doubled", type: "computed", format: "money", compute: (v) => (v.amount ? `${BigInt(v.amount.replace(".", "")) * 2n / 100n}.00` : "") },
  { key: "memo", header: "Memo", type: "text" },
];

let latest: SheetRow[] = [];

function Harness({ initial = [] as SheetRow[], readOnly = false }) {
  const [rows, setRows] = useState<SheetRow[]>(initial);
  latest = rows;
  return <SheetGrid label="Test sheet" columns={columns} rows={rows} onChange={setRows} readOnly={readOnly} spareRows={5} height={400} />;
}

const cell = (row: number, col: number) => document.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)!;
const text = (row: number, col: number) => cell(row, col).textContent;
const grid = () => screen.getByRole("grid", { name: "Test sheet" });

function paste(data: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  Object.defineProperty(event, "clipboardData", { value: { getData: () => data, setData: () => undefined } });
  act(() => {
    document.dispatchEvent(event);
  });
}

function copy(): string {
  let copied = "";
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: () => "", setData: (_: string, v: string) => (copied = v) } });
  act(() => {
    document.dispatchEvent(event);
  });
  return copied;
}

const row = (id: string, cells: Record<string, string>): SheetRow => ({ id, cells });

describe("SheetGrid", () => {
  it("pastes a block from Excel, matching accounts and skipping calculated columns", () => {
    render(<Harness />);
    fireEvent.mouseDown(cell(0, 0));
    paste("01/09/2026\t6000\t450,000.00\tRent September\n03/09/2026\tBank current\t(1,000)\tBad sign\n31/09/2026\t9999\tabc\t");
    expect(latest).toHaveLength(3);
    expect(latest[0]!.cells).toEqual({ date: "01/09/2026", account: "6000", amount: "450,000.00", memo: "Rent September" });
    expect(text(0, 1)).toBe("6000 — Rent");
    expect(text(0, 2)).toBe("450,000.00");
    expect(text(0, 3)).toBe("900,000.00");
    expect(text(1, 1)).toBe("1010 — Bank current");
    // Money columns refuse negatives unless allowed; the rest of the paste still lands.
    expect(cell(1, 2).getAttribute("aria-invalid")).toBe("true");
    expect(cell(2, 0).getAttribute("title")).toBe("That date does not exist.");
    expect(cell(2, 1).getAttribute("title")).toBe('"9999" was not found.');
    expect(screen.getByText("4 cells need attention")).toBeTruthy();
    expect(screen.getByText("Pasted 3 rows.")).toBeTruthy();
    expect(screen.getByLabelText("Total Amount").textContent).toBe("450,000.00");
  });

  it("fills a selected range when one value is pasted", () => {
    render(<Harness initial={[row("a", {}), row("b", {}), row("c", {})]} />);
    fireEvent.mouseDown(cell(0, 4));
    fireEvent.mouseDown(cell(2, 4), { shiftKey: true });
    paste("Same memo");
    expect(latest.map((r) => r.cells.memo)).toEqual(["Same memo", "Same memo", "Same memo"]);
  });

  it("copies the selection as tab-separated display text", () => {
    render(<Harness initial={[row("a", { date: "2026-09-01", account: "acc-6000", amount: "1250", memo: 'Say "hi"' }), row("b", { amount: "-5" })]} />);
    fireEvent.mouseDown(cell(0, 0));
    fireEvent.mouseDown(cell(1, 4), { shiftKey: true });
    grid().focus();
    expect(copy()).toBe('01/09/2026\t6000 — Rent\t1,250.00\t2,500.00\t"Say ""hi"""\n\t\t-5\t\t');
  });

  it("types over a cell, commits with Enter and moves down like Excel", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(cell(0, 2));
    await user.keyboard("1500{Enter}");
    expect(latest[0]!.cells.amount).toBe("1500");
    expect(text(0, 2)).toBe("1,500.00");
    expect(screen.getByLabelText("Active cell").textContent).toBe("C2");
    await user.keyboard("{ArrowUp}{F2}{Backspace}{Backspace}{Backspace}{Backspace}75.5{Tab}");
    expect(latest[0]!.cells.amount).toBe("75.5");
    expect(screen.getByLabelText("Active cell").textContent).toBe("D1");
    await user.keyboard("{Escape}");
  });

  it("offers matching accounts while typing and stores the choice", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(cell(0, 1));
    await user.keyboard("ren");
    const list = screen.getByRole("listbox", { name: "Account choices" });
    // Codes and names starting with the text come before names that merely contain it.
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["6000 — Rent", "1010 — Bank current"]);
    await user.keyboard("{Enter}");
    expect(latest[0]!.cells.account).toBe("acc-6000");
    expect(text(0, 1)).toBe("6000 — Rent");
  });

  it("cancels an edit with Escape", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[row("a", { memo: "Keep" })]} />);
    await user.click(cell(0, 4));
    await user.keyboard("Changed{Escape}");
    expect(latest[0]!.cells.memo).toBe("Keep");
  });

  it("clears with Delete, fills down with Ctrl+D and undoes with Ctrl+Z", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[row("a", { memo: "First", amount: "10" }), row("b", { memo: "Second" }), row("c", {})]} />);
    await user.click(cell(0, 4));
    await user.keyboard("{Shift>}{ArrowDown}{ArrowDown}{/Shift}{Control>}d{/Control}");
    expect(latest.map((r) => r.cells.memo)).toEqual(["First", "First", "First"]);
    await user.keyboard("{Control>}z{/Control}");
    expect(latest.map((r) => r.cells.memo ?? "")).toEqual(["First", "Second", ""]);
    await user.keyboard("{Control>}y{/Control}");
    expect(latest.map((r) => r.cells.memo)).toEqual(["First", "First", "First"]);
    await user.keyboard("{Delete}");
    expect(latest.map((r) => r.cells.memo)).toEqual(["", "", ""]);
    expect(latest[0]!.cells.amount).toBe("10");
  });

  it("refuses to type into a calculated column", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[row("a", { amount: "10" })]} />);
    await user.click(cell(0, 3));
    await user.keyboard("5");
    expect(screen.queryByLabelText("Edit Doubled 1")).toBeNull();
    expect(screen.getByText("Doubled is calculated.")).toBeTruthy();
    expect(text(0, 3)).toBe("20.00");
  });

  it("shows Count, Sum and Average for a selection of amounts", () => {
    render(<Harness initial={[row("a", { amount: "100" }), row("b", { amount: "(50)" }), row("c", { amount: "25.5" }), row("d", { memo: "x" })]} />);
    fireEvent.mouseDown(cell(0, 2));
    fireEvent.mouseDown(cell(3, 2), { shiftKey: true });
    expect(screen.getByText("Count: 3")).toBeTruthy();
    // (50) is refused (negatives not allowed), so the sum covers valid amounts only.
    expect(screen.getByText("Sum: 125.50")).toBeTruthy();
    expect(screen.getByText("Average: 62.75")).toBeTruthy();
  });

  it("inserts and deletes rows with Ctrl+Plus and Ctrl+Minus", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[row("a", { memo: "One" }), row("b", { memo: "Two" })]} />);
    await user.click(cell(1, 4));
    await user.keyboard("{Control>}={/Control}");
    expect(latest.map((r) => r.cells.memo ?? "")).toEqual(["One", "", "Two"]);
    await user.keyboard("{Control>}-{/Control}");
    expect(latest.map((r) => r.cells.memo ?? "")).toEqual(["One", "Two"]);
  });

  it("is selectable and copyable but not editable when read-only", async () => {
    const user = userEvent.setup();
    render(<Harness readOnly initial={[row("a", { memo: "Locked" })]} />);
    await user.click(cell(0, 4));
    await user.keyboard("x{Delete}");
    paste("pasted");
    expect(latest[0]!.cells.memo).toBe("Locked");
    grid().focus();
    expect(copy()).toBe("Locked");
  });
});
