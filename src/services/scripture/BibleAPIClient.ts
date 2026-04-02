// src/services/scripture/BibleAPIClient.ts
// ---------------------------------------------------------
// Fetches Bible text from multiple sources:
//   - Bundled JSON for NIV, ESV, NKJV (offline, instant)
//   - wldeh/bible-api (CDN) for public-domain translations
//   - bolls.life API as fallback for NIV/ESV/NKJV
//
// The provider picks the right source based on the version.
// ---------------------------------------------------------

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { IScriptureProvider } from "../../domain/IScriptureProvider";
import type { Chapter, Verse } from "../../domain/models";
import { STORAGE_KEYS } from "../../storage/keys";
import { BOOK_SLUG_TO_ID } from "../../data/book-slugs";

const WLDEH_BASE = "https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles";
const BOLLS_BASE = "https://bolls.life/get-chapter";

// Cache version — bump to invalidate stale cached data.
const CACHE_VERSION = 7;

// Versions served by bolls.life (uses book IDs 1-66).
const BOLLS_VERSIONS = new Set(["NIV", "ESV", "NKJV"]);

// Books where <br/> tags represent genuine poetry line breaks.
// Other books may use <br/> for genealogies, lists, or formatting — not poetry.
const POETRY_BOOKS = new Set([
  "job", "psalms", "proverbs", "ecclesiastes", "songofsolomon",
  "isaiah", "jeremiah", "lamentations", "ezekiel", "daniel",
  "hosea", "joel", "amos", "obadiah", "jonah", "micah",
  "nahum", "habakkuk", "zephaniah", "haggai", "zechariah", "malachi",
]);

/** Versions use bolls.life format (uppercase, no prefix). */
function isBollsVersion(version: string): boolean {
  return BOLLS_VERSIONS.has(version);
}

// ── Bundled Bible data (NIV, ESV, NKJV) ─────────────────
// Per-book lazy loading — only parses the book you're reading (~100-500KB)
// instead of the entire Bible (~5MB).
import { getBundledBook } from "../../data/bibles/bundled-books";

function getFromBundle(version: string, book: string, chapter: number): Chapter | null {
  const bookData = getBundledBook(version, book);
  if (!bookData) return null;
  return bookData[chapter] ?? null;
}

/** wldeh API chapter response. */
interface WldehChapterResponse {
  data: Array<{
    book: string;
    chapter: string;
    verse: string;
    text: string;
  }>;
}

/** bolls.life API chapter response (array of verses). */
interface BollsVerse {
  pk: number;
  verse: number;
  text: string;
}

// ── In-memory cache ────────────────────────────────────
// Avoids repeated AsyncStorage reads within the same session.
const memoryCache = new Map<string, Chapter>();

export class BibleAPIClient implements IScriptureProvider {
  private version: string;

  constructor(version = "en-kjv") {
    this.version = version;
  }

  // ── IScriptureProvider ──────────────────────────────────

  /** Synchronously get a chapter if it's in memory cache or bundled data. */
  getChapterSync(book: string, chapter: number): Chapter | null {
    const cacheKey = this.cacheKey(book, chapter);
    const mem = memoryCache.get(cacheKey);
    if (mem) {
      console.log(`[PERF] getChapterSync HIT memory: ${book} ${chapter}`);
      return mem;
    }
    const bundled = getFromBundle(this.version, book, chapter);
    if (bundled) {
      console.log(`[PERF] getChapterSync HIT bundle: ${book} ${chapter}`);
      memoryCache.set(cacheKey, bundled);
      return bundled;
    }
    console.log(`[PERF] getChapterSync MISS: ${book} ${chapter} (version=${this.version})`);
    return null;
  }

  async fetchChapter(book: string, chapter: number): Promise<Chapter> {
    const t0 = Date.now();
    const cacheKey = this.cacheKey(book, chapter);

    // 1. Check in-memory cache (instant)
    const mem = memoryCache.get(cacheKey);
    if (mem) {
      console.log(`[PERF] fetchChapter memory hit: ${book} ${chapter} (${Date.now() - t0}ms)`);
      return mem;
    }

    // 2. Check bundled local data (NIV/ESV/NKJV — instant, offline)
    const bundled = getFromBundle(this.version, book, chapter);
    if (bundled) {
      memoryCache.set(cacheKey, bundled);
      console.log(`[PERF] fetchChapter bundle hit: ${book} ${chapter} (${Date.now() - t0}ms)`);
      return bundled;
    }

    // 3. Check AsyncStorage cache
    const cached = await this.getFromCache(cacheKey);
    if (cached) {
      memoryCache.set(cacheKey, cached);
      console.log(`[PERF] fetchChapter AsyncStorage hit: ${book} ${chapter} (${Date.now() - t0}ms)`);
      return cached;
    }

    // 4. Fetch from network
    console.log(`[PERF] fetchChapter network fetch: ${book} ${chapter}`);
    const result = isBollsVersion(this.version)
      ? await this.fetchFromBolls(book, chapter)
      : await this.fetchFromWldeh(book, chapter);

    memoryCache.set(cacheKey, result);
    await this.saveToCache(cacheKey, result);
    console.log(`[PERF] fetchChapter network done: ${book} ${chapter} (${Date.now() - t0}ms)`);
    return result;
  }

  async fetchVerse(
    book: string,
    chapter: number,
    verse: number
  ): Promise<Verse> {
    const ch = await this.fetchChapter(book, chapter);
    const found = ch.verses.find((v) => v.verse === verse);
    if (!found) {
      throw new Error(`Verse ${verse} not found in ${book} ${chapter}`);
    }
    return found;
  }

  async getAvailableVersions(): Promise<string[]> {
    return [
      "NIV",      // New International Version (bolls.life)
      "ESV",      // English Standard Version (bolls.life)
      "NKJV",     // New King James Version (bolls.life)
      "en-kjv",   // King James Version (wldeh)
      "en-bsb",   // Berean Standard Bible (wldeh)
      "en-web",   // World English Bible (wldeh)
      "en-asv",   // American Standard Version (wldeh)
      "en-bbe",   // Bible in Basic English (wldeh)
      "en-ylt",   // Young's Literal Translation (wldeh)
    ];
  }

  /** Check if a chapter is already available (bundled, memory, or AsyncStorage). */
  async isCached(book: string, chapter: number): Promise<boolean> {
    if (getFromBundle(this.version, book, chapter)) return true;
    const key = this.cacheKey(book, chapter);
    if (memoryCache.has(key)) return true;
    try {
      const raw = await AsyncStorage.getItem(key);
      return raw !== null;
    } catch {
      return false;
    }
  }

  setVersion(version: string): void {
    this.version = version;
  }

  // ── Fetch from wldeh/bible-api CDN ────────────────────

  private async fetchFromWldeh(book: string, chapter: number): Promise<Chapter> {
    const url = `${WLDEH_BASE}/${this.version}/books/${book}/chapters/${chapter}.json`;

    let res: Response;
    try {
      res = await fetch(url);
    } catch {
      throw new Error(
        "You're offline. Connect to the internet to load today's reading."
      );
    }

    if (!res.ok) {
      throw new Error(
        `Bible API error: ${res.status} fetching ${book} ${chapter}`
      );
    }

    const json: WldehChapterResponse = await res.json();

    // Deduplicate (API sometimes returns each verse twice)
    // and strip footnotes/annotations, preserving paragraph markers.
    const seen = new Map<number, Verse>();
    for (const v of json.data) {
      const num = parseInt(v.verse, 10);
      if (!seen.has(num)) {
        const hasParagraph = v.text.includes("¶");
        seen.set(num, {
          verse: num,
          text: this.cleanVerseText(v.text),
          ...(hasParagraph && { paragraphStart: true }),
        });
      }
    }

    const verses = Array.from(seen.values());

    // If the API provided no paragraph markers at all, insert heuristic
    // breaks every ~5-7 verses so the text isn't one giant wall.
    const hasParagraphs = verses.some((v) => v.paragraphStart);
    if (!hasParagraphs && verses.length > 6) {
      this.insertHeuristicParagraphs(verses);
    }

    return {
      book,
      bookDisplay: this.toDisplayName(book),
      chapter,
      verses,
    };
  }

  // ── Fetch from bolls.life API ─────────────────────────

  private async fetchFromBolls(book: string, chapter: number): Promise<Chapter> {
    const bookId = BOOK_SLUG_TO_ID[book];
    if (!bookId) {
      throw new Error(`Unknown book slug: ${book}`);
    }

    const url = `${BOLLS_BASE}/${this.version}/${bookId}/${chapter}/`;

    let res: Response;
    try {
      res = await fetch(url);
    } catch {
      throw new Error(
        "You're offline. Connect to the internet to load today's reading."
      );
    }

    if (!res.ok) {
      throw new Error(
        `Bible API error: ${res.status} fetching ${book} ${chapter}`
      );
    }

    const json: BollsVerse[] = await res.json();

    // Detect poetry chapters: must be a known poetry book AND > 65% of verses
    // have <br/>. Non-poetry books use <br/> for genealogies/lists, not poetry.
    const brCount = json.filter((v) => v.text.includes("<br")).length;
    const isPoetryChapter =
      POETRY_BOOKS.has(book) && json.length > 0 && brCount / json.length > 0.65;

    const verses = json.map((v) => this.parseBollsVerse(v, isPoetryChapter));

    // If bolls.life returned no paragraph markers, insert heuristic breaks.
    const hasParagraphs = verses.some((v) => v.paragraphStart);
    if (!hasParagraphs && verses.length > 6) {
      this.insertHeuristicParagraphs(verses);
    }

    return {
      book,
      bookDisplay: this.toDisplayName(book),
      chapter,
      verses,
    };
  }

  // ── Private helpers ─────────────────────────────────────

  private cacheKey(book: string, chapter: number): string {
    return `${STORAGE_KEYS.SCRIPTURE_CACHE_PREFIX}v${CACHE_VERSION}/${this.version}/${book}/${chapter}`;
  }

  private async getFromCache(key: string): Promise<Chapter | null> {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw) as Chapter;
    } catch {
      return null;
    }
  }

  private async saveToCache(key: string, chapter: Chapter): Promise<void> {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(chapter));
    } catch {
      // Non-fatal — we can always re-fetch.
    }
  }

  /**
   * Strip footnotes/annotations from wldeh API text.
   * KJV: "1.4 the light from…: Heb. ..."
   * BSB: "1:3 Cited in 2 Corinthians 4:6"
   */
  private cleanVerseText(raw: string): string {
    let text = raw;
    text = text.replace(/¶\s*/g, "");
    text = text.replace(/\d+\.\d+\s+\S[\s\S]*$/, "");
    text = text.replace(/\d+:\d+\s+[A-Z][\s\S]*$/, "");
    return text.trim();
  }

  /**
   * Parse a bolls.life verse, extracting section headings from
   * HTML patterns and detecting paragraph starts.
   *
   * Heading detection:
   *   - Explicit HTML tags (<h2-5>, <b>) → always accepted
   *   - "Heading Text<br/>Verse text" → accepted when the text before
   *     <br/> looks like a title: title-case, short (< 80 chars), no
   *     trailing comma/conjunction (which would indicate poetry).
   */
  private parseBollsVerse(v: BollsVerse, isPoetryChapter: boolean): Verse {
    const raw = v.text;
    let heading: string | undefined;
    let text = raw;
    let paragraphStart = false;

    // 1. Explicit HTML heading tags — always accepted
    const hMatch = raw.match(/^<(?:h[2-5]|b)>([^<]+)<\/(?:h[2-5]|b)>\s*(?:<br\s*\/?>)?\s*/i);
    if (hMatch) {
      heading = hMatch[1].trim();
      text = raw.slice(hMatch[0].length);
      paragraphStart = true;
    }

    // 2. <br/> heuristic — detect section headings (skip in poetry chapters
    //    where <br/> is used for line breaks, not headings)
    if (!heading && !isPoetryChapter) {
      const brMatch = raw.match(/^([^<]+?)<br\s*\/?>\s*/i);
      if (brMatch) {
        const candidate = brMatch[1].trim();
        if (this.looksLikeHeading(candidate)) {
          heading = candidate;
          text = raw.slice(brMatch[0].length);
          paragraphStart = true;
        }
      }
    }

    // Detect poetry: only split into lines in poetry chapters
    let poetryLines: string[] | undefined;
    if (isPoetryChapter && text.includes("<br")) {
      const lines = text
        .split(/<br\s*\/?>/i)
        .map((l) => l.replace(/<[^>]*>/g, " ").replace(/\s{2,}/g, " ").trim())
        .filter((l) => l.length > 0);
      if (lines.length > 1) {
        poetryLines = lines;
        text = lines.join(" ");
      } else {
        text = lines[0] ?? "";
      }
    } else {
      // Strip remaining HTML tags
      text = text.replace(/<[^>]*>/g, " ");
      text = text.replace(/\s{2,}/g, " ");
      text = text.trim();
    }

    return {
      verse: v.verse,
      text,
      ...(heading && { heading }),
      ...(paragraphStart && { paragraphStart }),
      ...(poetryLines && { poetryLines }),
    };
  }

  /**
   * Determine if a string before <br/> is a section heading vs poetry.
   *
   * Headings: "Salt and Light", "The Beatitudes", "Murder"
   * Poetry:   "Blessed are those who mourn,", "for they will be comforted."
   *
   * Rules:
   *   - Must be non-empty and < 80 characters
   *   - Must start with an uppercase letter
   *   - Must NOT end with comma, semicolon, or conjunction (poetry pattern)
   *   - Must NOT start with lowercase or a conjunction word (poetry continuation)
   */
  private looksLikeHeading(candidate: string): boolean {
    if (candidate.length === 0 || candidate.length >= 80) return false;
    // Must start with uppercase
    if (!/^[A-Z"]/.test(candidate)) return false;
    // Reject if ends with comma, semicolon — poetry line break
    if (/[,;]\s*$/.test(candidate)) return false;
    // Reject if it looks like a full sentence (ends with period + has many words)
    const words = candidate.split(/\s+/);
    if (candidate.endsWith(".") && words.length > 8) return false;
    // Reject if starts with common poetry continuation words
    const firstWord = words[0].toLowerCase().replace(/[^a-z]/g, "");
    const poetryStarters = new Set(["and", "but", "or", "for", "nor", "yet", "so", "then", "that", "who", "whom", "whose", "which"]);
    if (poetryStarters.has(firstWord)) return false;
    // Accept: short, title-case-ish phrase
    return true;
  }

  /**
   * Insert paragraph breaks every ~5-7 verses when the source API
   * provided none. Tries to break at sentence boundaries.
   */
  private insertHeuristicParagraphs(verses: Verse[]): void {
    let sinceBreak = 0;
    for (let i = 1; i < verses.length; i++) {
      sinceBreak++;
      if (sinceBreak >= 5) {
        // Prefer breaking after a verse that ends with a period or colon
        const prevText = verses[i - 1]?.text ?? "";
        const endsNaturally = /[.!?:;][\s"'\u201d]*$/.test(prevText);
        if (endsNaturally || sinceBreak >= 7) {
          verses[i].paragraphStart = true;
          sinceBreak = 0;
        }
      }
    }
  }

  /** Convert API slug to display name: "1samuel" → "1 Samuel" */
  private toDisplayName(slug: string): string {
    const match = slug.match(/^(\d+)?(.+)$/);
    if (!match) return slug;
    const prefix = match[1] ? `${match[1]} ` : "";
    const name = match[2].charAt(0).toUpperCase() + match[2].slice(1);
    return `${prefix}${name}`;
  }
}
