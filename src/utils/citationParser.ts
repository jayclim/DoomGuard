// src/utils/citationParser.ts
// ─────────────────────────────────────────────────────────
// Parses [[Book Chapter:Verse]] citations from AI chat
// responses. Validates against the app's BOOKS data so
// only real Bible references become clickable links.
// ──────────────────────────���──────────────────────────────

import { BOOKS } from "../data/reading-plan";

// ── Types ────────────────────────────────────────────────

export interface CitationRef {
  /** Lowercase book key for navigation (e.g. "genesis"). */
  book: string;
  /** Display name (e.g. "Genesis"). */
  bookDisplay: string;
  /** 1-indexed chapter number. */
  chapter: number;
  /** Start verse (may be undefined if citation is chapter-level). */
  verseStart?: number;
  /** End verse for ranges (e.g. 1-3). */
  verseEnd?: number;
  /** The original raw text inside the brackets (e.g. "John 3:16"). */
  raw: string;
}

export type CitationSegment = string | CitationRef;

// ── Book lookup ──────────���───────────────────────────────

/** Map display names (case-insensitive) → BookMeta for fast lookup. */
const BOOK_LOOKUP = new Map<string, { key: string; name: string; chapters: number }>();
for (const b of BOOKS) {
  BOOK_LOOKUP.set(b.name.toLowerCase(), b);
}

// Also handle common abbreviations & alternate names
const ALIASES: Record<string, string> = {
  "gen": "genesis", "exod": "exodus", "ex": "exodus", "lev": "leviticus",
  "num": "numbers", "deut": "deuteronomy", "josh": "joshua", "judg": "judges",
  "ruth": "ruth", "1 sam": "1 samuel", "2 sam": "2 samuel",
  "1 kgs": "1 kings", "2 kgs": "2 kings", "1 kings": "1 kings", "2 kings": "2 kings",
  "1 chr": "1 chronicles", "2 chr": "2 chronicles",
  "1 chron": "1 chronicles", "2 chron": "2 chronicles",
  "ezra": "ezra", "neh": "nehemiah", "esth": "esther",
  "ps": "psalms", "psalm": "psalms", "prov": "proverbs",
  "eccl": "ecclesiastes", "eccles": "ecclesiastes",
  "song": "song of solomon", "isa": "isaiah", "jer": "jeremiah",
  "lam": "lamentations", "ezek": "ezekiel", "dan": "daniel",
  "hos": "hosea", "joel": "joel", "amos": "amos", "obad": "obadiah",
  "jonah": "jonah", "mic": "micah", "nah": "nahum", "hab": "habakkuk",
  "zeph": "zephaniah", "hag": "haggai", "zech": "zechariah", "mal": "malachi",
  "matt": "matthew", "mk": "mark", "lk": "luke", "jn": "john",
  "acts": "acts", "rom": "romans", "1 cor": "1 corinthians", "2 cor": "2 corinthians",
  "gal": "galatians", "eph": "ephesians", "phil": "philippians", "col": "colossians",
  "1 thess": "1 thessalonians", "2 thess": "2 thessalonians",
  "1 tim": "1 timothy", "2 tim": "2 timothy", "tit": "titus",
  "phlm": "philemon", "heb": "hebrews", "jas": "james", "james": "james",
  "1 pet": "1 peter", "2 pet": "2 peter", "1 jn": "1 john", "2 jn": "2 john",
  "3 jn": "3 john", "jude": "jude", "rev": "revelation",
};

function resolveBook(raw: string): { key: string; name: string; chapters: number } | null {
  const lower = raw.toLowerCase().trim();

  // Direct match on display name
  const direct = BOOK_LOOKUP.get(lower);
  if (direct) return direct;

  // Try alias
  const aliasTarget = ALIASES[lower];
  if (aliasTarget) {
    const found = BOOK_LOOKUP.get(aliasTarget);
    if (found) return found;
  }

  return null;
}

// ── Citation regex ───────────────────────────────────────

// Matches [[Book Chapter:Verse]] or [[Book Chapter:Verse-Verse]]
// Also handles [[Book Chapter]] (no verse) for chapter-level citations.
// Book names can include numbers (1 John) and multi-word names (Song of Solomon).
const CITATION_RE =
  /\[\[((?:[1-3]\s)?[A-Za-z][A-Za-z\s]*?)\s+(\d+)(?::(\d+)(?:\s*-\s*(\d+))?)?\]\]/g;

// ── Parser ────────────��──────────────────────────────────

/**
 * Parse a message string into alternating plain-text and CitationRef segments.
 * Invalid citations (bad book name, chapter out of range) become plain text.
 */
export function parseCitations(text: string): CitationSegment[] {
  const segments: CitationSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(CITATION_RE)) {
    const fullMatch = match[0];
    const bookRaw = match[1];
    const chapterStr = match[2];
    const verseStartStr = match[3];
    const verseEndStr = match[4];

    const matchStart = match.index!;
    const chapter = parseInt(chapterStr, 10);

    // Add preceding plain text
    if (matchStart > lastIndex) {
      segments.push(text.slice(lastIndex, matchStart));
    }

    // Validate book + chapter
    const book = resolveBook(bookRaw);
    if (book && chapter >= 1 && chapter <= book.chapters) {
      const ref: CitationRef = {
        book: book.key,
        bookDisplay: book.name,
        chapter,
        raw: fullMatch.slice(2, -2), // strip [[ and ]]
      };
      if (verseStartStr) ref.verseStart = parseInt(verseStartStr, 10);
      if (verseEndStr) ref.verseEnd = parseInt(verseEndStr, 10);
      segments.push(ref);
    } else {
      // Invalid citation — render as plain text (without brackets)
      segments.push(fullMatch.slice(2, -2));
    }

    lastIndex = matchStart + fullMatch.length;
  }

  // Trailing plain text
  if (lastIndex < text.length) {
    segments.push(text.slice(lastIndex));
  }

  return segments;
}

/** Type guard: is this segment a citation reference? */
export function isCitation(segment: CitationSegment): segment is CitationRef {
  return typeof segment !== "string";
}
