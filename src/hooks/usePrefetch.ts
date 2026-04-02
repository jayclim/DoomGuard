// src/hooks/usePrefetch.ts
// ---------------------------------------------------------
// Hook that exposes scripture prefetch progress and controls.
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import {
  getScripturePrefetcher,
  type PrefetchProgress,
} from "../services/scripture/ScripturePrefetcher";

export interface UsePrefetchResult {
  /** Current prefetch progress. */
  progress: PrefetchProgress;
  /** Start prefetching (no-op if already running). */
  start: () => void;
  /** Stop prefetching after the current chapter. */
  stop: () => void;
  /** Percentage complete (0–100). */
  percent: number;
}

export function usePrefetch(): UsePrefetchResult {
  const prefetcher = getScripturePrefetcher();
  const [progress, setProgress] = useState<PrefetchProgress>(
    prefetcher.getProgress()
  );

  useEffect(() => {
    return prefetcher.subscribe(setProgress);
  }, [prefetcher]);

  const start = useCallback(() => {
    prefetcher.start();
  }, [prefetcher]);

  const stop = useCallback(() => {
    prefetcher.stop();
  }, [prefetcher]);

  const percent =
    progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return { progress, start, stop, percent };
}
