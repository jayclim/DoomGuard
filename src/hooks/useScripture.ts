// src/hooks/useScripture.ts
// ─────────────────────────────────────────────────────────
// Hook that fetches one or more chapters for today's reading.
// Supports progressive loading: center chapter appears instantly,
// neighbors load in the background with skeleton placeholders.
// ─────────────────────────────────────────────────────────

import { useState, useEffect, useCallback, useRef } from "react";
import type { Chapter, ChapterRef } from "../domain/models";
import { getScriptureProvider } from "../services/factory";
import { BibleAPIClient } from "../services/scripture/BibleAPIClient";

interface UseScriptureResult {
  /** Chapters array (same length as refs). null = not yet loaded (show skeleton). */
  chapters: (Chapter | null)[];

  /** True while the initial/center chapter is still loading. */
  loading: boolean;

  /** Error message, if any. */
  error: string | null;

  /** Re-fetch all chapters. */
  refresh: () => void;
}

interface UseScriptureOptions {
  /** Index of the chapter to load first (others load progressively). */
  centerIndex?: number;
}

/** Try to resolve a single ref synchronously from cache/bundle. */
function trySyncResolveOne(ref: ChapterRef): Chapter | null {
  const provider = getScriptureProvider();
  if (!(provider instanceof BibleAPIClient)) return null;
  return provider.getChapterSync(ref.book, ref.chapter);
}

/** Try to resolve all refs synchronously from cache/bundle. */
function trySyncResolveAll(refs: ChapterRef[]): Chapter[] | null {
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

export function useScripture(
  refs: ChapterRef[],
  options?: UseScriptureOptions
): UseScriptureResult {
  const provider = getScriptureProvider();
  const centerIndex = options?.centerIndex;
  const isProgressive = centerIndex != null && refs.length > 1;

  // Stable key: only changes when the actual book/chapter list changes.
  const refsKey = JSON.stringify(refs.map((r) => `${r.book}:${r.chapter}`));

  const [chapters, setChapters] = useState<(Chapter | null)[]>([]);
  const [loading, setLoading] = useState(refs.length > 0);
  const [error, setError] = useState<string | null>(null);

  const refsRef = useRef(refs);
  refsRef.current = refs;

  // Track current load so we can cancel stale loads
  const loadIdRef = useRef(0);

  const load = useCallback(async () => {
    const currentRefs = refsRef.current;
    const loadId = ++loadIdRef.current;

    if (currentRefs.length === 0) {
      setChapters([]);
      setLoading(false);
      return;
    }

    // ── Single chapter: resolve immediately ──
    if (currentRefs.length === 1) {
      const sync = trySyncResolveOne(currentRefs[0]);
      if (sync) {
        setChapters([sync]);
        setLoading(false);
        return;
      }
      // Fall through to async
    }

    // ── Multi-chapter loading (FlashList virtualizes, so load all at once) ──
    if (isProgressive) {
      const ci = centerIndex!;
      const all: (Chapter | null)[] = new Array(currentRefs.length).fill(null);
      let allSync = true;
      for (let i = 0; i < currentRefs.length; i++) {
        const sync = trySyncResolveOne(currentRefs[i]);
        all[i] = sync;
        if (!sync) allSync = false;
      }
      if (allSync) {
        setChapters(all);
        setLoading(false);
        return;
      }
      // Partial sync — show what we have, async-fill the rest
      setChapters([...all]);
      if (all[ci] != null) setLoading(false);
      for (let i = 0; i < currentRefs.length; i++) {
        if (all[i] == null) {
          try {
            const ch = await provider.fetchChapter(currentRefs[i].book, currentRefs[i].chapter);
            if (loadIdRef.current !== loadId) return;
            all[i] = ch;
            setChapters([...all]);
            if (i === ci) setLoading(false);
          } catch {}
        }
      }
      return;
    }

    // ── Non-progressive: try all-at-once sync ──
    if (!isProgressive) {
      const syncCheck = trySyncResolveAll(currentRefs);
      if (syncCheck) {
        setChapters(syncCheck);
        setLoading(false);
        return;
      }
    }

    // ── Async fallback (network translations or sync miss) ──
    setLoading(true);
    setError(null);

    try {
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
          }

          setChapters([...results]);
        })
      );

      // Final set
      if (loadIdRef.current === loadId) {
        setChapters([...results]);
      }
    } catch (err: unknown) {
      if (loadIdRef.current === loadId) {
        setError(err instanceof Error ? err.message : "Failed to load scripture");
        setLoading(false);
      }
    }
  }, [refsKey, provider, isProgressive, centerIndex]);

  useEffect(() => {
    load();
  }, [load]);

  return { chapters, loading, error, refresh: load };
}
