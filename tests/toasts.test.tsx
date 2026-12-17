import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Button } from "../src/renderer/components/Button";
import { ToastProvider, useToasts } from "../src/renderer/ui/Toasts";

function Harness() {
  const toasts = useToasts();
  return (
    <>
      <Button
        onClick={() =>
          toasts.confirm("Invoice issued", "INV-00001 is now in the books.")
        }
      >
        Issue
      </Button>
      <Button onClick={() => toasts.note("Draft voided")}>Void</Button>
    </>
  );
}

/** A component used outside the provider must keep working, silently. */
function Unwrapped() {
  const toasts = useToasts();
  return <Button onClick={() => toasts.confirm("Saved")}>Save</Button>;
}

describe("Toasts", () => {
  it("confirms a completed action, with its detail, and can be dismissed", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    expect(screen.queryByText("Invoice issued")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Issue" }));
    expect(await screen.findByText("Invoice issued")).toBeTruthy();
    expect(screen.getByText("INV-00001 is now in the books.")).toBeTruthy();

    // Announced politely: a confirmation must not interrupt a screen reader.
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() =>
      expect(screen.queryByText("Invoice issued")).toBeNull(),
    );
  });

  it("keeps at most three confirmations, newest last", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    for (let index = 0; index < 5; index += 1)
      await user.click(screen.getByRole("button", { name: "Void" }));
    // A stack that grows without bound is noise, not feedback.
    await waitFor(() =>
      expect(screen.getAllByText("Draft voided")).toHaveLength(3),
    );
  });

  it("does nothing, rather than throwing, outside a provider", async () => {
    const user = userEvent.setup();
    render(<Unwrapped />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    // A missing confirmation must never break the workflow that produced it.
    expect(screen.queryByRole("status")).toBeNull();
  });
});
