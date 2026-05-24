// src/services/factory.ts
// ---------------------------------------------------------
// Central factory — returns singleton instances of all
// services. The UI never instantiates anything directly.
// ---------------------------------------------------------

import type { IBibleReadingService } from "../domain/IBibleReadingService";
import type { IScriptureProvider } from "../domain/IScriptureProvider";
import type { ICommentaryService } from "../domain/ICommentaryService";
import type { IChatService } from "../domain/IChatService";
import type { AIProviderType } from "../storage/keys";

import { LocalReadingRepository } from "./local/LocalReadingRepository";
import { BibleAPIClient } from "./scripture/BibleAPIClient";
import { AICommentaryService } from "./commentary/AICommentaryService";
import { AIChatService } from "./chat/AIChatService";
import { StreakTracker } from "./local/StreakTracker";

// ── Singletons ────────────────────────────────────────────

let readingService: IBibleReadingService | null = null;
let scriptureProvider: IScriptureProvider | null = null;
let commentaryService: AICommentaryService | null = null;
let chatService: AIChatService | null = null;
let streakTracker: StreakTracker | null = null;

// ── Reading Service ───────────────────────────────────────

export function getReadingService(): IBibleReadingService {
  if (!readingService) {
    readingService = new LocalReadingRepository();
  }
  return readingService;
}

// ── Scripture Provider ────────────────────────────────────

export function getScriptureProvider(): IScriptureProvider {
  if (!scriptureProvider) {
    scriptureProvider = new BibleAPIClient("NIV");
  }
  return scriptureProvider;
}

// ── Commentary Service ────────────────────────────────────

export function getCommentaryService(): ICommentaryService & {
  setApiKey(key: string): void;
  setActiveProvider(p: AIProviderType): void;
  getActiveProvider(): AIProviderType;
  setProviderKey(p: AIProviderType, key: string): void;
  getProviderKey(p: AIProviderType): string | null;
  setProviderModel(p: AIProviderType, model: string): void;
  getProviderModel(p: AIProviderType): string;
} {
  if (!commentaryService) {
    commentaryService = new AICommentaryService();
  }
  return commentaryService;
}

// ── Chat Service ────────────────────────────────────────

export function getChatService(): IChatService {
  if (!chatService) {
    chatService = new AIChatService();
  }
  return chatService;
}

// ── Streak Tracker ──────────────────────────────────────

export function getStreakTracker(): StreakTracker {
  if (!streakTracker) {
    streakTracker = new StreakTracker();
  }
  return streakTracker;
}

// ── Test helpers ──────────────────────────────────────────

export function resetAllServices(): void {
  readingService = null;
  scriptureProvider = null;
  commentaryService = null;
  chatService = null;
  streakTracker = null;
}
