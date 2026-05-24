// src/services/chat/AIChatService.ts
// ─────────────────────────────────────────────────────────
// Multi-provider conversational AI chat for Bible study.
// Reads provider config (keys, models, active provider)
// from the commentary service singleton — no duplicate
// key management.
// ─────────────────────────────────────────────────────────

import type { IChatService } from "../../domain/IChatService";
import type { ChatMessage, ChatContext } from "../../domain/models";
import type { AIProviderType } from "../../storage/keys";
import { getCommentaryService } from "../factory";

// ── Constants ────────────────────────────────────────────

const MAX_HISTORY = 20;
// Anthropic requires max_tokens; set high so responses are never truncated.
// OpenAI and Gemini omit the limit entirely (provider defaults apply).
const ANTHROPIC_MAX_TOKENS = 16384;

const SYSTEM_PROMPT = `You are a knowledgeable, warm Bible study companion inside a Bible reading app. You help users understand scripture, explore theological questions, and discuss points of debate within Christianity.

Important: Always assume the user's questions are in a biblical context. If they ask about a topic, animal, place, person, or concept, first consider its biblical meaning, references, and significance. For example, "sea cows" refers to the animal skins mentioned in Exodus and Numbers (תְּחָשִׁים / tachash), not a general zoology question. Only address non-biblical angles if the user explicitly asks.

Rules:
- Keep responses concise and focused. Aim for short, clear answers. Only elaborate when the user asks for more detail.
- When citing scripture, ALWAYS use this exact format: quote the verse text, then cite in double brackets, e.g.: "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life." [[John 3:16]]
- Always include the actual verse text when referencing scripture — never just the reference alone.
- When discussing theological debates, present multiple major perspectives fairly (e.g., Calvinist vs. Arminian, Catholic vs. Protestant views).
- Be conversational, thoughtful, and accessible. Avoid academic jargon unless the user uses it first.
- If you're unsure about a specific verse's exact wording, say so rather than fabricating text.`;

const PROVIDER_URLS: Record<AIProviderType, string> = {
  anthropic: "https://api.anthropic.com/v1/messages",
  openai: "https://api.openai.com/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/models",
};

// ── SSE streaming helper ─────────────────────────────────

type ChunkParser = (jsonData: string) => string | null;

/**
 * Process SSE lines from a text buffer.
 * Returns any incomplete trailing line to carry over.
 */
function processSSEBuffer(
  buffer: string,
  parseChunk: ChunkParser,
  onChunk: (text: string) => void,
  accumulated: { value: string }
): string {
  const lines = buffer.split("\n");
  // Last element may be an incomplete line — carry it over
  const remainder = lines.pop() ?? "";

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) continue;
    const data = trimmed.slice(5).trim();
    if (data === "[DONE]") continue;
    try {
      const text = parseChunk(data);
      if (text) {
        accumulated.value += text;
        onChunk(text);
      }
    } catch {
      // Skip malformed JSON chunks
    }
  }

  return remainder;
}

/**
 * Stream an SSE response using fetch + ReadableStream.
 */
async function streamSSE(
  url: string,
  headers: Record<string, string>,
  body: string,
  parseChunk: ChunkParser,
  onChunk: (text: string) => void
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body,
      // @ts-expect-error React Native specific option for text streaming
      reactNative: { textStreaming: true },
    });
  } catch {
    throw new Error("Network error. Check your internet connection.");
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API error ${response.status}: ${errorText}`);
  }

  const accumulated = { value: "" };
  let lineBuffer = "";

  const reader = response.body?.getReader();
  if (!reader) {
    // Fallback: no streaming support — read full response
    const text = await response.text();
    lineBuffer = text;
    processSSEBuffer(lineBuffer + "\n", parseChunk, onChunk, accumulated);
    return accumulated.value;
  }

  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    lineBuffer += chunk;
    lineBuffer = processSSEBuffer(lineBuffer, parseChunk, onChunk, accumulated);
  }

  // Process any remaining buffered data
  if (lineBuffer.trim()) {
    processSSEBuffer(lineBuffer + "\n", parseChunk, onChunk, accumulated);
  }

  return accumulated.value;
}

// ── Service ──────────────────────────────────────────────

export class AIChatService implements IChatService {
  isAvailable(): boolean {
    return getCommentaryService().isAvailable();
  }

  private getConfig(context?: ChatContext) {
    const svc = getCommentaryService();
    if (!svc.isAvailable()) {
      throw new Error("Chat unavailable: no API key configured.");
    }

    const provider = svc.getActiveProvider();
    const key = svc.getProviderKey(provider)!;
    const model = svc.getProviderModel(provider);

    let system = SYSTEM_PROMPT;
    if (context?.bookDisplay && context.chapter) {
      system += `\n\nThe user is currently reading ${context.bookDisplay} ${context.chapter}.`;
      if (context.verseText) {
        system += ` Here is the passage:\n${context.verseText}`;
      }
    }

    return { provider, key, model, system };
  }

  // ── Non-streaming (kept for backward compatibility) ────

  async sendMessage(
    userMessage: string,
    history: ChatMessage[],
    context?: ChatContext
  ): Promise<string> {
    const { provider, key, model, system } = this.getConfig(context);
    const trimmed = history.slice(-MAX_HISTORY);

    switch (provider) {
      case "anthropic":
        return this.callAnthropic(key, model, system, trimmed, userMessage);
      case "openai":
        return this.callOpenAI(key, model, system, trimmed, userMessage);
      case "gemini":
        return this.callGemini(key, model, system, trimmed, userMessage);
    }
  }

  // ── Streaming ──────────────────────────────────────────

  async sendMessageStream(
    userMessage: string,
    history: ChatMessage[],
    onChunk: (text: string) => void,
    context?: ChatContext
  ): Promise<string> {
    const { provider, key, model, system } = this.getConfig(context);
    const trimmed = history.slice(-MAX_HISTORY);

    switch (provider) {
      case "anthropic":
        return this.streamAnthropic(key, model, system, trimmed, userMessage, onChunk);
      case "openai":
        return this.streamOpenAI(key, model, system, trimmed, userMessage, onChunk);
      case "gemini":
        return this.streamGemini(key, model, system, trimmed, userMessage, onChunk);
    }
  }

  // ── Anthropic (non-streaming) ──────────────────────────

  private async callAnthropic(
    key: string,
    model: string,
    system: string,
    history: ChatMessage[],
    userMessage: string
  ): Promise<string> {
    const messages = [
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: userMessage },
    ];

    let response: Response;
    try {
      response = await fetch(PROVIDER_URLS.anthropic, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({ model, max_tokens: ANTHROPIC_MAX_TOKENS, system, messages }),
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

  // ── Anthropic (streaming) ──────────────────────────────

  private streamAnthropic(
    key: string,
    model: string,
    system: string,
    history: ChatMessage[],
    userMessage: string,
    onChunk: (text: string) => void
  ): Promise<string> {
    const messages = [
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: userMessage },
    ];

    return streamSSE(
      PROVIDER_URLS.anthropic,
      {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      JSON.stringify({ model, max_tokens: ANTHROPIC_MAX_TOKENS, system, messages, stream: true }),
      (jsonData) => {
        const parsed = JSON.parse(jsonData);
        if (parsed.type === "content_block_delta" && parsed.delta?.text) {
          return parsed.delta.text;
        }
        return null;
      },
      onChunk
    );
  }

  // ── OpenAI (non-streaming) ─────────────────────────────

  private async callOpenAI(
    key: string,
    model: string,
    system: string,
    history: ChatMessage[],
    userMessage: string
  ): Promise<string> {
    const messages = [
      { role: "system" as const, content: system },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: userMessage },
    ];

    let response: Response;
    try {
      response = await fetch(PROVIDER_URLS.openai, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({ model, messages }),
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

  // ── OpenAI (streaming) ─────────────────────────────────

  private streamOpenAI(
    key: string,
    model: string,
    system: string,
    history: ChatMessage[],
    userMessage: string,
    onChunk: (text: string) => void
  ): Promise<string> {
    const messages = [
      { role: "system" as const, content: system },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: userMessage },
    ];

    return streamSSE(
      PROVIDER_URLS.openai,
      {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      JSON.stringify({ model, messages, stream: true }),
      (jsonData) => {
        const parsed = JSON.parse(jsonData);
        return parsed.choices?.[0]?.delta?.content ?? null;
      },
      onChunk
    );
  }

  // ── Gemini (non-streaming) ─────────────────────────────

  private async callGemini(
    key: string,
    model: string,
    system: string,
    history: ChatMessage[],
    userMessage: string
  ): Promise<string> {
    const url = `${PROVIDER_URLS.gemini}/${model}:generateContent?key=${key}`;

    const contents = [
      ...history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: [{ text: userMessage }] },
    ];

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: {},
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

  // ── Gemini (streaming) ─────────────────────────────────

  private streamGemini(
    key: string,
    model: string,
    system: string,
    history: ChatMessage[],
    userMessage: string,
    onChunk: (text: string) => void
  ): Promise<string> {
    const url = `${PROVIDER_URLS.gemini}/${model}:streamGenerateContent?alt=sse&key=${key}`;

    const contents = [
      ...history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: [{ text: userMessage }] },
    ];

    return streamSSE(
      url,
      { "Content-Type": "application/json" },
      JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: {},
      }),
      (jsonData) => {
        const parsed = JSON.parse(jsonData);
        // Each SSE event contains the delta text, not cumulative
        return parsed.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
      },
      onChunk
    );
  }
}
