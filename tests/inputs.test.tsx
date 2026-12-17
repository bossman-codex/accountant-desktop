import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DateInput } from "../src/renderer/ui/DateInput";
import {
  DecimalInput,
  type DecimalValue,
} from "../src/renderer/ui/DecimalInput";
import { Field } from "../src/renderer/ui/Field";
import { MoneyInput, type MoneyValue } from "../src/renderer/ui/MoneyInput";
import { SearchInput } from "../src/renderer/ui/SearchInput";
import { TextInput } from "../src/renderer/ui/TextInput";

function MoneyHarness(props: {
  allowNegative?: boolean;
  allowZero?: boolean;
  onValue?: (v: MoneyValue) => void;
}) {
  const [value, setValue] = useState<MoneyValue>({
    text: "",
    value: null,
    error: null,
  });
  return (
    <>
      <MoneyInput
        label="Amount"
        currency="XTS"
        value={value.text}
        onChange={(next) => {
          setValue(next);
          props.onValue?.(next);
        }}
        allowNegative={props.allowNegative}
        allowZero={props.allowZero}
        help="Two decimal places."
      />
      <div data-testid="contract">{JSON.stringify(value)}</div>
    </>
  );
}

const contract = () =>
  JSON.parse(screen.getByTestId("contract").textContent ?? "{}") as MoneyValue;

describe("MoneyInput", () => {
  it("keeps exact decimal text and pads on blur", async () => {
    const user = userEvent.setup();
    render(<MoneyHarness />);
    const input = screen.getByLabelText("Amount");
    await user.type(input, "1000000.99");
    expect(contract()).toEqual({
      text: "1000000.99",
      value: "1000000.99",
      error: null,
    });
    await user.clear(input);
    await user.type(input, "0.1");
    expect(contract()).toEqual({ text: "0.1", value: "0.10", error: null });
    await user.tab();
    expect(contract()).toEqual({ text: "0.10", value: "0.10", error: null });
    expect((input as HTMLInputElement).value).toBe("0.10");
    expect(input.getAttribute("inputmode")).toBe("decimal");
  });

  it("rejects exponential notation and shows the error after blur", async () => {
    const user = userEvent.setup();
    render(<MoneyHarness />);
    const input = screen.getByLabelText("Amount");
    await user.type(input, "1e5");
    expect(contract().value).toBeNull();
    expect(screen.queryByText("Enter a valid decimal value.")).toBeNull();
    await user.tab();
    expect(screen.getByText("Enter a valid decimal value.")).toBeTruthy();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain(
      input.id + "-error",
    );
  });

  it("refuses negatives unless allowed and zero when forbidden", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<MoneyHarness />);
    await user.type(screen.getByLabelText("Amount"), "-5");
    expect(contract().error).toBe("Enter a value that is not negative.");
    unmount();
    render(<MoneyHarness allowNegative allowZero={false} />);
    const input = screen.getByLabelText("Amount");
    await user.type(input, "-5");
    expect(contract()).toEqual({ text: "-5", value: "-5.00", error: null });
    await user.clear(input);
    await user.type(input, "0");
    expect(contract().error).toBe("Enter a value other than zero.");
  });

  it("shows help text associated with the control", () => {
    render(<MoneyHarness />);
    const input = screen.getByLabelText("Amount");
    expect(screen.getByText("Two decimal places.").id).toBe(input.id + "-help");
    expect(input.getAttribute("aria-describedby")).toBe(input.id + "-help");
  });
});

describe("DecimalInput", () => {
  it("enforces scale for non-money values", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: DecimalValue) => void>();
    function Harness() {
      const [text, setText] = useState("");
      return (
        <DecimalInput
          label="Quantity"
          value={text}
          onChange={(next) => {
            setText(next.text);
            onChange(next);
          }}
          scale={4}
          allowZero={false}
        />
      );
    }
    render(<Harness />);
    await user.type(screen.getByLabelText("Quantity"), "2.12345");
    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({
      text: "2.12345",
      value: null,
      error: "Use at most 4 decimal places.",
    });
  });
});

describe("DateInput", () => {
  it("emits calendar dates as YYYY-MM-DD strings", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: string) => void>();
    render(<DateInput label="Date" value="" onChange={onChange} required />);
    const input = screen.getByLabelText(/Date/) as HTMLInputElement;
    expect(input.type).toBe("date");
    expect(input.getAttribute("aria-required")).toBe("true");
    await user.type(input, "2026-09-15");
    expect(onChange).toHaveBeenLastCalledWith("2026-09-15");
  });
});

describe("Field", () => {
  it("wires aria-invalid and aria-describedby for errors and help", () => {
    render(
      <Field
        id="f1"
        label="Reference"
        required
        error="Enter a reference."
        help="Unique code."
      >
        {(control) => <input {...control} />}
      </Field>,
    );
    const input = screen.getByLabelText(/Reference/);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("f1-error f1-help");
    expect(screen.getByText("Enter a reference.").id).toBe("f1-error");
  });
});

describe("TextInput and SearchInput", () => {
  it("TextInput reports typed text", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(v: string) => void>();
    render(<TextInput label="Name" value="" onChange={onChange} />);
    await user.type(screen.getByLabelText("Name"), "A");
    expect(onChange).toHaveBeenCalledWith("A");
  });

  it("SearchInput types, clears with the button and with Escape", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [value, setValue] = useState("");
      return (
        <SearchInput label="Search records" value={value} onChange={setValue} />
      );
    }
    render(<Harness />);
    const input = screen.getByLabelText("Search records") as HTMLInputElement;
    await user.type(input, "demo");
    expect(input.value).toBe("demo");
    await user.click(
      screen.getByRole("button", { name: "Clear search records" }),
    );
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    await user.type(input, "x");
    await user.keyboard("{Escape}");
    expect(input.value).toBe("");
    expect(
      screen.queryByRole("button", { name: "Clear search records" }),
    ).toBeNull();
  });
});
