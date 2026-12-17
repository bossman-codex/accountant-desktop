import type { Page, PageQuery } from "./master-data.types";
import type { Result } from "./ipc.types";

export const PRODUCT_SERVICE_TYPES = ["product", "service"] as const;
export type ProductServiceType = (typeof PRODUCT_SERVICE_TYPES)[number];

/** One schema drives the template headers, auto-mapping and mapping screen. */
export const PRODUCT_SERVICE_IMPORT_COLUMNS = [
  {
    key: "name",
    label: "Name",
    required: true,
    aliases: ["name", "productname", "servicename", "itemname"],
  },
  { key: "type", label: "Type", required: true, aliases: ["type", "itemtype"] },
  {
    key: "description",
    label: "Description",
    required: false,
    aliases: ["description", "details"],
  },
  {
    key: "defaultSellingPrice",
    label: "Default Selling Price",
    required: true,
    aliases: ["defaultsellingprice", "sellingprice", "unitprice", "price"],
  },
  {
    key: "status",
    label: "Status",
    required: false,
    aliases: ["status", "activestatus", "activeinactive"],
  },
] as const;

export const PRODUCT_SERVICE_IMPORT_EXAMPLES = [
  [
    "Website Design",
    "Service",
    "Website design and development",
    "250000",
    "Active",
  ],
  ["Premium Fabric", "Product", "Premium fabric material", "18000", "Active"],
] as const;

export interface ProductService {
  id: string;
  name: string;
  type: ProductServiceType;
  description: string | null;
  /** Exact decimal string supplied by the API. */
  defaultSellingPrice: string;
  isActive: boolean;
  /** Rises by one on every save. Sent back with an update so a save made from an outdated copy is refused (VERSION_CONFLICT). Absent from APIs without record versions. */
  version?: number;
}

export interface ProductServiceListQuery extends PageQuery {
  search?: string;
  type?: ProductServiceType;
  isActive?: boolean;
}

export interface ProductServiceCreateInput {
  name: string;
  type: ProductServiceType;
  description?: string | null;
  defaultSellingPrice: string;
  isActive?: boolean;
}

export interface ProductServiceUpdateInput {
  name?: string;
  type?: ProductServiceType;
  description?: string | null;
  defaultSellingPrice?: string;
  isActive?: boolean;
  /** The version this edit started from; see the record's version. */
  version?: number;
}

export interface ProductServiceImportRow {
  name: string;
  type: string;
  description?: string | null;
  defaultSellingPrice: string;
  status?: string;
}

export interface ProductServiceImportResultRow {
  row: number;
  name: string;
  status: "created" | "skipped" | "failed";
  message: string;
  productService?: ProductService;
}

export interface ProductServiceImportResult {
  total: number;
  created: number;
  skipped: number;
  failed: number;
  results: ProductServiceImportResultRow[];
}

export interface ParsedProductServiceImport {
  fileName: string;
  headers: string[];
  /** Text-only cell values. Formula cells are refused in main before this result exists. */
  rows: Array<Record<string, string>>;
}

export interface ProductServicesApi {
  list(query: ProductServiceListQuery): Promise<Result<Page<ProductService>>>;
  get(id: string): Promise<Result<ProductService>>;
  create(input: ProductServiceCreateInput): Promise<Result<ProductService>>;
  update(input: {
    id: string;
    changes: ProductServiceUpdateInput;
  }): Promise<Result<ProductService>>;
  delete(id: string): Promise<Result<{ id: string }>>;
  import(
    rows: ProductServiceImportRow[],
  ): Promise<Result<ProductServiceImportResult>>;
  chooseImportFile(): Promise<Result<ParsedProductServiceImport | null>>;
  saveImportTemplate(): Promise<Result<{ saved: boolean; fileName: string }>>;
}
