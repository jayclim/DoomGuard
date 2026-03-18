// src/hooks/useStreak.ts
// ─────────────────────────────────────────────────────────
// Hook for reading and updating the streak data.
// ─────────────────────────────────────────────────────────

import { useState, useEffect, useCallback } from "react";
import type { StreakData } from "../services/local/StreakTracker";
import { getStreakTracker } from "../services/factory";

interface UseStreakResult {
  streak: StreakData | null;
  loading: boolean;
  recordCompletion: () => Promise<void>;
}

export function useStreak(): UseStreakResult {
  const [streak, setStreak] = useState<StreakData | null>(null);
  const [loading, setLoading] = useState(true);

  const tracker = getStreakTracker();

  useEffect(() => {
    tracker.getStreak().then((data) => {
      setStreak(data);
      setLoading(false);
    });
  }, [tracker]);

  const recordCompletion = useCallback(async () => {
    const updated = await tracker.recordCompletion();
    setStreak({ ...updated });
  }, [tracker]);

  return { streak, loading, recordCompletion };
}
