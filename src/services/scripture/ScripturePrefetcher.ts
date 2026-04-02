// src/services/scripture/ScripturePrefetcher.ts
// ---------------------------------------------------------
// Background prefetcher that downloads all Bible chapters
// for specified versions and stores them in AsyncStorage.
//
// Designed to run without blocking the UI:
//   - Rate-limited (small delay between fetches)
//   - Skips already-cached chapters
//   - Persists progress so it can resume after app restart
//   - Emits progress via a listener pattern
// ---------------------------------------------------------

import AsyncStorage from "@react-native-async-storage/async-storage";
import { BibleAPIClient } from "./BibleAPIClient";
import { BOOKS } from "../../data/reading-plan";
import { STORAGE_KEYS } from "../../storage/keys";

// ── Types ──────────────────────────────────────────────

export interface PrefetchProgress {
  /** Total chapters across all versions. */
  total: number;
  /** Chapters already cached (skipped + freshly fetched). */
  done: number;
  /** Currently downloading version (e.g. "NIV"). */
  currentVersion: string;
  /** Currently downloading book name (e.g. "Genesis"). */
  currentBook: string;
  /** Whether prefetching is actively running. */
  running: boolean;
  /** Error message if the last fetch failed, null otherwise. */
  error: string | null;
}

type ProgressListener = (progress: PrefetchProgress) => void;

// ── Constants ──────────────────────────────────────────

/** Versions to prefetch. */
const PREFETCH_VERSIONS = ["NIV", "ESV", "NKJV"];

/** Delay between network fetches (ms) to avoid hammering APIs. */
const FETCH_DELAY_MS = 150;

/** Delay after an error before retrying. */
const ERROR_DELAY_MS = 3000;

/** Max consecutive errors before stopping. */
const MAX_CONSECUTIVE_ERRORS = 10;

// ── Build chapter list ─────────────────────────────────

interface ChapterEntry {
  bookKey: string;
  bookName: string;
  chapter: number;
}

function buildChapterList(): ChapterEntry[] {
  const list: ChapterEntry[] = [];
  for (const book of BOOKS) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      list.push({ bookKey: book.key, bookName: book.name, chapter: ch });
    }
  }
  return list;
}

const ALL_CHAPTERS = buildChapterList();
const TOTAL_PER_VERSION = ALL_CHAPTERS.length; // 1,189

// ── Prefetcher ─────────────────────────────────────────

class ScripturePrefetcher {
  private listeners = new Set<ProgressListener>();
  private running = false;
  private abortRequested = false;

  private progress: PrefetchProgress = {
    total: PREFETCH_VERSIONS.length * TOTAL_PER_VERSION,
    done: 0,
    currentVersion: "",
    currentBook: "",
    running: false,
    error: null,
  };

  // ── Listener management ────────────────────────────

  subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.progress);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const fn of this.listeners) fn(this.progress);
  }

  // ── Public API ─────────────────────────────────────

  getProgress(): PrefetchProgress {
    return this.progress;
  }

  isRunning(): boolean {
    return this.running;
  }

  /** Start prefetching all versions in the background. */
  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.abortRequested = false;
    this.progress.running = true;
    this.progress.error = null;
    this.emit();

    try {
      await this.prefetchAll();
    } finally {
      this.running = false;
      this.progress.running = false;
      this.emit();
    }
  }

  /** Request the prefetcher to stop after the current fetch. */
  stop(): void {
    this.abortRequested = true;
  }

  // ── Core logic ─────────────────────────────────────

  private async prefetchAll(): Promise<void> {
    // Load saved progress
    const saved = await this.loadProgress();

    let totalDone = 0;

    for (const version of PREFETCH_VERSIONS) {
      if (this.abortRequested) return;

      const client = new BibleAPIClient(version);
      client.setVersion(version);

      const startIndex = saved[version] ?? 0;

      // Count chapters already done for previous versions
      // and already-done chapters for this version
      this.progress.currentVersion = version;

      for (let i = 0; i < ALL_CHAPTERS.length; i++) {
        if (this.abortRequested) return;

        const ch = ALL_CHAPTERS[i];
        this.progress.currentBook = ch.bookName;

        if (i < startIndex) {
          // Already prefetched in a previous run
          totalDone++;
          this.progress.done = totalDone;
          continue;
        }

        // Check if already cached (e.g. user read this chapter)
        const alreadyCached = await client.isCached(ch.bookKey, ch.chapter);
        if (alreadyCached) {
          totalDone++;
          this.progress.done = totalDone;
          // Save progress periodically (every 50 chapters)
          if (i % 50 === 0) {
            saved[version] = i + 1;
            await this.saveProgress(saved);
            this.emit();
          }
          continue;
        }

        // Fetch from network
        let consecutiveErrors = 0;
        let success = false;
        while (!success && consecutiveErrors < MAX_CONSECUTIVE_ERRORS) {
          if (this.abortRequested) return;
          try {
            await client.fetchChapter(ch.bookKey, ch.chapter);
            success = true;
            consecutiveErrors = 0;
            this.progress.error = null;
          } catch (err) {
            consecutiveErrors++;
            this.progress.error = err instanceof Error ? err.message : "Fetch failed";
            this.emit();
            await this.delay(ERROR_DELAY_MS);
          }
        }

        if (!success) {
          // Too many consecutive errors — stop
          this.progress.error = `Stopped after ${MAX_CONSECUTIVE_ERRORS} consecutive errors`;
          this.emit();
          return;
        }

        totalDone++;
        this.progress.done = totalDone;

        // Save progress every 10 chapters
        if (i % 10 === 0) {
          saved[version] = i + 1;
          await this.saveProgress(saved);
        }

        this.emit();
        await this.delay(FETCH_DELAY_MS);
      }

      // Mark version complete
      saved[version] = ALL_CHAPTERS.length;
      await this.saveProgress(saved);
    }

    // All done
    this.progress.done = this.progress.total;
    this.emit();
  }

  // ── Persistence ────────────────────────────────────

  private async loadProgress(): Promise<Record<string, number>> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.PREFETCH_PROGRESS);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {};
  }

  private async saveProgress(data: Record<string, number>): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.PREFETCH_PROGRESS, JSON.stringify(data));
    } catch {
      // Non-fatal
    }
  }

  // ── Helpers ────────────────────────────────────────

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// ── Singleton ────────────────────────────────────────

let instance: ScripturePrefetcher | null = null;

export function getScripturePrefetcher(): ScripturePrefetcher {
  if (!instance) {
    instance = new ScripturePrefetcher();
  }
  return instance;
}
