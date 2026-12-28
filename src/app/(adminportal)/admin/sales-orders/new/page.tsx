"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import SalesDocForm from "@/components/admin/sales/SalesDocForm";

/** `?type=challan` was the challan-only mode; it now has its own page. */
export default function NewSalesOrderPage() {
  const router = useRouter();
  const params = useSearchParams();
  const oldChallanLink = params.get("type") === "challan";
  const customer = params.get("customer");

  useEffect(() => {
    if (!oldChallanLink) return;
    router.replace(
      customer ? `/admin/challans/new?customer=${encodeURIComponent(customer)}` : "/admin/challans/new",
    );
  }, [oldChallanLink, customer, router]);

  return oldChallanLink ? null : <SalesDocForm mode="order" />;
}
