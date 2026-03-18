// src/domain/ICommentaryService.ts
// ─────────────────────────────────────────────────────────
// Interface for AI-generated study notes / commentary.
// Currently backed by Anthropic's API; could be swapped
// for pre-written commentary, a different LLM, etc.
// ─────────────────────────────────────────────────────────

import type { Commentary, Chapter } from "./models";

export interface ICommentaryService {
  /**
   * Generate (or retrieve cached) commentary for a chapter.
   * @param chapter The full chapter data including verses
   * @returns Structured commentary with context, themes, application
   */
  getCommentary(chapter: Chapter): Promise<Commentary>;

  /**
   * Explain a specific verse or verse range in plain language.
   * @param chapter The chapter containing the verse(s)
   * @param verseStart First verse number
   * @param verseEnd  Last verse number (same as start for single verse)
   * @returns Plain-language explanation string
   */
  explainVerses(
    chapter: Chapter,
    verseStart: number,
    verseEnd: number
  ): Promise<string>;

  /** Whether the commentary service is configured (has API key). */
  isAvailable(): boolean;
}
