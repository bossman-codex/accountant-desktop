import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { EntityOption } from "../src/renderer/ui/EntityPicker";
import { newGridRow, TransactionGrid } from "../src/renderer/ui/grid/TransactionGrid";
import type { GridColumn, GridRow } from "../src/renderer/ui/grid/types";

type Line = {
  description: string;
  account: string | null;
  quantity: string;
  rate: string;
  option: string | null;
  amount: string;
};

const accounts: EntityOption[] = [
  { id: "acct-a7e4", label: "4000 — Demo Revenue", secondary: "Group A" },
  { id: "acct-91c0", label: "4010 — Demo Services", secondary: "Group A" },
];

const columns: GridColumn<Line>[] = [
  { kind: "text", key: "description", header: "Description", required: true },
  { kind: "entity", key: "account", header: "Account", required: true, options: accounts },
  { kind: "decimal", key: "quantity", header: "Qty", scale: 4, allowZero: false },
  { kind: "money", key: "rate", header: "Rate", currency: "XTS" },
  { kind: "select", key: "option", header: "Option", options: [{ value: "none", label: "None" }, { value: "a", label: "Option A" }] },
  { kind: "display", key: "amount", header: "Amount", numeric: true },
];

const blank = (): Line => ({ description: "", account: null, quantity: "1", rate: "", option: "none", amount: "" });

function Harness(props: { initial?: GridRow<Line>[] }) {
  const [rows, setRows] = useState<GridRow<Line>[]>(
    props.initial ?? [
      { key: "row-seed-1", values: { ...blank(), description: "Demo service", account: "acct-a7e4", rate: "50.00", amount: "100.00" } },
    ],
  );
  return (
    <>
      <button type="button">Before</button>
      <TransactionGrid<Line> label="Demo lines" columns={columns} rows={rows} onChange={setRows} createRow={blank} />
      <button type="button">After</button>
      <div data-testid="rows">{JSON.stringify(rows)}</div>
    </>
  );
}

const rowsState = () => JSON.parse(screen.getByTestId("rows").textContent ?? "[]") as GridRow<Line>[];
const cell = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const activeLabel = () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent;

describe("TransactionGrid", () => {
  it("renders the initial row with labelled cells of each kind", () => {
    render(<Harness />);
    const grid = screen.getByRole("table", { name: "Demo lines" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Row#",
      "Description*",
      "Account*",
      "Qty",
      "Rate (XTS)",
      "Option",
      "Amount",
      "Remove",
    ]);
    expect(cell("Description, row 1").value).toBe("Demo service");
    expect((screen.getByRole("combobox", { name: "Account, row 1" }) as HTMLInputElement).value).toBe("4000 — Demo Revenue");
    expect(cell("Qty, row 1").value).toBe("1");
    expect(cell("Rate, row 1").value).toBe("50.00");
    expect((screen.getByRole("combobox", { name: "Option, row 1" }) as HTMLSelectElement).value).toBe("none");
    expect(within(grid).getByText("100.00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove row 1" })).toBeTruthy();
    expect(grid.textContent).not.toContain("acct-a7e4");
  });

  it("adds a row with a stable local key and focuses its first cell", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Add row" }));
    const rows = rowsState();
    expect(rows).toHaveLength(2);
    expect(rows[1]?.key).toMatch(/^row-\d+-[a-z0-9]+$/);
    expect(rows[1]?.values).toEqual(blank());
    expect(activeLabel()).toBe("Description, row 2");
    await user.type(cell("Description, row 2"), "Second");
    expect(rowsState()[1]?.key).toBe(rows[1]?.key);
    expect(rowsState()[1]?.values.description).toBe("Second");
  });

  it("removes a row and replaces the last row with a blank one", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Add row" }));
    await user.click(screen.getByRole("button", { name: "Remove row 1" }));
    expect(rowsState()).toHaveLength(1);
    expect(rowsState()[0]?.values.description).toBe("");
    expect(activeLabel()).toBe("Description, row 1");
    const onlyKey = rowsState()[0]?.key;
    await user.click(screen.getByRole("button", { name: "Remove row 1" }));
    expect(rowsState()).toHaveLength(1);
    expect(rowsState()[0]?.key).not.toBe(onlyKey);
  });

  it("Tab walks every control in row order and leaves the grid", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    cell("Description, row 1").focus();
    const order: string[] = [];
    for (let i = 0; i < 7; i++) {
      await user.tab();
      order.push(activeLabel() ?? "");
    }
    expect(order).toEqual(["Account, row 1", "Qty, row 1", "Rate, row 1", "Option, row 1", "Remove row 1", "Add row", "After"]);
  });

  it("Enter moves to the next editable cell, then the next row, then adds a row", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    cell("Description, row 1").focus();
    await user.keyboard("{Enter}");
    expect(activeLabel()).toBe("Account, row 1");
    await user.keyboard("{Enter}");
    expect(activeLabel()).toBe("Qty, row 1");
    await user.keyboard("{Enter}{Enter}");
    expect(activeLabel()).toBe("Option, row 1");
    await user.keyboard("{Enter}");
    expect(rowsState()).toHaveLength(2);
    expect(activeLabel()).toBe("Description, row 2");
    await user.keyboard("{Enter}");
    expect(activeLabel()).toBe("Account, row 2");
  });

  it("Enter inside an open picker selects the option instead of moving", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const picker = screen.getByRole("combobox", { name: "Account, row 1" }) as HTMLInputElement;
    await user.clear(picker);
    await user.type(picker, "services");
    await user.keyboard("{Enter}");
    expect(rowsState()[0]?.values.account).toBe("acct-91c0");
    expect(activeLabel()).toBe("Account, row 1");
    await user.keyboard("{Enter}");
    expect(activeLabel()).toBe("Qty, row 1");
  });

  it("validates decimals per cell and shows caller-supplied errors", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={[
          { key: "r1", values: blank(), errors: { description: "Required.", rate: "Invalid decimal value." }, rowError: "Row needs attention." },
        ]}
      />,
    );
    const description = cell("Description, row 1");
    expect(description.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Required.")).toBeTruthy();
    expect(screen.getByText("Invalid decimal value.")).toBeTruthy();
    expect(screen.getByText("Row needs attention.")).toBeTruthy();
    const qty = cell("Qty, row 1");
    await user.clear(qty);
    await user.type(qty, "0");
    await user.tab();
    expect(screen.getByText("Enter a value other than zero.")).toBeTruthy();
    expect(qty.getAttribute("aria-invalid")).toBe("true");
  });

  it("marks required cells after they are left empty", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[newGridRow(blank())]} />);
    cell("Description, row 1").focus();
    await user.tab();
    expect(screen.getByText("Required.")).toBeTruthy();
    expect(cell("Description, row 1").getAttribute("aria-invalid")).toBe("true");
  });
});
