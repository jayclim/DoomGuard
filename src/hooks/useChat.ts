// src/hooks/useChat.ts
// ---------------------------------------------------------
// Chat state + AsyncStorage persistence.
// Module-level listener pattern for cross-component sync.
// Supports streaming responses with throttled UI updates.
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ChatMessage, ChatContext } from "../domain/models";
import { STORAGE_KEYS } from "../storage/keys";
import { getChatService } from "../services/factory";

type Listener = () => void;
const listeners = new Set<Listener>();

let messages: ChatMessage[] = [];
let loading = false;
let error: string | null = null;
let loaded = false;
let streamingContent: string | null = null;

// ── Throttled notify ────────────────────────────────────

let lastNotifyTime = 0;
const NOTIFY_THROTTLE_MS = 80;

function notify() {
  listeners.forEach((fn) => fn());
}

function throttledNotify() {
  const now = Date.now();
  if (now - lastNotifyTime >= NOTIFY_THROTTLE_MS) {
    lastNotifyTime = now;
    notify();
  }
}

// ── Persistence ─────────────────────────────────────────

async function loadMessages(): Promise<void> {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CHAT_MESSAGES);
    if (raw) {
      messages = JSON.parse(raw) as ChatMessage[];
    }
  } catch {
    // Non-fatal
  }
  loaded = true;
}

async function persistMessages(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.CHAT_MESSAGES, JSON.stringify(messages));
  } catch {
    // Non-fatal
  }
}

export function useChat() {
  const [, forceUpdate] = useState(0);

  useEffect(() => {
    loadMessages().then(() => forceUpdate((n) => n + 1));
    const listener: Listener = () => forceUpdate((n) => n + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const sendMessage = useCallback(async (text: string, context?: ChatContext) => {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text.trim(),
      timestamp: Date.now(),
      context,
    };

    // Add user message + empty assistant placeholder
    const placeholderId = `assistant-${Date.now()}`;
    const placeholder: ChatMessage = {
      id: placeholderId,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
    };

    messages = [...messages, userMsg, placeholder];
    loading = true;
    streamingContent = "";
    error = null;
    notify();

    try {
      const svc = getChatService();
      const fullText = await svc.sendMessageStream(
        text.trim(),
        // History excludes current user msg + placeholder
        messages.slice(0, -2),
        (chunk) => {
          streamingContent = (streamingContent ?? "") + chunk;
          // Update the placeholder content
          const idx = messages.findIndex((m) => m.id === placeholderId);
          if (idx >= 0) {
            messages = [...messages];
            messages[idx] = { ...messages[idx], content: streamingContent! };
          }
          throttledNotify();
        },
        context
      );

      // Finalize with complete text
      const idx = messages.findIndex((m) => m.id === placeholderId);
      if (idx >= 0) {
        messages = [...messages];
        messages[idx] = { ...messages[idx], content: fullText };
      }
      loading = false;
      streamingContent = null;
      notify();
      await persistMessages();
    } catch (err) {
      // Remove placeholder on error
      messages = messages.filter((m) => m.id !== placeholderId);
      loading = false;
      streamingContent = null;
      error = err instanceof Error ? err.message : "Something went wrong.";
      notify();
    }
  }, []);

  const clearChat = useCallback(async () => {
    messages = [];
    loading = false;
    error = null;
    streamingContent = null;
    notify();
    try {
      await AsyncStorage.removeItem(STORAGE_KEYS.CHAT_MESSAGES);
    } catch {
      // Non-fatal
    }
  }, []);

  return {
    messages,
    loading,
    error,
    streamingContent,
    sendMessage,
    clearChat,
    isAvailable: getChatService().isAvailable(),
  };
}
