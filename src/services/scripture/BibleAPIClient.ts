// src/services/scripture/BibleAPIClient.ts
// ---------------------------------------------------------
// Fetches Bible text from two sources:
//   - wldeh/bible-api (CDN) for public-domain translations
//   - bolls.life API for NIV, ESV, and other copyrighted ones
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
const CACHE_VERSION = 4;

// Versions served by bolls.life (uses book IDs 1-66).
const BOLLS_VERSIONS = new Set(["NIV", "ESV"]);

/** Versions use bolls.life format (uppercase, no prefix). */
function isBollsVersion(version: string): boolean {
  return BOLLS_VERSIONS.has(version);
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

export class BibleAPIClient implements IScriptureProvider {
  private version: string;

  constructor(version = "en-kjv") {
    this.version = version;
  }

  // ── IScriptureProvider ──────────────────────────────────

  async fetchChapter(book: string, chapter: number): Promise<Chapter> {
    const cacheKey = this.cacheKey(book, chapter);
    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached;

    const result = isBollsVersion(this.version)
      ? await this.fetchFromBolls(book, chapter)
      : await this.fetchFromWldeh(book, chapter);

    await this.saveToCache(cacheKey, result);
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
      "en-kjv",   // King James Version (wldeh)
      "en-bsb",   // Berean Standard Bible (wldeh)
      "en-web",   // World English Bible (wldeh)
      "en-asv",   // American Standard Version (wldeh)
      "en-bbe",   // Bible in Basic English (wldeh)
      "en-ylt",   // Young's Literal Translation (wldeh)
    ];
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

    const verses = json.map((v, i) =>
      this.parseBollsVerse(v, i > 0 ? json[i - 1]?.text : undefined)
    );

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
   * bolls.life patterns:
   *   - "Heading Text<br/>Verse text" → section heading + paragraph start
   *   - "<br/>" within text → poetry line break (not paragraph)
   *   - Verse starting with uppercase after period → possible paragraph start
   */
  private parseBollsVerse(v: BollsVerse, prevText?: string): Verse {
    const raw = v.text;
    let heading: string | undefined;
    let text = raw;
    let paragraphStart = false;

    // Detect section headings: text before first <br/> that looks like a title
    const brMatch = raw.match(/^([^<]+)<br\s*\/?>/i);
    if (brMatch) {
      const candidate = brMatch[1].trim();
      // Heading heuristic: short, no quotes, mostly title-case words
      if (
        candidate.length < 80 &&
        candidate.length > 2 &&
        !candidate.includes("\u201c") &&
        !candidate.includes('"') &&
        !candidate.includes("\u2018") &&
        /^[A-Z]/.test(candidate)
      ) {
        heading = candidate;
        text = raw.slice(brMatch[0].length);
        paragraphStart = true;
      }
    }

    // Also detect <h3>, <h4>, <b> wrapped headings
    if (!heading) {
      const hMatch = raw.match(/^<(?:h[2-5]|b)>([^<]+)<\/(?:h[2-5]|b)>\s*(?:<br\s*\/?>)?\s*/i);
      if (hMatch) {
        heading = hMatch[1].trim();
        text = raw.slice(hMatch[0].length);
        paragraphStart = true;
      }
    }

    // Strip remaining HTML tags
    text = text.replace(/<[^>]*>/g, " ");
    text = text.replace(/\s{2,}/g, " ");
    text = text.trim();

    return {
      verse: v.verse,
      text,
      ...(heading && { heading }),
      ...(paragraphStart && { paragraphStart }),
    };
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
