"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import CustomerForm from "@/components/admin/customers/CustomerForm";
import { btnCls } from "@/components/admin/customers/CustomerBits";
import { useToast } from "@/context/FeedbackContext";

export default function NewCustomerPage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <PageHeader
        eyebrow="People · Customers"
        title="New customer"
        description="A billing party: a factory / business with contacts, or an individual buyer."
        actions={
          <Link href="/admin/customers" className={btnCls.secondary}>
            <ArrowLeft size={14} aria-hidden /> Back
          </Link>
        }
      />
      <CustomerForm
        onCancel={() => router.push("/admin/customers")}
        onSaved={(c) => {
          toast.success("Customer created", `${c.customer_number} · ${c.name}`);
          router.push(`/admin/customers/${c.id}`);
        }}
      />
    </>
  );
}
