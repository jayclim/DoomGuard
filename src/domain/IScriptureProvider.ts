// src/domain/IScriptureProvider.ts
// ─────────────────────────────────────────────────────────
// Interface for fetching Bible scripture text.
// Decoupled from any specific Bible API.
// ─────────────────────────────────────────────────────────

import type { Chapter, Verse } from "./models";

export interface IScriptureProvider {
  /**
   * Fetch an entire chapter's verses.
   * @param book  Lowercase book name ("genesis", "matthew")
   * @param chapter  1-indexed chapter number
   */
  fetchChapter(book: string, chapter: number): Promise<Chapter>;

  /**
   * Fetch a single verse.
   * @param book  Lowercase book name
   * @param chapter  1-indexed chapter number
   * @param verse  1-indexed verse number
   */
  fetchVerse(book: string, chapter: number, verse: number): Promise<Verse>;

  /** List available Bible translations/versions. */
  getAvailableVersions(): Promise<string[]>;

  /** Set the active translation (e.g. "en-kjv", "en-web"). */
  setVersion(version: string): void;
}
