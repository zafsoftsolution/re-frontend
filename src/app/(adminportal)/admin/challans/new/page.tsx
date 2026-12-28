"use client";

import SalesDocForm from "@/components/admin/sales/SalesDocForm";

/** A challan on its own: no sales order, no invoice unless staff ask for one. */
export default function NewChallanPage() {
  return <SalesDocForm mode="challan" />;
}
