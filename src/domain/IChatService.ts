// src/domain/IChatService.ts
// ─────────────────────────────────────────────────────────
// Interface for conversational AI Bible chat.
// ─────────────────────────────────────────────────────────

import type { ChatMessage, ChatContext } from "./models";

export interface IChatService {
  /**
   * Send a user message and get an assistant response.
   * @param userMessage  The user's message text
   * @param history      Previous messages in the conversation
   * @param context      Optional reading context (current chapter)
   * @returns The assistant's response text
   */
  sendMessage(
    userMessage: string,
    history: ChatMessage[],
    context?: ChatContext
  ): Promise<string>;

  /**
   * Send a user message and stream the assistant response token-by-token.
   * @param onChunk  Called with each incremental text fragment as it arrives.
   * @returns The full accumulated response text once streaming completes.
   */
  sendMessageStream(
    userMessage: string,
    history: ChatMessage[],
    onChunk: (text: string) => void,
    context?: ChatContext
  ): Promise<string>;

  /** Whether the chat service is configured (has API key for active provider). */
  isAvailable(): boolean;
}
