// src/hooks/useScripture.ts
// ─────────────────────────────────────────────────────────
// Hook that fetches one or more chapters for today's reading.
// ─────────────────────────────────────────────────────────

import { useState, useEffect, useCallback, useRef } from "react";
import type { Chapter, ChapterRef } from "../domain/models";
import { getScriptureProvider } from "../services/factory";

interface UseScriptureResult {
  /** All chapters loaded for the current reading. */
  chapters: Chapter[];

  /** True while any chapter is still loading. */
  loading: boolean;

  /** Error message, if any. */
  error: string | null;

  /** Re-fetch all chapters. */
  refresh: () => void;
}

export function useScripture(refs: ChapterRef[]): UseScriptureResult {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const provider = getScriptureProvider();

  // Keep a ref so `load` always reads the latest refs without
  // needing refs in its dependency array (which would cause
  // infinite re-renders since arrays are new references each render).
  const refsRef = useRef(refs);
  refsRef.current = refs;

  // Stable key: only changes when the actual book/chapter list changes.
  const refsKey = JSON.stringify(refs.map((r) => `${r.book}:${r.chapter}`));

  const load = useCallback(async () => {
    const currentRefs = refsRef.current;

    if (currentRefs.length === 0) {
      setChapters([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const results = await Promise.all(
        currentRefs.map((r) => provider.fetchChapter(r.book, r.chapter))
      );
      setChapters(results);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load scripture");
    } finally {
      setLoading(false);
    }
  }, [refsKey, provider]);

  useEffect(() => {
    load();
  }, [load]);

  return { chapters, loading, error, refresh: load };
}
