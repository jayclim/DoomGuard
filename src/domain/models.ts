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

// ── Service Plumbing ──────────────────────────────────────

export interface ServiceCredentials {
  token: string;
  secret?: string;
}

export type ServiceStatus = "idle" | "loading" | "authenticated" | "error";

// ── Reading Modes ───────────────────────────────────────

export type ReadingMode = "on-track" | "catching-up" | "just-read";
