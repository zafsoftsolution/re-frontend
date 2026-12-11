"use client";

/**
 * Website / portal login linked to a customer. Staff can lock, unlock,
 * suspend, reactivate and force a password reset — the controls that lived on
 * the old user-based Customers page.
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Ban, CheckCircle2, KeyRound, Lock, Unlock } from "lucide-react";
import { djangoAdmin, type AdminUserShape } from "@/lib/django-admin";
import { useToast } from "@/context/FeedbackContext";
import { formatDate } from "@/lib/utils";
import StatusPill from "@/components/admin/StatusPill";
import { Card, ErrorBlock, LoadingBlock, Meta } from "./CustomerBits";

export default function LoginAccountCard({ userId }: { userId: string }) {
  const [user, setUser] = useState<AdminUserShape | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  // State is only set in promise callbacks (react-hooks/set-state-in-effect).
  const load = useCallback(
    () =>
      djangoAdmin.users
        .get(userId)
        .then((u) => {
          setUser(u);
          setError(null);
        })
        .catch((e: Error) => setError(e.message)),
    [userId],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function run(key: string, label: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
      await load();
      toast.success(label);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title="Login account">
      {error ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : !user ? (
        <LoadingBlock />
      ) : (
        <>
          <dl className="space-y-1">
            <Meta label="Email" value={user.email} />
            <Meta label="Status" value={<StatusPill status={user.account_status} />} />
            <Meta label="Email verified" value={user.email_verified ? "Verified" : "Unverified"} />
            <Meta label="Last login" value={user.last_login ? formatDate(user.last_login) : "Never"} />
          </dl>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {user.account_status === "locked" ? (
              <ActionButton icon={<Unlock size={14} />} label="Unlock" tone="emerald" busy={busy === "unlock"}
                onClick={() => run("unlock", "Login unlocked", () => djangoAdmin.users.unlock(user.id))} />
            ) : (
              <ActionButton icon={<Lock size={14} />} label="Lock" busy={busy === "lock"}
                onClick={() => run("lock", "Login locked", () => djangoAdmin.users.lock(user.id))} />
            )}
            {user.account_status === "suspended" ? (
              <ActionButton icon={<CheckCircle2 size={14} />} label="Reactivate" tone="emerald" busy={busy === "reactivate"}
                onClick={() => run("reactivate", "Login reactivated", () => djangoAdmin.users.reactivate(user.id))} />
            ) : (
              <ActionButton icon={<Ban size={14} />} label="Suspend" tone="rose" busy={busy === "suspend"}
                onClick={() => run("suspend", "Login suspended", () => djangoAdmin.users.suspend(user.id))} />
            )}
            <ActionButton icon={<KeyRound size={14} />} label="Force password reset" busy={busy === "force-reset"}
              className="sm:col-span-2"
              onClick={() => run("force-reset", "Password reset required at next login",
                () => djangoAdmin.users.forcePasswordReset(user.id))} />
          </div>
        </>
      )}
    </Card>
  );
}

function ActionButton({
  icon, label, tone, busy, onClick, className = "",
}: {
  icon: ReactNode;
  label: string;
  tone?: "rose" | "emerald";
  busy?: boolean;
  onClick: () => void;
  className?: string;
}) {
  const toneClass =
    tone === "rose"
      ? "border-rose-200 text-rose-700 hover:bg-rose-50"
      : tone === "emerald"
      ? "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
      : "border-[var(--jmn-line)] text-navy hover:bg-[#F4F5F7]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`flex items-center justify-center gap-2 px-3 h-9 rounded-md border text-sm transition-colors disabled:opacity-50 ${toneClass} ${className}`}
    >
      {icon}
      <span>{busy ? "Working…" : label}</span>
    </button>
  );
}
