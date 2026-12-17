import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  FormActions,
  FormPage,
  FormRow,
  FormSection,
  TotalsPanel,
} from "../src/renderer/ui/form/FormLayout";
import {
  LineItemForm,
  LineItemTable,
  type LineItemColumn,
} from "../src/renderer/ui/form/LineItems";
import {
  useDecimalField,
  useSubmitGuard,
  useUnsavedGuard,
} from "../src/renderer/ui/form/hooks";
import { Button } from "../src/renderer/components/Button";
import { MoneyInput } from "../src/renderer/ui/MoneyInput";
import { TextInput } from "../src/renderer/ui/TextInput";

interface Line {
  key: string;
  description: string;
  amount: string;
}

const COLUMNS: LineItemColumn<Line>[] = [
  {
    key: "description",
    header: "Description",
    render: (line) => line.description,
  },
  {
    key: "amount",
    header: "Amount",
    numeric: true,
    render: (line) => line.amount,
  },
];

/**
 * A miniature of the approved entry form: record fields, a line-item form
 * that adds one line at a time, and the review table beneath it.
 */
function Harness({
  onSave = vi.fn(),
}: {
  onSave?: (lines: Line[]) => Promise<void> | void;
}) {
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const amount = useDecimalField();
  const [lineError, setLineError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useSubmitGuard();
  const guard = useUnsavedGuard(lines.length > 0 || reference !== "");

  const reset = () => {
    setEditingKey(null);
    setDescription("");
    amount.reset();
    setLineError(null);
  };

  return (
    <FormPage
      title="Demo entry"
      back={{
        label: "Back",
        onSelect: () => guard.request(() => setReference("left")),
      }}
      notice={error ? <p role="alert">{error}</p> : null}
      actions={
        <FormActions aside={<span>{lines.length} lines</span>}>
          <Button
            type="button"
            variant="secondary"
            onClick={() => guard.request(() => setReference(""))}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={pending}
            onClick={() => {
              if (!lines.length) return setError("Add at least one line.");
              run(async () => {
                await onSave(lines);
              });
            }}
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </FormActions>
      }
    >
      <FormSection title="Details">
        <FormRow columns={2}>
          <TextInput
            label="Reference"
            value={reference}
            onChange={setReference}
          />
        </FormRow>
      </FormSection>
      <FormSection title="Lines">
        <LineItemForm
          title="Add item"
          editing={editingKey !== null}
          onSubmit={() => {
            if (description.trim() === "")
              return setLineError("Describe the line.");
            if (!amount.value) return setLineError("Enter an amount.");
            const line = {
              key: editingKey ?? `line-${lines.length + 1}-${description}`,
              description: description.trim(),
              amount: amount.value,
            };
            setLines((current) =>
              editingKey
                ? current.map((l) => (l.key === editingKey ? line : l))
                : [...current, line],
            );
            reset();
          }}
          onCancelEdit={reset}
          error={lineError}
        >
          <FormRow columns={2}>
            <TextInput
              label="Description"
              value={description}
              onChange={setDescription}
            />
            <MoneyInput
              label="Amount"
              value={amount.text}
              onChange={amount.onChange}
              error={amount.error}
            />
          </FormRow>
        </LineItemForm>
        <LineItemTable
          label="Demo lines"
          columns={COLUMNS}
          lines={lines}
          lineKey={(line) => line.key}
          editingKey={editingKey}
          onEdit={(line) => {
            setEditingKey(line.key);
            setDescription(line.description);
            amount.set(line.amount);
          }}
          onRemove={(line) => {
            setLines((current) => current.filter((l) => l.key !== line.key));
            if (editingKey === line.key) reset();
          }}
          empty="No lines yet."
        />
        <TotalsPanel
          rows={[{ label: "Lines", value: String(lines.length), strong: true }]}
        />
      </FormSection>
      {guard.dialog}
    </FormPage>
  );
}

const rows = () =>
  within(screen.getByRole("table", { name: "Demo lines" }))
    .getAllByRole("row")
    .slice(1);

describe("form layout", () => {
  it("labels sections, groups fields in rows and keeps actions at the end", () => {
    render(<Harness />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Demo entry" }),
    ).toBeTruthy();
    expect(screen.getByRole("region", { name: "Details" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Lines" })).toBeTruthy();
    // Every control carries a visible label, never a placeholder acting as one.
    const reference = screen.getByLabelText("Reference");
    expect(reference.getAttribute("placeholder")).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("reports a form-level problem without hiding the fields", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe(
      "Add at least one line.",
    );
    expect(screen.getByLabelText("Reference")).toBeTruthy();
  });
});

describe("line items", () => {
  it("adds a line through the form and shows it in the review table", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.getByText("No lines yet.")).toBeTruthy();
    await user.type(screen.getByLabelText("Description"), "Consulting");
    await user.type(screen.getByLabelText("Amount"), "1000");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain("Consulting");
    expect(rows()[0]?.textContent).toContain("1000.00");
    // The line form is cleared and ready for the next line.
    expect(
      (screen.getByLabelText("Description") as HTMLInputElement).value,
    ).toBe("");
  });

  it("refuses an incomplete line with a message beside the action", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByText("Describe the line.")).toBeTruthy();
    await user.type(screen.getByLabelText("Description"), "No amount");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByText("Enter an amount.")).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Demo lines" })).toBeNull();
  });

  it("loads a line back into the form to edit it, and can cancel the edit", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText("Description"), "Hosting");
    await user.type(screen.getByLabelText("Amount"), "250");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    await user.click(within(rows()[0]!).getByRole("button", { name: "Edit" }));
    expect(
      (screen.getByLabelText("Description") as HTMLInputElement).value,
    ).toBe("Hosting");
    expect(screen.getByRole("heading", { name: "Edit add item" })).toBeTruthy();
    await user.clear(screen.getByLabelText("Description"));
    await user.type(screen.getByLabelText("Description"), "Hosting (annual)");
    await user.click(screen.getByRole("button", { name: "Update item" }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain("Hosting (annual)");
    // Cancel edit leaves the stored line untouched.
    await user.click(within(rows()[0]!).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Description"));
    await user.type(screen.getByLabelText("Description"), "Discarded");
    await user.click(screen.getByRole("button", { name: "Cancel edit" }));
    expect(rows()[0]?.textContent).toContain("Hosting (annual)");
    expect(
      (screen.getByLabelText("Description") as HTMLInputElement).value,
    ).toBe("");
  });

  it("removes a line with an explicit row action", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    for (const [description, value] of [
      ["One", "10"],
      ["Two", "20"],
    ]) {
      await user.type(screen.getByLabelText("Description"), description!);
      await user.type(screen.getByLabelText("Amount"), value!);
      await user.click(screen.getByRole("button", { name: "Add item" }));
    }
    expect(rows()).toHaveLength(2);
    await user.click(
      within(rows()[0]!).getByRole("button", { name: "Remove" }),
    );
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain("Two");
  });

  it("adds a line when Enter is pressed inside the line form", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText("Description"), "Keyboard");
    await user.type(screen.getByLabelText("Amount"), "5{Enter}");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain("Keyboard");
  });

  it("keeps line identifiers internal", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText("Description"), "Internal");
    await user.type(screen.getByLabelText("Amount"), "1");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    const table = screen.getByRole("table", { name: "Demo lines" });
    expect(table.textContent).not.toContain("line-1");
    expect(
      within(table).getAllByRole("row")[1]?.textContent?.startsWith("1"),
    ).toBe(true);
  });
});

describe("submission guards", () => {
  it("sends one request however often Save is clicked", async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const save = vi.fn(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    render(<Harness onSave={save} />);
    await user.type(screen.getByLabelText("Description"), "Only once");
    await user.type(screen.getByLabelText("Amount"), "1");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      screen.getByRole("button", { name: "Saving…" }).hasAttribute("disabled"),
    ).toBe(true);
    await user.click(screen.getByRole("button", { name: "Saving…" }));
    expect(save).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeTruthy(),
    );
  });

  it("asks before leaving a form with unsaved entries", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText("Reference"), "REF-1");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Discard your changes?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect((screen.getByLabelText("Reference") as HTMLInputElement).value).toBe(
      "REF-1",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Discard",
      }),
    );
    expect((screen.getByLabelText("Reference") as HTMLInputElement).value).toBe(
      "",
    );
  });

  it("leaves a clean form without asking", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("decimal fields", () => {
  it("keeps money as exact text and reports an invalid entry beside the field", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const amount = screen.getByLabelText("Amount");
    await user.type(amount, "1000000.99");
    await user.type(screen.getByLabelText("Description"), "Exact");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(rows()[0]?.textContent).toContain("1000000.99");
    await user.type(screen.getByLabelText("Amount"), "1e5");
    expect(screen.getByText(/valid decimal/i)).toBeTruthy();
  });
});
