// src/services/commentary/AICommentaryService.ts
// ---------------------------------------------------------
// Multi-provider AI commentary service.
//
// Supports Anthropic (Claude), OpenAI (GPT), and Google
// (Gemini). All three API keys can be saved simultaneously;
// the user picks an active provider. The UI doesn't know
// or care which provider is active — ICommentaryService
// interface is unchanged.
// ---------------------------------------------------------

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ICommentaryService } from "../../domain/ICommentaryService";
import type { Commentary, Chapter } from "../../domain/models";
import type { AIProviderType } from "../../storage/keys";
import { STORAGE_KEYS } from "../../storage/keys";

// ── Provider constants ──────────────────────────────────

const PROVIDER_DEFAULTS: Record<AIProviderType, { model: string; url: string }> = {
  anthropic: {
    model: "claude-sonnet-4-20250514",
    url: "https://api.anthropic.com/v1/messages",
  },
  openai: {
    model: "gpt-4o",
    url: "https://api.openai.com/v1/chat/completions",
  },
  gemini: {
    model: "gemini-2.5-flash",
    url: "https://generativelanguage.googleapis.com/v1beta/models",
  },
};

export class AICommentaryService implements ICommentaryService {
  private provider: AIProviderType = "anthropic";

  private keys: Record<AIProviderType, string | null> = {
    anthropic: null,
    openai: null,
    gemini: null,
  };

  private models: Record<AIProviderType, string> = {
    anthropic: PROVIDER_DEFAULTS.anthropic.model,
    openai: PROVIDER_DEFAULTS.openai.model,
    gemini: PROVIDER_DEFAULTS.gemini.model,
  };

  // ── Provider configuration ────────────────────────────

  setActiveProvider(p: AIProviderType): void {
    this.provider = p;
  }

  getActiveProvider(): AIProviderType {
    return this.provider;
  }

  setProviderKey(p: AIProviderType, key: string): void {
    this.keys[p] = key;
  }

  getProviderKey(p: AIProviderType): string | null {
    return this.keys[p];
  }

  setProviderModel(p: AIProviderType, model: string): void {
    this.models[p] = model;
  }

  getProviderModel(p: AIProviderType): string {
    return this.models[p];
  }

  /** Backward-compat: sets the Anthropic key. */
  setApiKey(key: string): void {
    this.keys.anthropic = key;
  }

  isAvailable(): boolean {
    const key = this.keys[this.provider];
    return key !== null && key.length > 0;
  }

  // ── Full chapter commentary ───────────────────────────

  async getCommentary(chapter: Chapter): Promise<Commentary> {
    const cacheKey = `${STORAGE_KEYS.COMMENTARY_CACHE_PREFIX}${chapter.book}/${chapter.chapter}`;
    const cached = await this.getFromCache<Commentary>(cacheKey);
    if (cached) return cached;

    if (!this.isAvailable()) {
      throw new Error("Commentary unavailable: no API key configured.");
    }

    const scriptureText = chapter.verses
      .map((v) => `${v.verse}. ${v.text}`)
      .join("\n");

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

    const raw = await this.callAI(prompt);
    const parsed = this.parseJSON<Omit<Commentary, "book" | "chapter">>(raw);

    const result: Commentary = {
      book: chapter.book,
      chapter: chapter.chapter,
      ...parsed,
    };

    await this.saveToCache(cacheKey, result);
    return result;
  }

  // ── Verse-level explanation ───────────────────────────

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

    return this.callAI(prompt);
  }

  // ── Provider-agnostic AI call ─────────────────────────

  private async callAI(userMessage: string): Promise<string> {
    switch (this.provider) {
      case "anthropic":
        return this.callAnthropic(userMessage);
      case "openai":
        return this.callOpenAI(userMessage);
      case "gemini":
        return this.callGemini(userMessage);
    }
  }

  // ── Anthropic (Claude) ────────────────────────────────

  private async callAnthropic(userMessage: string): Promise<string> {
    const key = this.keys.anthropic!;
    const model = this.models.anthropic;
    let response: Response;

    try {
      response = await fetch(PROVIDER_DEFAULTS.anthropic.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          messages: [{ role: "user", content: userMessage }],
        }),
      });
    } catch {
      throw new Error("Unable to reach Anthropic. Check your internet connection.");
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Anthropic API error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    return data.content
      .filter((block: { type: string }) => block.type === "text")
      .map((block: { text: string }) => block.text)
      .join("\n");
  }

  // ── OpenAI (GPT) ─────────────────────────────────────

  private async callOpenAI(userMessage: string): Promise<string> {
    const key = this.keys.openai!;
    const model = this.models.openai;
    let response: Response;

    try {
      response = await fetch(PROVIDER_DEFAULTS.openai.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          messages: [{ role: "user", content: userMessage }],
        }),
      });
    } catch {
      throw new Error("Unable to reach OpenAI. Check your internet connection.");
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenAI API error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? "";
  }

  // ── Google (Gemini) ───────────────────────────────────

  private async callGemini(userMessage: string): Promise<string> {
    const key = this.keys.gemini!;
    const model = this.models.gemini;
    const url = `${PROVIDER_DEFAULTS.gemini.url}/${model}:generateContent?key=${key}`;
    let response: Response;

    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: userMessage }] }],
          generationConfig: { maxOutputTokens: 1024 },
        }),
      });
    } catch {
      throw new Error("Unable to reach Gemini. Check your internet connection.");
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini API error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  }

  // ── JSON parsing with fallback ────────────────────────

  private parseJSON<T>(raw: string): T {
    const cleaned = raw.replace(/```json\s?|```/g, "").trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      return {
        summary: raw,
        context: "",
        themes: [],
        application: "",
        crossReferences: [],
      } as unknown as T;
    }
  }

  // ── AsyncStorage cache ────────────────────────────────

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
