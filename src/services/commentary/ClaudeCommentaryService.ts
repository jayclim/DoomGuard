// src/services/commentary/ClaudeCommentaryService.ts
// ─────────────────────────────────────────────────────────
// Generates contextual Bible study notes using Claude.
//
// This calls the Anthropic Messages API directly from the
// app. The user provides their own API key in Settings.
//
// Commentary is cached per-chapter in AsyncStorage, so
// each chapter is only ever generated ONCE.
//
// If no API key is configured, isAvailable() returns false
// and the UI hides the "Explain" button.
// ─────────────────────────────────────────────────────────

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ICommentaryService } from "../../domain/ICommentaryService";
import type { Commentary, Chapter } from "../../domain/models";
import { STORAGE_KEYS } from "../../storage/keys";

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-sonnet-4-20250514";

export class ClaudeCommentaryService implements ICommentaryService {
  private apiKey: string | null = null;

  constructor(apiKey?: string) {
    this.apiKey = apiKey ?? null;
  }

  setApiKey(key: string): void {
    this.apiKey = key;
  }

  isAvailable(): boolean {
    return this.apiKey !== null && this.apiKey.length > 0;
  }

  // ── Full chapter commentary ─────────────────────────────

  async getCommentary(chapter: Chapter): Promise<Commentary> {
    // 1. Check cache.
    const cacheKey = `${STORAGE_KEYS.COMMENTARY_CACHE_PREFIX}${chapter.book}/${chapter.chapter}`;
    const cached = await this.getFromCache<Commentary>(cacheKey);
    if (cached) return cached;

    if (!this.isAvailable()) {
      throw new Error("Commentary unavailable: no API key configured.");
    }

    // 2. Build the scripture text to send.
    const scriptureText = chapter.verses
      .map((v) => `${v.verse}. ${v.text}`)
      .join("\n");

    // 3. Call Claude.
    const prompt = `You are a knowledgeable, warm Bible study guide. Analyze the following chapter and respond ONLY with valid JSON (no markdown, no backticks) matching this exact shape:

{
  "summary": "A 2-3 sentence overview of this chapter's narrative or message.",
  "context": "Historical and cultural background that helps the reader understand this passage. Who wrote it, when, to whom, and why it matters.",
  "themes": ["Theme 1", "Theme 2", "Theme 3"],
  "application": "A reflective SOAP-style prompt: how might this passage apply to a modern reader's life? Ask a thoughtful question.",
  "crossReferences": ["Book Chapter:Verse", "Book Chapter:Verse"]
}

Chapter: ${chapter.bookDisplay} ${chapter.chapter}

Scripture:
${scriptureText}`;

    const raw = await this.callClaude(prompt);
    const parsed = this.parseJSON<Omit<Commentary, "book" | "chapter">>(raw);

    const result: Commentary = {
      book: chapter.book,
      chapter: chapter.chapter,
      ...parsed,
    };

    // 4. Cache it.
    await this.saveToCache(cacheKey, result);

    return result;
  }

  // ── Verse-level explanation ─────────────────────────────

  async explainVerses(
    chapter: Chapter,
    verseStart: number,
    verseEnd: number
  ): Promise<string> {
    if (!this.isAvailable()) {
      throw new Error("Commentary unavailable: no API key configured.");
    }

    const verses = chapter.verses.filter(
      (v) => v.verse >= verseStart && v.verse <= verseEnd
    );

    const text = verses.map((v) => `${v.verse}. ${v.text}`).join("\n");

    const prompt = `You are a warm, knowledgeable Bible study guide. Explain the following verse(s) from ${chapter.bookDisplay} ${chapter.chapter} in plain, accessible language. Include any relevant historical context, the meaning of key words or phrases, and how it connects to the broader chapter and biblical narrative. Keep it concise — 3-5 sentences.

Verses:
${text}`;

    return this.callClaude(prompt);
  }

  // ── Anthropic API call ──────────────────────────────────

  private async callClaude(userMessage: string): Promise<string> {
    let response: Response;
    try {
      response = await fetch(ANTHROPIC_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": this.apiKey!,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 1024,
          messages: [{ role: "user", content: userMessage }],
        }),
      });
    } catch {
      throw new Error(
        "Unable to reach the AI service. Check your internet connection and try again."
      );
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Anthropic API error ${response.status}: ${errorText}`);
    }

    const data = await response.json();

    // Extract text from the response content blocks.
    const text = data.content
      .filter((block: { type: string }) => block.type === "text")
      .map((block: { text: string }) => block.text)
      .join("\n");

    return text;
  }

  // ── JSON parsing with fallback ──────────────────────────

  private parseJSON<T>(raw: string): T {
    // Strip markdown fences if Claude wrapped them despite instructions.
    const cleaned = raw.replace(/```json\s?|```/g, "").trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      // If JSON parsing fails, return a fallback structure.
      return {
        summary: raw,
        context: "",
        themes: [],
        application: "",
        crossReferences: [],
      } as unknown as T;
    }
  }

  // ── AsyncStorage cache ──────────────────────────────────

  private async getFromCache<T>(key: string): Promise<T | null> {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private async saveToCache<T>(key: string, data: T): Promise<void> {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Non-fatal.
    }
  }
}
