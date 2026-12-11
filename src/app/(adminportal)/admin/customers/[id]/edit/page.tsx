"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import CustomerForm from "@/components/admin/customers/CustomerForm";
import { ErrorBlock, LoadingBlock, btnCls } from "@/components/admin/customers/CustomerBits";
import { useConfirm, useToast } from "@/context/FeedbackContext";
import { apiErrorMessage, customersApi, useApi } from "@/lib/customers";

export default function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [deleting, setDeleting] = useState(false);
  const c = useApi(`customer:${id}`, () => customersApi.get(id));

  async function remove() {
    if (!c.data) return;
    const ok = await confirm({
      title: `Delete ${c.data.name}?`,
      description:
        "The customer is archived, not erased. It is refused while they owe anything or have any invoice.",
      tone: "danger",
      confirmLabel: "Delete customer",
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await customersApi.remove(id);
      toast.success("Customer deleted", c.data.name);
      router.push("/admin/customers");
    } catch (e) {
      toast.error("Can't delete this customer", apiErrorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={c.data ? `Customers · ${c.data.customer_number}` : "Customers"}
        title={c.data ? `Edit ${c.data.name}` : "Edit customer"}
        actions={
          <>
            {c.data && (
              <button type="button" onClick={remove} disabled={deleting} className={btnCls.danger}>
                {deleting ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Trash2 size={14} aria-hidden />}
                Delete
              </button>
            )}
            <Link href={`/admin/customers/${id}`} className={btnCls.secondary}>
              <ArrowLeft size={14} aria-hidden /> Back
            </Link>
          </>
        }
      />
      {c.error && !c.data ? (
        <ErrorBlock message={c.error} onRetry={c.reload} />
      ) : !c.data ? (
        <LoadingBlock />
      ) : (
        <CustomerForm
          key={c.data.id}
          initial={c.data}
          onCancel={() => router.push(`/admin/customers/${id}`)}
          onSaved={() => {
            toast.success("Customer saved");
            router.push(`/admin/customers/${id}`);
          }}
        />
      )}
    </>
  );
}
