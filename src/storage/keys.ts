// src/storage/keys.ts
// ─────────────────────────────────────────────────────────
// Single source of truth for all AsyncStorage keys.
// ─────────────────────────────────────────────────────────

export const STORAGE_KEYS = {
  COMPLETED_DAYS: "@doomguard/completedDays",
  START_DATE: "@doomguard/planStartDate",
  SCRIPTURE_CACHE_PREFIX: "@scripture/",
  COMMENTARY_CACHE_PREFIX: "@commentary/",
  STREAK_DATA: "@doomguard/streakData",
  BIBLE_VERSION: "@doomguard/bibleVersion",
  FONT_SIZE: "@doomguard/fontSize",
  INSTAGRAM_THEME: "@doomguard/instagramTheme",
  READING_MODE: "@doomguard/readingMode",

  // AI provider keys (all saved, one active at a time)
  AI_PROVIDER: "@doomguard/aiProvider",
  ANTHROPIC_API_KEY: "@doomguard/anthropicApiKey",
  AI_ANTHROPIC_MODEL: "@doomguard/anthropicModel",
  AI_OPENAI_KEY: "@doomguard/openaiApiKey",
  AI_OPENAI_MODEL: "@doomguard/openaiModel",
  AI_GEMINI_KEY: "@doomguard/geminiApiKey",
  AI_GEMINI_MODEL: "@doomguard/geminiModel",
} as const;

export type AIProviderType = "anthropic" | "openai" | "gemini";
