import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  EntityPicker,
  type EntityOption,
} from "../src/renderer/ui/EntityPicker";

const options: EntityOption[] = [
  { id: "a7e4-uuid", label: "4000 — Sales Revenue", secondary: "Revenue" },
  { id: "91c0-uuid", label: "4010 — Service Revenue", secondary: "Revenue" },
  { id: "d58e-uuid", label: "5000 — Cost of Sales", secondary: "Expense" },
  {
    id: "off-uuid",
    label: "9999 — Archived",
    secondary: "Disabled",
    disabled: true,
  },
];

function Harness(props: {
  initial?: string | null;
  onChange?: (id: string | null) => void;
  loading?: boolean;
  disabled?: boolean;
  emptyAction?: (q: string) => void;
}) {
  const [value, setValue] = useState<string | null>(props.initial ?? null);
  return (
    <>
      <EntityPicker
        label="Account"
        value={value}
        options={options}
        loading={props.loading}
        disabled={props.disabled}
        onChange={(id) => {
          setValue(id);
          props.onChange?.(id);
        }}
        placeholder="Search accounts"
        emptyState="No accounts match"
        emptyAction={
          props.emptyAction
            ? { label: "Add option", onSelect: props.emptyAction }
            : undefined
        }
      />
      <button type="button">After</button>
      <div data-testid="value">{JSON.stringify(value)}</div>
    </>
  );
}

const input = () =>
  screen.getByRole("combobox", { name: "Account" }) as HTMLInputElement;
const value = () =>
  JSON.parse(screen.getByTestId("value").textContent ?? "null") as
    string | null;

describe("EntityPicker", () => {
  it("shows the display label, never the internal id", () => {
    render(<Harness initial="a7e4-uuid" />);
    expect(input().value).toBe("4000 — Sales Revenue");
    expect(input().closest(".field")?.textContent).not.toContain("a7e4-uuid");
    expect(screen.getByTestId("value").textContent).toBe('"a7e4-uuid"');
  });

  it("filters by label and secondary text and selects with Enter", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.type(input(), "serv");
    const list = screen.getByRole("listbox", { name: "Account" });
    expect(
      within(list)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["4010 — Service RevenueRevenue"]);
    expect(input().getAttribute("aria-expanded")).toBe("true");
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("91c0-uuid");
    expect(value()).toBe("91c0-uuid");
    expect(input().value).toBe("4010 — Service Revenue");
    expect(input().getAttribute("aria-expanded")).toBe("false");
    await user.clear(input());
    await user.type(input(), "expense");
    expect(
      within(screen.getByRole("listbox")).getAllByRole("option"),
    ).toHaveLength(1);
  });

  it("navigates with Arrow keys, skips disabled options and tracks aria-activedescendant", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    input().focus();
    await user.keyboard("{ArrowDown}");
    let list = screen.getByRole("listbox");
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(input().getAttribute("aria-activedescendant")).toBe(
      within(list).getAllByRole("option")[0]!.id,
    );
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    list = screen.getByRole("listbox");
    // Third option is the last enabled one; the disabled fourth is skipped.
    expect(input().getAttribute("aria-activedescendant")).toBe(
      within(list).getAllByRole("option")[2]!.id,
    );
    await user.keyboard("{ArrowUp}{Enter}");
    expect(value()).toBe("91c0-uuid");
  });

  it("Escape closes the list and restores the selected label", async () => {
    const user = userEvent.setup();
    render(<Harness initial="a7e4-uuid" />);
    await user.clear(input());
    await user.type(input(), "zzz");
    expect(screen.getByText("No accounts match")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(input().value).toBe("4000 — Sales Revenue");
    expect(value()).toBe("a7e4-uuid");
  });

  it("Tab commits the highlighted match and moves focus on; deleting the text clears", async () => {
    const user = userEvent.setup();
    render(<Harness initial="a7e4-uuid" />);
    await user.clear(input());
    await user.type(input(), "cost");
    await user.tab();
    expect(value()).toBe("d58e-uuid");
    expect(document.activeElement?.textContent).toBe("After");
    await user.click(input());
    await user.clear(input());
    await user.tab();
    expect(value()).toBeNull();
    expect(input().value).toBe("");
  });

  it("shows loading and an empty-state action", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness loading />);
    await user.click(input());
    expect(screen.getByRole("status").textContent).toBe("Loading…");
    unmount();
    const onEmpty = vi.fn();
    render(<Harness emptyAction={onEmpty} />);
    await user.type(input(), "nothing here");
    expect(screen.getByText("No accounts match")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add option" }));
    expect(onEmpty).toHaveBeenCalledWith("nothing here");
  });

  it("opens from anywhere inside the control, including the chevron", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const control = input().closest(".input") as HTMLElement;
    const chevron = control.querySelector(".input__chevron") as HTMLElement;
    expect(chevron).toBeTruthy();

    // The chevron is decorative, so a click there lands on the control itself.
    // Before this was a trigger, clicking the arrow did nothing at all.
    await user.click(chevron);
    expect(await screen.findByRole("listbox")).toBeTruthy();
    expect(input().getAttribute("aria-expanded")).toBe("true");
    // Focus follows, so typing continues to filter and the keyboard still works.
    expect(document.activeElement).toBe(input());

    // Clicking it again closes, as a single trigger should.
    await user.click(chevron);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

    // Padding to the right of the text, inside the border, opens it too.
    await user.click(control);
    expect(await screen.findByRole("listbox")).toBeTruthy();
  });

  it("stays shut when it is disabled, wherever it is clicked", async () => {
    const user = userEvent.setup();
    render(<Harness disabled />);
    const control = input().closest(".input") as HTMLElement;
    await user.click(control.querySelector(".input__chevron") as HTMLElement);
    await user.click(control);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("clearing the selection does not also open the list", async () => {
    const user = userEvent.setup();
    render(<Harness initial="a7e4-uuid" />);
    await user.click(screen.getByRole("button", { name: /Clear Account/ }));
    expect(value()).toBeNull();
    // The clear button does its own work; the trigger must not fight it.
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("exposes error and disabled states", () => {
    render(
      <>
        <EntityPicker
          label="Required"
          value={null}
          options={options}
          onChange={() => undefined}
          required
          error="Choose an account."
        />
        <EntityPicker
          label="Off"
          value="a7e4-uuid"
          options={options}
          onChange={() => undefined}
          disabled
        />
      </>,
    );
    const required = screen.getByRole("combobox", { name: /Required/ });
    expect(required.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Choose an account.").id).toBe(
      required.id + "-error",
    );
    expect(
      (screen.getByRole("combobox", { name: "Off" }) as HTMLInputElement)
        .disabled,
    ).toBe(true);
  });
});
