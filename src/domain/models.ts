// src/domain/models.ts
// ─────────────────────────────────────────────────────────
// Pure domain models. No React, no Expo, no third-party deps.
// ─────────────────────────────────────────────────────────

// ── Reading Plan ──────────────────────────────────────────

export interface ChapterRef {
  /** Lowercase book name as used by the Bible API ("genesis", "exodus"). */
  book: string;
  /** Human-friendly book name ("Genesis", "Exodus"). */
  bookDisplay: string;
  /** 1-indexed chapter number. */
  chapter: number;
}

export interface DayEntry {
  day: number;
  label: string;
  chapters: ChapterRef[];
}

export interface ReadingPlan {
  id: string;
  name: string;
  totalDays: number;
  completedDays: number;
  todayEntry: DayEntry | null;
}

// ── Scripture ─────────────────────────────────────────────

export interface Verse {
  verse: number;
  text: string;
  /** True if this verse begins a new paragraph. */
  paragraphStart?: boolean;
  /** Section heading text (e.g. "Jesus Teaches Nicodemus"). */
  heading?: string;
  /** True if this verse (or part of it) contains words spoken by Jesus. */
  isJesusWords?: boolean;
  /** Poetry lines — when present, render as stacked indented lines instead of inline prose. */
  poetryLines?: string[];
}

export interface Chapter {
  book: string;
  bookDisplay: string;
  chapter: number;
  verses: Verse[];
}

// ── AI Commentary ─────────────────────────────────────────

export interface Commentary {
  book: string;
  chapter: number;
  summary: string;
  context: string;
  themes: string[];
  application: string;
  crossReferences: string[];
}

// ── AI Chat ──────────────────────────────────────────────

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  /** Reading context at the time the message was sent (user messages only). */
  context?: ChatContext;
}

export interface ChatContext {
  /** Lowercase book key (e.g. "genesis"). */
  book?: string;
  /** Display name (e.g. "Genesis"). */
  bookDisplay?: string;
  /** 1-indexed chapter number. */
  chapter?: number;
  /** Formatted verse text for the system prompt. */
  verseText?: string;
}

// ── Service Plumbing ──────────────────────────────────────

export interface ServiceCredentials {
  token: string;
  secret?: string;
}

export type ServiceStatus = "idle" | "loading" | "authenticated" | "error";

// ── Reading Modes ───────────────────────────────────────

export type ReadingMode = "on-track" | "catching-up" | "just-read";

// ── Plan Configuration ──────────────────────────────────

export type DailyReadingType = "votd" | "chapter";

export interface PlanConfig {
  mode: ReadingMode;
  /** Total days for the original plan (e.g. 365 for Jan 1→Dec 31). */
  totalDays: number;
  /** Index in the flat all-chapters list to start from (for catch-up). */
  startChapterIndex: number;
  /** Only for "just-read" mode. */
  dailyType?: DailyReadingType;
  /** Same as totalDays — kept for progress bar display stability. */
  originalTotalDays?: number;
  /**
   * For catch-up mode: number of days in the expedited catch-up plan
   * (today → end date). The catch-up plan has this many entries.
   */
  catchUpDays?: number;
  /** ISO date string of when catch-up was first started (never changes). */
  originalStartDate?: string;
  /** Original catchUpDays from onboarding (never changes). */
  originalCatchUpDays?: number;
  /** Extra chapters read ahead, applied to startChapterIndex on next day transition. */
  pendingReadAhead?: number;
}
