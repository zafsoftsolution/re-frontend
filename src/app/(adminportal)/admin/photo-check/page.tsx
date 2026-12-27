"use client";

/**
 * Check a photo: upload a picture found elsewhere and see whether it looks
 * like one of our protected product photos, side by side, with the private
 * original to download as proof. The checked picture is not stored.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Loader2, Upload } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { djangoAdmin, type PhotoCheckResult, type PhotoMatch } from "@/lib/django-admin";
import { cn } from "@/lib/utils";

const VERDICT: Record<PhotoMatch["verdict"], { label: string; tone: string }> = {
  exact: { label: "Same file as yours", tone: "bg-emerald-50 text-emerald-800" },
  strong: { label: "Very likely your photo", tone: "bg-emerald-50 text-emerald-800" },
  possible: { label: "Possibly your photo", tone: "bg-amber-50 text-amber-800" },
  weak: { label: "Closest looking only", tone: "bg-re-steel-100 text-navy" },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

export default function PhotoCheckPage() {
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<PhotoCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError(null);
    setBusy(true);
    try {
      setResult(await djangoAdmin.protectedPhotos.check(file));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function download(m: PhotoMatch) {
    try {
      await djangoAdmin.protectedPhotos.downloadOriginal(m.id, m.original_name);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const likely = result?.matches.some((m) => m.verdict !== "weak");
  const summary = !result
    ? ""
    : result.checked === 0
      ? "There are no protected photos yet. Upload product photos with the “our own photo” box ticked first."
      : likely
        ? "This looks like your photo. Compare the two pictures before you act on it."
        : result.matches.length
          ? "No clear match. These are the closest looking photos, so compare them yourself."
          : `No match among your ${result.checked} protected photos.`;

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="Check a photo"
        description="Found a picture that looks like yours? Upload it, or a screenshot of it, to compare it with your protected product photos."
      />

      <label className={cn(
        "inline-flex items-center gap-2 h-11 px-5 bg-re-ink text-white text-sm font-medium cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-re-blue",
        busy && "opacity-60 pointer-events-none",
      )}>
        {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Upload size={15} aria-hidden />}
        {busy ? "Checking…" : "Choose a photo to check"}
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={busy} />
      </label>
      <p className="mt-2 text-[12px] text-ink/65">For the best result, crop a screenshot so it shows only the photo. The picture you check is not saved.</p>

      {error && <p role="alert" className="mt-5 border border-rose-200 bg-rose-50 text-rose-800 text-sm p-3">{error}</p>}
      <p role="status" className="mt-6 text-base font-medium text-navy">{summary}</p>

      {preview && (
        <div className="mt-4 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] items-start">
          <figure className="border border-re-steel-200 bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={preview} alt="The photo you are checking" className="w-full max-h-72 object-contain bg-re-steel-50" />
            <figcaption className="mt-2 text-[13px] text-ink/65">Photo you are checking</figcaption>
          </figure>

          <ul className="space-y-4 min-w-0" data-testid="photo-matches">
            {result?.matches.map((m) => (
              <li key={m.id} className="border border-re-steel-200 bg-white p-3 grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
                {/* eslint-disable-next-line @next/next/no-img-element -- backend media */}
                <img src={m.url} alt={`Your photo ${m.original_name}`} className="w-full max-h-56 object-contain bg-re-steel-50" />
                <div className="min-w-0 text-sm text-navy">
                  <p>
                    <span className={cn("inline-block px-2 py-1 text-[13px] font-medium", VERDICT[m.verdict].tone)}>{VERDICT[m.verdict].label}</span>
                    <span className="ml-2 text-[13px] text-ink/65">Likeness {Math.floor(m.score * 100)}%</span>
                  </p>
                  <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
                    <dt className="text-ink/65">Uploaded</dt>
                    <dd>{when(m.uploaded_at)}{m.uploaded_by && ` by ${m.uploaded_by}`}</dd>
                    <dt className="text-ink/65">Original</dt>
                    <dd className="break-words">{m.original_name || "Photo"}, {m.width} × {m.height} px</dd>
                    <dt className="text-ink/65">Used on</dt>
                    <dd>
                      {m.products.length === 0 && "No part at the moment"}
                      {m.products.map((p, i) => (
                        <span key={p.id}>{i > 0 && ", "}<Link href={`/admin/products/${p.id}`} className="text-re-blue-text underline">{p.name}</Link></span>
                      ))}
                    </dd>
                    <dt className="text-ink/65">File code</dt>
                    <dd className="font-mono text-[11px] break-all">{m.sha256}</dd>
                  </dl>
                  <button type="button" onClick={() => download(m)}
                    className="mt-3 h-10 px-4 inline-flex items-center gap-2 border border-re-steel-300 text-[13px] font-medium hover:border-navy">
                    <Download size={14} aria-hidden /> Download the original
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
