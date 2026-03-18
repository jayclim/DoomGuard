// src/data/reading-plan.ts
// ---------------------------------------------------------
// "The Bible in One Year" reading plan.
//
// Inspired by the City Impact Church plan (YouVersion #34625):
// Sequential Genesis-to-Revelation, with varying chapter
// counts per day based on chapter length (verse count).
// Shorter chapters → more per day. Longer chapters → fewer.
//
// Target: ~85 verses/day across 365 days (~31,102 total).
// ---------------------------------------------------------

import type { ChapterRef, DayEntry } from "../domain/models";

// ── Bible book metadata ──────────────────────────────────

interface BookMeta {
  /** Lowercase slug for the API ("genesis"). */
  key: string;
  /** Display name ("Genesis"). */
  name: string;
  /** Total chapters in this book. */
  chapters: number;
  /** Approximate verse counts per chapter (index 0 = chapter 1). */
  verseCounts: number[];
}

// Verse counts sourced from KJV canon for accurate length balancing.
const BOOKS: BookMeta[] = [
  // ── Old Testament ──
  { key: "genesis", name: "Genesis", chapters: 50,
    verseCounts: [31,25,24,26,32,22,24,22,29,32,32,20,18,24,21,16,27,33,38,18,34,24,20,67,34,35,46,22,35,43,55,32,20,31,29,43,36,30,23,23,57,38,34,34,28,34,31,22,33,26] },
  { key: "exodus", name: "Exodus", chapters: 40,
    verseCounts: [22,25,22,31,23,30,25,32,35,29,10,51,22,31,27,36,16,27,25,26,36,31,33,18,40,37,21,43,46,38,18,35,23,35,35,38,29,31,43,38] },
  { key: "leviticus", name: "Leviticus", chapters: 27,
    verseCounts: [17,16,17,35,19,30,38,36,24,20,47,8,59,57,33,34,16,30,37,27,24,33,44,23,55,46,34] },
  { key: "numbers", name: "Numbers", chapters: 36,
    verseCounts: [54,34,51,49,31,27,89,26,23,36,35,16,33,45,41,50,13,32,22,29,35,41,30,25,18,65,23,31,40,16,54,42,56,29,34,13] },
  { key: "deuteronomy", name: "Deuteronomy", chapters: 34,
    verseCounts: [46,37,29,49,33,25,26,20,29,22,32,32,18,29,23,22,20,22,21,20,23,30,25,22,19,19,26,68,29,20,30,52,29,12] },
  { key: "joshua", name: "Joshua", chapters: 24,
    verseCounts: [18,24,17,24,15,27,26,35,27,43,23,24,33,15,63,10,18,28,51,9,45,34,16,33] },
  { key: "judges", name: "Judges", chapters: 21,
    verseCounts: [36,23,31,24,31,40,25,35,57,18,40,15,25,20,20,31,13,31,30,48,25] },
  { key: "ruth", name: "Ruth", chapters: 4,
    verseCounts: [22,23,18,22] },
  { key: "1samuel", name: "1 Samuel", chapters: 31,
    verseCounts: [28,36,21,22,12,21,17,22,27,27,15,25,23,52,35,23,58,30,24,43,15,23,28,23,44,25,12,25,11,31,13] },
  { key: "2samuel", name: "2 Samuel", chapters: 24,
    verseCounts: [27,32,39,12,25,23,29,18,13,19,27,31,39,33,37,23,29,33,43,26,22,51,39,25] },
  { key: "1kings", name: "1 Kings", chapters: 22,
    verseCounts: [53,46,28,34,18,38,51,66,28,29,43,33,34,31,34,34,24,46,21,43,29,53] },
  { key: "2kings", name: "2 Kings", chapters: 25,
    verseCounts: [18,25,27,44,27,33,20,29,37,36,21,21,25,29,38,20,41,37,37,21,26,20,37,20,30] },
  { key: "1chronicles", name: "1 Chronicles", chapters: 29,
    verseCounts: [54,55,24,43,26,81,40,40,44,14,47,40,14,17,29,43,27,17,19,8,30,19,32,31,31,32,34,21,30] },
  { key: "2chronicles", name: "2 Chronicles", chapters: 36,
    verseCounts: [17,18,17,22,14,42,22,18,31,19,23,16,22,15,19,14,19,34,11,37,20,12,21,27,28,23,9,27,36,27,21,33,25,33,27,23] },
  { key: "ezra", name: "Ezra", chapters: 10,
    verseCounts: [11,70,13,24,17,22,28,36,15,44] },
  { key: "nehemiah", name: "Nehemiah", chapters: 13,
    verseCounts: [11,20,32,23,19,19,73,18,38,39,36,47,31] },
  { key: "esther", name: "Esther", chapters: 10,
    verseCounts: [22,23,15,17,14,14,10,17,32,3] },
  { key: "job", name: "Job", chapters: 42,
    verseCounts: [22,13,26,21,27,30,21,22,35,22,20,25,28,22,35,22,16,21,29,29,34,30,17,25,6,14,23,28,25,31,40,22,33,37,16,33,24,41,30,24,34,17] },
  { key: "psalms", name: "Psalms", chapters: 150,
    verseCounts: [6,12,8,8,12,10,17,9,20,18,7,8,6,7,5,11,15,50,14,9,13,31,6,10,22,12,14,9,11,12,24,11,22,22,28,12,40,22,13,17,13,11,5,26,17,11,9,14,20,23,19,9,6,7,23,13,11,11,17,12,8,12,11,10,13,20,7,35,36,5,24,20,28,23,10,12,20,72,13,19,16,8,18,12,13,17,7,18,52,17,16,15,5,23,11,13,12,9,9,5,8,28,22,35,45,48,43,13,31,7,10,10,9,8,18,19,2,29,176,7,8,9,4,8,5,6,5,6,8,8,3,18,3,3,21,26,9,8,24,13,10,7,12,15,21,10,20,14,9,6] },
  { key: "proverbs", name: "Proverbs", chapters: 31,
    verseCounts: [33,22,35,27,23,35,27,36,18,32,31,28,25,35,33,33,28,24,29,30,31,29,35,34,28,28,27,28,27,33,31] },
  { key: "ecclesiastes", name: "Ecclesiastes", chapters: 12,
    verseCounts: [18,26,22,16,20,12,29,17,18,20,10,14] },
  { key: "songofsolomon", name: "Song of Solomon", chapters: 8,
    verseCounts: [17,17,11,16,16,13,13,14] },
  { key: "isaiah", name: "Isaiah", chapters: 66,
    verseCounts: [31,22,26,6,30,13,25,22,21,34,16,6,22,32,9,14,14,7,25,6,17,25,18,23,12,21,13,29,24,33,9,20,24,17,10,22,38,22,8,31,29,25,28,28,25,13,15,22,26,11,23,15,12,17,13,12,21,14,21,22,11,12,19,12,25,24] },
  { key: "jeremiah", name: "Jeremiah", chapters: 52,
    verseCounts: [19,37,25,31,31,30,34,22,26,25,23,17,27,22,21,21,27,23,15,18,14,30,40,10,38,24,22,17,32,24,40,44,26,22,19,32,21,28,18,16,18,22,13,30,5,28,7,47,39,46,64,34] },
  { key: "lamentations", name: "Lamentations", chapters: 5,
    verseCounts: [22,22,66,22,22] },
  { key: "ezekiel", name: "Ezekiel", chapters: 48,
    verseCounts: [28,10,27,17,17,14,27,18,11,22,25,28,23,23,8,63,24,32,14,49,32,31,49,27,17,21,36,26,21,26,18,32,33,31,15,38,28,23,29,49,26,20,27,31,25,24,23,35] },
  { key: "daniel", name: "Daniel", chapters: 12,
    verseCounts: [21,49,30,37,31,28,28,27,27,21,45,13] },
  { key: "hosea", name: "Hosea", chapters: 14,
    verseCounts: [11,23,5,19,15,11,16,14,17,15,12,14,16,9] },
  { key: "joel", name: "Joel", chapters: 3,
    verseCounts: [20,32,21] },
  { key: "amos", name: "Amos", chapters: 9,
    verseCounts: [15,16,15,13,27,14,17,14,15] },
  { key: "obadiah", name: "Obadiah", chapters: 1,
    verseCounts: [21] },
  { key: "jonah", name: "Jonah", chapters: 4,
    verseCounts: [17,10,10,11] },
  { key: "micah", name: "Micah", chapters: 7,
    verseCounts: [16,13,12,13,15,16,20] },
  { key: "nahum", name: "Nahum", chapters: 3,
    verseCounts: [15,15,19] },
  { key: "habakkuk", name: "Habakkuk", chapters: 3,
    verseCounts: [17,17,19] },
  { key: "zephaniah", name: "Zephaniah", chapters: 3,
    verseCounts: [18,15,20] },
  { key: "haggai", name: "Haggai", chapters: 2,
    verseCounts: [15,23] },
  { key: "zechariah", name: "Zechariah", chapters: 14,
    verseCounts: [21,13,10,14,11,15,14,23,17,12,17,14,9,21] },
  { key: "malachi", name: "Malachi", chapters: 4,
    verseCounts: [14,18,19,6] },

  // ── New Testament ──
  { key: "matthew", name: "Matthew", chapters: 28,
    verseCounts: [25,23,17,25,48,34,29,34,38,42,30,50,58,36,39,28,27,35,30,34,46,46,39,51,46,75,66,20] },
  { key: "mark", name: "Mark", chapters: 16,
    verseCounts: [45,28,35,41,43,56,37,38,50,52,33,44,37,72,47,20] },
  { key: "luke", name: "Luke", chapters: 24,
    verseCounts: [80,52,38,44,39,49,50,56,62,42,54,59,35,35,32,31,37,43,48,47,38,71,56,53] },
  { key: "john", name: "John", chapters: 21,
    verseCounts: [51,25,36,54,47,71,53,59,41,42,57,50,38,31,27,33,26,40,42,31,25] },
  { key: "acts", name: "Acts", chapters: 28,
    verseCounts: [26,47,26,37,42,15,60,40,43,48,30,25,52,28,41,40,34,28,41,38,40,30,35,27,27,32,44,31] },
  { key: "romans", name: "Romans", chapters: 16,
    verseCounts: [32,29,31,25,21,23,25,39,33,21,36,21,14,23,33,27] },
  { key: "1corinthians", name: "1 Corinthians", chapters: 16,
    verseCounts: [31,16,23,21,13,20,40,13,27,33,34,31,13,40,58,24] },
  { key: "2corinthians", name: "2 Corinthians", chapters: 13,
    verseCounts: [24,17,18,18,21,18,16,24,15,18,33,21,14] },
  { key: "galatians", name: "Galatians", chapters: 6,
    verseCounts: [24,21,29,31,26,18] },
  { key: "ephesians", name: "Ephesians", chapters: 6,
    verseCounts: [23,22,21,32,33,24] },
  { key: "philippians", name: "Philippians", chapters: 4,
    verseCounts: [30,30,21,23] },
  { key: "colossians", name: "Colossians", chapters: 4,
    verseCounts: [29,23,25,18] },
  { key: "1thessalonians", name: "1 Thessalonians", chapters: 5,
    verseCounts: [10,20,13,18,28] },
  { key: "2thessalonians", name: "2 Thessalonians", chapters: 3,
    verseCounts: [12,17,18] },
  { key: "1timothy", name: "1 Timothy", chapters: 6,
    verseCounts: [20,15,16,16,25,21] },
  { key: "2timothy", name: "2 Timothy", chapters: 4,
    verseCounts: [18,26,17,22] },
  { key: "titus", name: "Titus", chapters: 3,
    verseCounts: [16,15,15] },
  { key: "philemon", name: "Philemon", chapters: 1,
    verseCounts: [25] },
  { key: "hebrews", name: "Hebrews", chapters: 13,
    verseCounts: [14,18,19,16,14,20,28,13,28,39,40,29,25] },
  { key: "james", name: "James", chapters: 5,
    verseCounts: [27,26,18,17,20] },
  { key: "1peter", name: "1 Peter", chapters: 5,
    verseCounts: [25,25,22,19,14] },
  { key: "2peter", name: "2 Peter", chapters: 3,
    verseCounts: [21,22,18] },
  { key: "1john", name: "1 John", chapters: 5,
    verseCounts: [10,29,24,21,21] },
  { key: "2john", name: "2 John", chapters: 1,
    verseCounts: [13] },
  { key: "3john", name: "3 John", chapters: 1,
    verseCounts: [14] },
  { key: "jude", name: "Jude", chapters: 1,
    verseCounts: [25] },
  { key: "revelation", name: "Revelation", chapters: 22,
    verseCounts: [20,29,22,11,14,17,17,13,21,11,19,17,18,20,8,21,18,24,21,15,27,21] },
];

// ── Plan generator ───────────────────────────────────────

interface ChapterWithMeta extends ChapterRef {
  verseCount: number;
}

/**
 * Generates the 365-day plan with varying chapter counts
 * based on chapter length (verse count). Targets roughly
 * equal reading volume each day.
 */
function generatePlan(): DayEntry[] {
  // 1. Build flat list of every chapter with verse count.
  const allChapters: ChapterWithMeta[] = [];
  for (const book of BOOKS) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      allChapters.push({
        book: book.key,
        bookDisplay: book.name,
        chapter: ch,
        verseCount: book.verseCounts[ch - 1] ?? 20,
      });
    }
  }

  // 2. Compute target verses per day.
  const totalVerses = allChapters.reduce((s, c) => s + c.verseCount, 0);
  const targetPerDay = totalVerses / 365;

  // 3. Greedily assign chapters to days.
  const days: DayEntry[] = [];
  let cursor = 0;

  for (let day = 1; day <= 365; day++) {
    const remaining = allChapters.length - cursor;
    const daysLeft = 365 - day + 1;

    if (remaining <= daysLeft) {
      // One chapter per remaining day
      const ch = allChapters[cursor];
      const refs: ChapterRef[] = [{ book: ch.book, bookDisplay: ch.bookDisplay, chapter: ch.chapter }];
      days.push({ day, label: buildLabel(day, refs), chapters: refs });
      cursor++;
      continue;
    }

    // Accumulate chapters until we hit the target verse count.
    let versesAccum = 0;
    const startCursor = cursor;

    // Always include at least 1 chapter
    versesAccum += allChapters[cursor].verseCount;
    cursor++;

    // Add more chapters if we're still under target
    while (cursor < allChapters.length) {
      const next = allChapters[cursor];
      const afterAdding = versesAccum + next.verseCount;

      // Don't exceed ~1.3x the target (prevents overly long days)
      if (afterAdding > targetPerDay * 1.3 && versesAccum >= targetPerDay * 0.5) {
        break;
      }

      // Check if we'd leave too few chapters for remaining days
      const chaptersAfter = allChapters.length - (cursor + 1);
      const daysAfter = 365 - day;
      if (chaptersAfter < daysAfter) break;

      versesAccum += next.verseCount;
      cursor++;

      // Stop if we've hit a natural break point (at or above target)
      if (versesAccum >= targetPerDay) break;
    }

    const refs: ChapterRef[] = allChapters.slice(startCursor, cursor).map((c) => ({
      book: c.book,
      bookDisplay: c.bookDisplay,
      chapter: c.chapter,
    }));

    days.push({ day, label: buildLabel(day, refs), chapters: refs });
  }

  // If we have leftover chapters (unlikely), append to last day.
  if (cursor < allChapters.length) {
    const lastDay = days[days.length - 1];
    for (let i = cursor; i < allChapters.length; i++) {
      const c = allChapters[i];
      lastDay.chapters.push({ book: c.book, bookDisplay: c.bookDisplay, chapter: c.chapter });
    }
    lastDay.label = buildLabel(lastDay.day, lastDay.chapters);
  }

  return days;
}

/** Builds a compact label from a list of chapter refs. */
function buildLabel(day: number, refs: ChapterRef[]): string {
  if (refs.length === 0) return `Day ${day}`;

  // Group consecutive chapters by book.
  const groups: { book: string; start: number; end: number }[] = [];
  let current = { book: refs[0].bookDisplay, start: refs[0].chapter, end: refs[0].chapter };

  for (let i = 1; i < refs.length; i++) {
    const r = refs[i];
    if (r.bookDisplay === current.book && r.chapter === current.end + 1) {
      current.end = r.chapter;
    } else {
      groups.push({ ...current });
      current = { book: r.bookDisplay, start: r.chapter, end: r.chapter };
    }
  }
  groups.push(current);

  const parts = groups.map((g) =>
    g.start === g.end
      ? `${g.book} ${g.start}`
      : `${g.book} ${g.start}–${g.end}`
  );

  return `Day ${day} — ${parts.join(", ")}`;
}

// ── Exported plan ────────────────────────────────────────

/** The full 365-day reading plan, computed once at import time. */
export const READING_PLAN: DayEntry[] = generatePlan();

/** Get a specific day's entry (1-indexed). */
export function getDayEntry(dayNumber: number): DayEntry | null {
  if (dayNumber < 1 || dayNumber > 365) return null;
  return READING_PLAN[dayNumber - 1];
}

/**
 * Returns the current "reading day" date, adjusted so that the day
 * rolls over at 3 AM local time instead of midnight.
 * Before 3 AM, it still counts as the previous day.
 */
export function getReadingDate(now: Date = new Date()): Date {
  const adjusted = new Date(now.getTime() - 3 * 60 * 60 * 1000); // subtract 3 hours
  adjusted.setHours(0, 0, 0, 0);
  return adjusted;
}

/** Calculate which day of the plan the user is on, based on their start date. */
export function calculatePlanDay(startDate: Date, today: Date = new Date()): number {
  const msPerDay = 86_400_000;
  const readingToday = getReadingDate(today);
  const readingStart = getReadingDate(startDate);
  const diffMs = readingToday.getTime() - readingStart.getTime();
  const diffDays = Math.floor(diffMs / msPerDay);
  return Math.max(1, Math.min(365, diffDays + 1));
}

/** Total chapters in the Bible. */
export const TOTAL_CHAPTERS = BOOKS.reduce((sum, b) => sum + b.chapters, 0); // 1,189

/** Export book metadata for other uses. */
export { BOOKS };
