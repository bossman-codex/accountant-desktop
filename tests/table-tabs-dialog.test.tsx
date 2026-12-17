import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmationDialog } from "../src/renderer/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "../src/renderer/ui/DataTable";
import { RecordHeader } from "../src/renderer/ui/RecordHeader";
import { RecordToolbar } from "../src/renderer/ui/RecordToolbar";
import { TabPanel, Tabs } from "../src/renderer/ui/Tabs";

interface Row {
  id: string;
  code: string;
  value: string;
}

const rows: Row[] = [
  { id: "r1", code: "DEMO-001", value: "100.00" },
  { id: "r2", code: "DEMO-002", value: "250.00" },
  { id: "r3", code: "DEMO-003", value: "75.00" },
];

const columns: DataTableColumn<Row>[] = [
  { key: "code", header: "Code", value: (row) => row.code, sortable: true },
  {
    key: "value",
    header: "Value",
    value: (row) => row.value,
    numeric: true,
    sortable: true,
  },
];

function TableHarness(props: {
  onActivate?: (key: string) => void;
  loading?: boolean;
  empty?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <DataTable
      label="Demo rows"
      columns={columns}
      rows={props.empty ? [] : rows}
      rowKey={(row) => row.id}
      selectedKey={selected}
      onSelect={setSelected}
      onActivate={props.onActivate}
      loading={props.loading}
    />
  );
}

describe("DataTable", () => {
  it("renders headers and rows with numeric columns right-aligned", () => {
    render(<TableHarness />);
    const table = screen.getByRole("grid", { name: "Demo rows" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Code", "Value"]);
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    const numeric = within(table)
      .getAllByRole("gridcell")
      .filter((c) => c.textContent === "250.00")[0];
    expect(numeric?.className).toContain("table__cell--right");
  });

  it("selects on click and moves the selection with Arrow keys, activating on Enter", async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    render(<TableHarness onActivate={onActivate} />);
    const bodyRows = () => screen.getAllByRole("row").slice(1);
    await user.click(screen.getByText("DEMO-001"));
    expect(bodyRows()[0]?.getAttribute("aria-selected")).toBe("true");
    bodyRows()[0]?.focus();
    await user.keyboard("{ArrowDown}");
    expect(bodyRows()[1]?.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(bodyRows()[1]);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(bodyRows()[2]?.getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{ArrowUp}");
    expect(bodyRows()[1]?.getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{Enter}");
    expect(onActivate).toHaveBeenCalledWith("r2", rows[1]);
    await user.dblClick(screen.getByText("DEMO-003"));
    expect(onActivate).toHaveBeenLastCalledWith("r3", rows[2]);
  });

  it("opens a record on a single click, and never when a row's own control is clicked", async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    const onTick = vi.fn();
    const withControl: DataTableColumn<Row>[] = [
      {
        key: "tick",
        header: "",
        render: (row) => (
          <input
            type="checkbox"
            aria-label={`Select ${row.code}`}
            onChange={() => onTick(row.id)}
          />
        ),
      },
      ...columns,
    ];
    render(
      <DataTable
        label="Demo rows"
        columns={withControl}
        rows={rows}
        rowKey={(row) => row.id}
        onActivate={onActivate}
      />,
    );
    // One click is enough: the user never has to discover double-click.
    await user.click(screen.getByText("DEMO-001"));
    expect(onActivate).toHaveBeenCalledWith("r1", rows[0]);

    // A tick box inside the row acts on its own and does not open the record.
    onActivate.mockClear();
    await user.click(screen.getByRole("checkbox", { name: "Select DEMO-002" }));
    expect(onTick).toHaveBeenCalledWith("r2");
    expect(onActivate).not.toHaveBeenCalled();

    // The affordance matches the behaviour.
    expect(screen.getAllByRole("row")[1]?.className).toContain(
      "table__row--openable",
    );
  });

  it("does not claim to be openable when it is a selection-only list", async () => {
    const user = userEvent.setup();
    render(<TableHarness />);
    const row = screen.getAllByRole("row")[1]!;
    expect(row.className).not.toContain("table__row--openable");
    await user.click(screen.getByText("DEMO-001"));
    expect(row.getAttribute("aria-selected")).toBe("true");
  });

  it("sorts by clicking a header", async () => {
    const user = userEvent.setup();
    render(<TableHarness />);
    await user.click(screen.getByRole("button", { name: "Value" }));
    const cells = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent);
    expect(cells()).toEqual([
      "DEMO-00375.00",
      "DEMO-001100.00",
      "DEMO-002250.00",
    ]);
    expect(
      screen.getAllByRole("columnheader")[1]?.getAttribute("aria-sort"),
    ).toBe("ascending");
    await user.click(screen.getByRole("button", { name: "Value" }));
    expect(cells()[0]).toBe("DEMO-002250.00");
  });

  it("shows loading and empty states", () => {
    const { unmount } = render(<TableHarness loading empty />);
    expect(screen.getByRole("status").textContent).toContain("Loading…");
    expect(screen.getByRole("grid").getAttribute("aria-busy")).toBe("true");
    unmount();
    render(<TableHarness empty />);
    expect(screen.getByText("Nothing to show")).toBeTruthy();
  });
});

describe("Tabs", () => {
  function Harness() {
    const [tab, setTab] = useState("general");
    const tabs = [
      { id: "general", label: "General" },
      { id: "related", label: "Related", count: 2 },
      { id: "activity", label: "Activity" },
    ];
    return (
      <>
        <Tabs
          tabs={tabs}
          value={tab}
          onChange={setTab}
          label="Sections"
          idPrefix="t"
        />
        <TabPanel id="general" active={tab === "general"} idPrefix="t">
          General content
        </TabPanel>
        <TabPanel id="related" active={tab === "related"} idPrefix="t">
          Related content
        </TabPanel>
        <TabPanel id="activity" active={tab === "activity"} idPrefix="t">
          Activity content
        </TabPanel>
      </>
    );
  }

  it("marks the active tab and switches with clicks and arrow keys", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const general = screen.getByRole("tab", { name: "General" });
    expect(general.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toBe("General content");
    await user.click(screen.getByRole("tab", { name: "Related2" }));
    expect(screen.getByRole("tabpanel").textContent).toBe("Related content");
    screen.getByRole("tab", { name: "Related2" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tabpanel").textContent).toBe("Activity content");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Activity" }),
    );
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tabpanel").textContent).toBe("General content");
    await user.keyboard("{End}");
    expect(screen.getByRole("tabpanel").textContent).toBe("Activity content");
    expect(
      screen.getByRole("tab", { name: "General" }).getAttribute("tabindex"),
    ).toBe("-1");
  });
});

describe("ConfirmationDialog", () => {
  function Harness(props: { destructive?: boolean }) {
    const [open, setOpen] = useState(false);
    const [outcome, setOutcome] = useState("none");
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <output data-testid="outcome">{outcome}</output>
        <ConfirmationDialog
          open={open}
          title="Apply change?"
          description="This is a demo."
          confirmLabel="Apply"
          destructive={props.destructive}
          onConfirm={() => {
            setOutcome("confirmed");
            setOpen(false);
          }}
          onCancel={() => {
            setOutcome("cancelled");
            setOpen(false);
          }}
        />
      </>
    );
  }

  it("opens with focus inside, traps Tab, confirms, and restores focus", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Apply change?" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Apply");
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Cancel");
    await user.tab();
    expect(document.activeElement?.textContent).toBe("Apply");
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("outcome").textContent).toBe("confirmed");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("cancels with Escape and focuses Cancel first for destructive dialogs", async () => {
    const user = userEvent.setup();
    render(<Harness destructive />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(document.activeElement?.textContent).toBe("Cancel");
    // The confirming action carries the danger treatment, so a destructive
    // choice does not look like an ordinary one. Asserted by the colour it
    // resolves to rather than by a class name, which is styling detail.
    expect(screen.getByRole("button", { name: "Apply" }).className).toContain(
      "bg-danger",
    );
    await user.keyboard("{Escape}");
    expect(screen.getByTestId("outcome").textContent).toBe("cancelled");
    expect(document.activeElement?.textContent).toBe("Open");
  });
});

describe("RecordHeader and RecordToolbar", () => {
  it("renders title, status, back and actions including an overflow menu", async () => {
    const user = userEvent.setup();
    const back = vi.fn();
    const primary = vi.fn();
    const overflow = vi.fn();
    render(
      <RecordHeader
        title="DEMO-001"
        subtitle="Example Party"
        status={<span>Draft</span>}
        back={{ label: "Demo records", onSelect: back }}
        actions={
          <RecordToolbar
            primary={{ id: "apply", label: "Apply", onSelect: primary }}
            secondary={[
              { id: "discard", label: "Discard", onSelect: () => undefined },
            ]}
            destructive={{
              id: "remove",
              label: "Remove",
              onSelect: () => undefined,
            }}
            overflow={[{ id: "dup", label: "Duplicate", onSelect: overflow }]}
          />
        }
      />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "DEMO-001" }),
    ).toBeTruthy();
    expect(screen.getByText("Example Party")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Demo records" }));
    expect(back).toHaveBeenCalled();
    const toolbar = screen.getByRole("toolbar", { name: "Record actions" });
    expect(
      within(toolbar)
        .getAllByRole("button")
        .map((b) => b.textContent || b.getAttribute("aria-label")),
    ).toEqual(["Discard", "Remove", "More actions", "Apply"]);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    const item = screen.getByRole("menuitem", { name: "Duplicate" });
    expect(document.activeElement).toBe(item);
    await user.keyboard("{Enter}");
    expect(overflow).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(primary).toHaveBeenCalled();
  });
});
