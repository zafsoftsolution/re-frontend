/**
 * Building blocks for the admin "document" screens: purchase orders and
 * sales orders share the same header strip, POS search, lines grid,
 * totals aside, status callout, KPI strip and actions card.
 */
export { default as ProductQuickSearch, type ProductSearchMode } from "./ProductQuickSearch";
export { default as QtyStepper } from "./QtyStepper";
export { default as CreateProductModal, loadProductFormOptions } from "./CreateProductModal";
export { default as CustomerSearch } from "./CustomerSearch";
export { default as DocStyles } from "./DocStyles";
export { default as UnitInput, DOC_UNITS, DEFAULT_UNIT, normalizeUnit } from "./UnitInput";
export { default as DocumentActions, type DocumentActionsProps } from "./DocumentActions";
export {
  ActionBtn,
  Callout,
  CardTitle,
  Field,
  KPI,
  Meta,
  Row,
  type CalloutTone,
} from "./DocBits";

/** "BDT 1,234.50" */
export function fmtMoney(n: string | number | null | undefined, ccy = "BDT"): string {
  const v = Number(n ?? 0);
  return `${ccy} ${(Number.isFinite(v) ? v : 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return "—";
  return new Date(s).toLocaleString();
}
