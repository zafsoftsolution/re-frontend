"use client";

import { useEffect } from "react";
import { trackPartView } from "@/lib/analytics";

/** Reports that a part page was opened. Renders nothing. */
export function PartViewTracker({ slug, partNumber }: { slug: string; partNumber: string }) {
  useEffect(() => trackPartView(slug, partNumber), [slug, partNumber]);
  return null;
}
