import {
  mapOne,
  mapPage,
  PartyWorkspace,
  toCustomerRow,
  toSupplierRow,
  type PartyConfig,
} from "../master-data/PartyWorkspace";
import type { PartyValues } from "../master-data/PartyEditor";

/** Empty optional fields are sent as null so the API clears them. */
const nullable = (value: string | undefined) =>
  value === undefined ? undefined : value === "" ? null : value;

const customers: PartyConfig = {
  noun: "customer",
  plural: "customers",
  route: "customers",
  addressLabel: "Billing address",
  viewPermission: "customers.view",
  managePermission: "customers.manage",
  api: (desktop) => ({
    list: async (query) =>
      mapPage(await desktop.customers.list(query), toCustomerRow),
    get: async (id) => mapOne(await desktop.customers.get(id), toCustomerRow),
    create: async (values: PartyValues) =>
      mapOne(
        await desktop.customers.create({
          ...(values.code.trim() ? { customerCode: values.code.trim() } : {}),
          name: values.name,
          email: nullable(values.email),
          phone: nullable(values.phone),
          billingAddress: nullable(values.address),
          taxIdentificationNumber: nullable(values.taxIdentificationNumber),
        }),
        toCustomerRow,
      ),
    update: async (id, values) =>
      mapOne(
        await desktop.customers.update({
          id,
          changes: {
            ...(values.name !== undefined ? { name: values.name } : {}),
            ...(values.email !== undefined
              ? { email: nullable(values.email) }
              : {}),
            ...(values.phone !== undefined
              ? { phone: nullable(values.phone) }
              : {}),
            ...(values.address !== undefined
              ? { billingAddress: nullable(values.address) }
              : {}),
            ...(values.taxIdentificationNumber !== undefined
              ? {
                  taxIdentificationNumber: nullable(
                    values.taxIdentificationNumber,
                  ),
                }
              : {}),
            ...(values.isActive !== undefined
              ? { isActive: values.isActive }
              : {}),
            ...(values.version !== undefined
              ? { version: values.version }
              : {}),
          },
        }),
        toCustomerRow,
      ),
  }),
};

const suppliers: PartyConfig = {
  noun: "supplier",
  plural: "suppliers",
  route: "suppliers",
  addressLabel: "Address",
  viewPermission: "suppliers.view",
  managePermission: "suppliers.manage",
  api: (desktop) => ({
    list: async (query) =>
      mapPage(await desktop.suppliers.list(query), toSupplierRow),
    get: async (id) => mapOne(await desktop.suppliers.get(id), toSupplierRow),
    create: async (values: PartyValues) =>
      mapOne(
        await desktop.suppliers.create({
          ...(values.code.trim() ? { supplierCode: values.code.trim() } : {}),
          name: values.name,
          email: nullable(values.email),
          phone: nullable(values.phone),
          address: nullable(values.address),
          taxIdentificationNumber: nullable(values.taxIdentificationNumber),
        }),
        toSupplierRow,
      ),
    update: async (id, values) =>
      mapOne(
        await desktop.suppliers.update({
          id,
          changes: {
            ...(values.name !== undefined ? { name: values.name } : {}),
            ...(values.email !== undefined
              ? { email: nullable(values.email) }
              : {}),
            ...(values.phone !== undefined
              ? { phone: nullable(values.phone) }
              : {}),
            ...(values.address !== undefined
              ? { address: nullable(values.address) }
              : {}),
            ...(values.taxIdentificationNumber !== undefined
              ? {
                  taxIdentificationNumber: nullable(
                    values.taxIdentificationNumber,
                  ),
                }
              : {}),
            ...(values.isActive !== undefined
              ? { isActive: values.isActive }
              : {}),
            ...(values.version !== undefined
              ? { version: values.version }
              : {}),
          },
        }),
        toSupplierRow,
      ),
  }),
};

export const CustomersWorkspace = ({
  recordId,
  create = false,
}: {
  recordId?: string;
  create?: boolean;
}) => <PartyWorkspace config={customers} recordId={recordId} create={create} />;

export const SuppliersWorkspace = ({
  recordId,
  create = false,
}: {
  recordId?: string;
  create?: boolean;
}) => <PartyWorkspace config={suppliers} recordId={recordId} create={create} />;
