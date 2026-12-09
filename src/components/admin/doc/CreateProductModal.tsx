"use client";

/**
 * Create-product modal: a thin wrapper around the shared ResourceForm so the
 * document screens use the *same* full product form as `/admin/products`.
 * On submit we POST to the catalog and hand the new product back so the
 * caller can drop it onto the document as a line. status defaults to
 * "draft" so the storefront isn't exposed to half-polished SKUs.
 */

import { djangoAdmin } from "@/lib/django-admin";
import { useToast } from "@/context/FeedbackContext";
import ResourceForm from "@/components/admin/ResourceForm";
import {
  PRODUCT_INITIAL_VALUES,
  productFormFields,
  type SelectOption,
} from "@/lib/admin/product-form";
import {
  normalizeAdminProduct,
  type AdminProductRow,
} from "@/lib/admin/products";

export default function CreateProductModal({
  categories,
  brands,
  collections,
  defaultCurrency,
  onClose,
  onCreated,
  draftKey = "po:new:product:create",
  successTitle = "Added to PO",
  successMessage = (name) => `“${name}” is now on this purchase order.`,
}: {
  categories: SelectOption[];
  brands: SelectOption[];
  collections: SelectOption[];
  defaultCurrency: string;
  onClose: () => void;
  onCreated: (product: AdminProductRow) => void;
  /** ResourceForm local draft key (keeps unsaved input per screen). */
  draftKey?: string;
  successTitle?: string;
  successMessage?: (name: string) => string;
}) {
  const toast = useToast();

  // Pre-fill currency with the document's so the new SKU doesn't drift off
  // into a different ledger.
  const initialValues = {
    ...PRODUCT_INITIAL_VALUES,
    currency: defaultCurrency,
  };

  async function handleSubmit(payload: Record<string, unknown>) {
    const created = (await djangoAdmin.products.create(payload)) as unknown as {
      name: string;
    };
    // The write serializer echoes the model fields (part_number, cost_price,
    // images…); normalise so variant arrays exist even though parts have none.
    const productLite = normalizeAdminProduct(created);

    toast.success(successTitle, successMessage(created.name));
    onCreated(productLite);
  }

  return (
    <ResourceForm
      title="New product"
      mode="create"
      fields={productFormFields({ categories, brands, collections })}
      initialValues={initialValues}
      onClose={onClose}
      onSubmit={handleSubmit}
      draftKey={draftKey}
    />
  );
}

/** Load the taxonomies the product form needs (categories, brands,
 *  collections) as select options. */
export async function loadProductFormOptions(): Promise<{
  categories: SelectOption[];
  brands: SelectOption[];
  collections: SelectOption[];
}> {
  const [cats, brs, cols] = await Promise.all([
    djangoAdmin.categories.list() as Promise<unknown>,
    djangoAdmin.brands.list() as Promise<unknown>,
    djangoAdmin.collections.list() as Promise<unknown>,
  ]);
  const toOptions = (data: unknown): SelectOption[] => {
    const items =
      (data as { results?: Array<{ id: string; name: string }> }).results ??
      (data as Array<{ id: string; name: string }>);
    return (items ?? []).map((x) => ({ value: x.id, label: x.name }));
  };
  return {
    categories: toOptions(cats),
    brands: toOptions(brs),
    collections: toOptions(cols),
  };
}
