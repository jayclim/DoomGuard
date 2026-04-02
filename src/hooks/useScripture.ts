// src/hooks/useScripture.ts
// ─────────────────────────────────────────────────────────
// Hook that fetches one or more chapters for today's reading.
// Streams chapters incrementally so the first chapter appears
// immediately rather than waiting for all chapters to load.
// ─────────────────────────────────────────────────────────

import { useState, useEffect, useCallback, useRef } from "react";
import type { Chapter, ChapterRef } from "../domain/models";
import { getScriptureProvider } from "../services/factory";
import { BibleAPIClient } from "../services/scripture/BibleAPIClient";

interface UseScriptureResult {
  /** All chapters loaded so far (streams in incrementally). */
  chapters: Chapter[];

  /** True while the first chapter is still loading. */
  loading: boolean;

  /** Error message, if any. */
  error: string | null;

  /** Re-fetch all chapters. */
  refresh: () => void;
}

/** Try to resolve all refs synchronously from cache/bundle. */
function trySyncResolve(refs: ChapterRef[]): Chapter[] | null {
  const provider = getScriptureProvider();
  if (!(provider instanceof BibleAPIClient)) return null;
  const results: Chapter[] = [];
  for (const r of refs) {
    const ch = provider.getChapterSync(r.book, r.chapter);
    if (!ch) return null; // one miss → fall back to async
    results.push(ch);
  }
  return results;
}

export function useScripture(refs: ChapterRef[]): UseScriptureResult {
  const provider = getScriptureProvider();

  // Stable key: only changes when the actual book/chapter list changes.
  const refsKey = JSON.stringify(refs.map((r) => `${r.book}:${r.chapter}`));

  // Try synchronous resolution on initial render
  const syncResult = refs.length > 0 ? trySyncResolve(refs) : null;
  const hasSyncData = syncResult !== null && syncResult.length > 0;

  const [chapters, setChapters] = useState<Chapter[]>(hasSyncData ? syncResult : []);
  const [loading, setLoading] = useState(!hasSyncData);
  const [error, setError] = useState<string | null>(null);

  if (hasSyncData) {
    console.log(`[PERF] useScripture SYNC resolved ${syncResult.length} chapters instantly`);
  } else {
    console.log(`[PERF] useScripture ASYNC path for ${refs.length} chapters`);
  }

  const refsRef = useRef(refs);
  refsRef.current = refs;

  // Track current load so we can cancel stale loads
  const loadIdRef = useRef(0);

  const load = useCallback(async () => {
    const t0 = Date.now();
    const currentRefs = refsRef.current;
    const loadId = ++loadIdRef.current;

    if (currentRefs.length === 0) {
      setChapters([]);
      setLoading(false);
      return;
    }

    // Check if sync data is already set (skip redundant async load on mount)
    const syncCheck = trySyncResolve(currentRefs);
    if (syncCheck) {
      console.log(`[PERF] useScripture load() sync shortcut (${Date.now() - t0}ms)`);
      setChapters(syncCheck);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    console.log(`[PERF] useScripture load() starting async for ${currentRefs.length} chapters`);

    try {
      // Load all chapters concurrently, but stream results as they arrive
      const results = new Array<Chapter | null>(currentRefs.length).fill(null);
      let firstResolved = false;

      await Promise.all(
        currentRefs.map(async (r, idx) => {
          const chapter = await provider.fetchChapter(r.book, r.chapter);
          if (loadIdRef.current !== loadId) return; // stale load

          results[idx] = chapter;

          if (!firstResolved) {
            firstResolved = true;
            setLoading(false);
            console.log(`[PERF] useScripture first chapter resolved (${Date.now() - t0}ms)`);
          }

          // Build contiguous array from the start (no gaps)
          const contiguous: Chapter[] = [];
          for (const ch of results) {
            if (ch === null) break;
            contiguous.push(ch);
          }
          setChapters(contiguous);
        })
      );

      // Final set with all chapters (in case some resolved out of order)
      if (loadIdRef.current === loadId) {
        const all = results.filter((ch): ch is Chapter => ch !== null);
        setChapters(all);
        console.log(`[PERF] useScripture all chapters done (${Date.now() - t0}ms)`);
      }
    } catch (err: unknown) {
      if (loadIdRef.current === loadId) {
        setError(err instanceof Error ? err.message : "Failed to load scripture");
        setLoading(false);
      }
    }
  }, [refsKey, provider]);

  useEffect(() => {
    // If we already have sync data, skip the initial async load
    if (hasSyncData) {
      console.log(`[PERF] useScripture skipping initial load (sync data available)`);
      return;
    }
    load();
  }, [load, hasSyncData]);

  return { chapters, loading, error, refresh: load };
}
