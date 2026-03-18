// src/hooks/useCommentary.ts
// ─────────────────────────────────────────────────────────
// Hook that fetches or generates AI commentary for a chapter.
// ─────────────────────────────────────────────────────────

import { useState, useCallback } from "react";
import type { Commentary, Chapter } from "../domain/models";
import { getCommentaryService } from "../services/factory";

interface UseCommentaryResult {
  commentary: Commentary | null;
  loading: boolean;
  error: string | null;
  isAvailable: boolean;
  fetchCommentary: (chapter: Chapter) => void;
  explainVerses: (chapter: Chapter, start: number, end: number) => Promise<string | null>;
}

export function useCommentary(): UseCommentaryResult {
  const [commentary, setCommentary] = useState<Commentary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const service = getCommentaryService();

  const fetchCommentary = useCallback(
    async (chapter: Chapter) => {
      if (!service.isAvailable()) return;

      setLoading(true);
      setError(null);
      try {
        const result = await service.getCommentary(chapter);
        setCommentary(result);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Commentary failed");
      } finally {
        setLoading(false);
      }
    },
    [service]
  );

  const explainVerses = useCallback(
    async (chapter: Chapter, start: number, end: number): Promise<string | null> => {
      if (!service.isAvailable()) return null;
      try {
        return await service.explainVerses(chapter, start, end);
      } catch {
        return null;
      }
    },
    [service]
  );

  return {
    commentary,
    loading,
    error,
    isAvailable: service.isAvailable(),
    fetchCommentary,
    explainVerses,
  };
}
