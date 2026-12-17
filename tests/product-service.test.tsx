import { Buffer } from "node:buffer";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Workbook } from "exceljs";
import { describe, expect, it, vi } from "vitest";
import { masterDataApi } from "../src/api/master-data.api";
import type { ApiClient } from "../src/api/client";
import { App } from "../src/renderer/app/App";
import {
  parseProductServiceCreate,
  parseProductServiceImport,
  parseProductServiceList,
  parseProductServiceUpdate,
} from "../src/main/product-service-input";
import { parseProductServiceImportContents } from "../src/main/product-service-import";
import type { Membership } from "../src/shared/identity.types";
import type { ProductService } from "../src/shared/product-service.types";
import {
  MEMBERSHIP_A,
  authenticatedSnapshot,
  fakeIdentity,
  installBridge,
} from "./helpers";

const ORG = "11111111-1111-4111-8111-111111111111";
const ID = "33333333-3333-4333-8333-333333333333";
const item: ProductService = {
  id: ID,
  name: "Website Design",
  type: "service",
  description: "Business website",
  defaultSellingPrice: "250000.0000",
  isActive: true,
};
const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });
const page = (items: ProductService[]) =>
  ok({ items, limit: 50, offset: 0, hasMore: false });

describe("Products & Services desktop boundary", () => {
  it("injects organization scope and uses only the concrete catalogue endpoints", async () => {
    const request = vi.fn((_path: string, parse: (value: unknown) => unknown) =>
      Promise.resolve(parse({ data: item })),
    );
    const api = masterDataApi({ request } as unknown as ApiClient, () => ORG);
    await api.productServices.create({
      name: item.name,
      type: item.type,
      description: item.description,
      defaultSellingPrice: "250000",
    });
    expect(request).toHaveBeenLastCalledWith(
      "/products-services",
      expect.any(Function),
      {
        method: "POST",
        body: {
          organizationId: ORG,
          name: item.name,
          type: item.type,
          description: item.description,
          defaultSellingPrice: "250000",
        },
      },
    );
    await api.productServices.update(ID, { isActive: false });
    expect(request).toHaveBeenLastCalledWith(
      `/products-services/${ID}`,
      expect.any(Function),
      {
        method: "PATCH",
        body: { organizationId: ORG, isActive: false },
      },
    );
    await api.productServices.delete(ID);
    expect(request).toHaveBeenLastCalledWith(
      `/products-services/${ID}`,
      expect.any(Function),
      {
        method: "DELETE",
        body: { organizationId: ORG },
      },
    );
  });

  it("validates renderer arguments and bounds imports before API access", () => {
    expect(
      parseProductServiceList({
        search: " web ",
        type: "service",
        isActive: true,
        limit: 50,
      }),
    ).toEqual({
      ok: true,
      data: { search: "web", type: "service", isActive: true, limit: 50 },
    });
    expect(
      parseProductServiceCreate({
        name: " Fabric ",
        type: "product",
        defaultSellingPrice: "8500.25",
      }),
    ).toMatchObject({
      ok: true,
      data: { name: "Fabric", type: "product", defaultSellingPrice: "8500.25" },
    });
    expect(
      parseProductServiceCreate({
        name: "Bad",
        type: "product",
        defaultSellingPrice: "-1",
      }),
    ).toMatchObject({ ok: false });
    expect(
      parseProductServiceUpdate({
        id: ID,
        changes: { type: "service", isActive: false },
      }),
    ).toEqual({
      ok: true,
      data: { id: ID, changes: { type: "service", isActive: false } },
    });
    expect(
      parseProductServiceImport(
        Array.from({ length: 501 }, () => ({
          name: "x",
          type: "service",
          defaultSellingPrice: "1",
        })),
      ),
    ).toMatchObject({ ok: false });
    expect(
      parseProductServiceImport([
        {
          name: "x",
          type: "service",
          defaultSellingPrice: "1",
          unexpected: "no",
        },
      ]),
    ).toMatchObject({ ok: false });
  });

  it("parses CSV and XLSX as values and rejects formulas in either format", async () => {
    const csv = Buffer.from(
      'Name,Type,Description,Default Selling Price,Status\r\n"Premium Fabric",Product,"Sold, by metre",8500,Active',
    );
    const parsed = await parseProductServiceImportContents(
      ".csv",
      csv,
      "catalogue.csv",
    );
    expect(parsed.rows[0]).toEqual({
      Name: "Premium Fabric",
      Type: "Product",
      Description: "Sold, by metre",
      "Default Selling Price": "8500",
      Status: "Active",
    });
    await expect(
      parseProductServiceImportContents(
        ".csv",
        Buffer.from("Name,Type,Default Selling Price\n=cmd,Service,1"),
        "bad.csv",
      ),
    ).rejects.toThrow("FORMULA_CELL");

    const workbook = new Workbook();
    const sheet = workbook.addWorksheet("Products");
    sheet.addRow(["Name", "Type", "Default Selling Price"]);
    sheet.addRow(["Consulting", "Service", 5000]);
    const bytes = await workbook.xlsx.writeBuffer();
    expect(
      (
        await parseProductServiceImportContents(
          ".xlsx",
          Buffer.from(bytes),
          "catalogue.xlsx",
        )
      ).rows[0]?.Name,
    ).toBe("Consulting");
    sheet.getCell("A2").value = {
      formula: 'CONCAT("Con","sulting")',
      result: "Consulting",
    };
    const formulaBytes = await workbook.xlsx.writeBuffer();
    await expect(
      parseProductServiceImportContents(
        ".xlsx",
        Buffer.from(formulaBytes),
        "formula.xlsx",
      ),
    ).rejects.toThrow("FORMULA_CELL");
  });
});

describe("Products & Services workspace", () => {
  const MANAGER: Membership = {
    ...MEMBERSHIP_A,
    permissions: [
      ...MEMBERSHIP_A.permissions,
      "products_services.view",
      "products_services.manage",
    ],
  };
  const VIEWER: Membership = {
    ...MEMBERSHIP_A,
    permissions: [...MEMBERSHIP_A.permissions, "products_services.view"],
  };

  function mount(
    membership: Membership,
    overrides: Record<string, unknown> = {},
  ) {
    const productServices = {
      list: vi.fn(() => page([item])),
      get: vi.fn(() => ok(item)),
      create: vi.fn((input) => ok({ ...item, ...input })),
      update: vi.fn(({ changes }) => ok({ ...item, ...changes })),
      delete: vi.fn(() => ok({ id: ID })),
      import: vi.fn(() =>
        ok({
          total: 2,
          created: 1,
          skipped: 1,
          failed: 0,
          results: [
            {
              row: 2,
              name: "New Service",
              status: "created",
              message: "Created.",
              productService: item,
            },
            {
              row: 3,
              name: item.name,
              status: "skipped",
              message: "Already exists.",
            },
          ],
        }),
      ),
      chooseImportFile: vi.fn(() =>
        ok({
          fileName: "catalogue.csv",
          headers: [
            "Name",
            "Type",
            "Description",
            "Default Selling Price",
            "Status",
          ],
          rows: [
            {
              Name: "New Service",
              Type: "Service",
              Description: "New",
              "Default Selling Price": "100",
              Status: "Active",
            },
            {
              Name: item.name,
              Type: "Service",
              Description: "Duplicate",
              "Default Selling Price": "250000",
              Status: "Active",
            },
          ],
        }),
      ),
      saveImportTemplate: vi.fn(() =>
        ok({ saved: true, fileName: "products-services-import-template.csv" }),
      ),
      ...overrides,
    };
    const identity = fakeIdentity(
      authenticatedSnapshot({
        memberships: [membership],
        activeOrganizationId: membership.id,
      }),
    );
    installBridge({ productServices } as never, identity);
    window.location.hash = "#/products-services";
    render(<App />);
    return { user: userEvent.setup(), productServices };
  }

  it("lists and opens clickable rows while hiding management from a viewer", async () => {
    const { user } = mount(VIEWER);
    expect(
      await screen.findByRole("heading", { name: "Products & Services" }),
    ).toBeTruthy();
    expect(await screen.findByText("Website Design")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /New Product or Service/ }),
    ).toBeNull();
    await user.click(screen.getByRole("row", { name: /Website Design/ }));
    expect(
      await screen.findByRole("heading", { name: "Website Design" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("creates, edits and deactivates through permission-gated actions", async () => {
    const { user, productServices } = mount(MANAGER);
    await screen.findByText("Website Design");
    await user.click(
      screen.getByRole("button", { name: /New Product or Service/ }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "New product or service",
    });
    await user.type(within(dialog).getByLabelText(/Name/), "Premium Fabric");
    await user.selectOptions(within(dialog).getByLabelText(/Type/), "product");
    await user.type(
      within(dialog).getByLabelText(/Default selling price/),
      "8500",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save Product or Service" }),
    );
    await waitFor(() =>
      expect(productServices.create).toHaveBeenCalledWith({
        name: "Premium Fabric",
        type: "product",
        description: null,
        defaultSellingPrice: "8500",
        isActive: true,
      }),
    );

    window.location.hash = `#/products-services/${ID}`;
    await screen.findByRole("heading", { name: "Website Design" });
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    await waitFor(() =>
      expect(productServices.update).toHaveBeenCalledWith({
        id: ID,
        changes: { isActive: false },
      }),
    );
  });

  it("requires destructive confirmation before deleting an unused item", async () => {
    const { user, productServices } = mount(MANAGER);
    await screen.findByText("Website Design");
    window.location.hash = `#/products-services/${ID}`;
    await screen.findByRole("heading", { name: "Website Design" });

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const first = await screen.findByRole("dialog", {
      name: "Delete “Website Design”?",
    });
    expect(
      within(first).getByText(
        "This will permanently remove this product or service.",
      ),
    ).toBeTruthy();
    await user.click(within(first).getByRole("button", { name: "Cancel" }));
    expect(productServices.delete).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const confirmation = await screen.findByRole("dialog", {
      name: "Delete “Website Design”?",
    });
    await user.click(
      within(confirmation).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() =>
      expect(productServices.delete).toHaveBeenCalledWith(ID),
    );
    expect(
      await screen.findByRole("heading", { name: "Products & Services" }),
    ).toBeTruthy();
  });

  it("shows the domain refusal and a deactivation action for a used item", async () => {
    const deleteError = {
      code: "PRODUCT_SERVICE_IN_USE",
      message:
        "Website Design cannot be deleted because it has been used on existing invoices. Deactivate it instead.",
      status: 409,
      kind: "http" as const,
      isNetworkError: false,
    };
    const { user, productServices } = mount(MANAGER, {
      delete: vi.fn(() =>
        Promise.resolve({ ok: false as const, error: deleteError }),
      ),
    });
    await screen.findByText("Website Design");
    window.location.hash = `#/products-services/${ID}`;
    await screen.findByRole("heading", { name: "Website Design" });
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const confirmation = await screen.findByRole("dialog", {
      name: "Delete “Website Design”?",
    });
    await user.click(
      within(confirmation).getByRole("button", { name: "Delete" }),
    );
    expect(await screen.findByText(deleteError.message)).toBeTruthy();
    await user.click(
      screen.getAllByRole("button", { name: "Deactivate" }).at(-1)!,
    );
    await waitFor(() =>
      expect(productServices.update).toHaveBeenCalledWith({
        id: ID,
        changes: { isActive: false },
      }),
    );
  });

  it("maps, previews duplicates, confirms import and shows the server summary", async () => {
    const { user, productServices } = mount(MANAGER);
    await screen.findByText("Website Design");
    await user.click(screen.getByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Upload products and services",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Choose CSV or Excel file" }),
    );
    expect(
      await within(dialog).findByText("1 ready · 1 skipped · 0 invalid"),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(
        "A product or service with this name already exists.",
      ),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Import 1" }));
    expect(await within(dialog).findByText("Import complete")).toBeTruthy();
    expect(within(dialog).getByText("1 created")).toBeTruthy();
    expect(productServices.import).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(productServices.import.mock.calls[0])).not.toContain(
      "organizationId",
    );
  });
});
