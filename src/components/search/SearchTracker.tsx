"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";

/** Once per query and page load: coming back from a part page is not a new search. */
const seen = new Set<string>();

/** Reports a part search and how many parts it found. Renders nothing. */
export function SearchTracker({ query, results }: { query: string; results: number }) {
  useEffect(() => {
    if (seen.has(query)) return;
    seen.add(query);
    track("search", { search_term: query, result_count: results });
  }, [query, results]);
  return null;
}
