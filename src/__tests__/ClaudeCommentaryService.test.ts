import AsyncStorage from "@react-native-async-storage/async-storage";
import { ClaudeCommentaryService } from "../services/commentary/ClaudeCommentaryService";
import type { Chapter } from "../domain/models";

beforeEach(async () => {
  await AsyncStorage.clear();
  (global.fetch as jest.Mock) = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const SAMPLE_CHAPTER: Chapter = {
  book: "genesis",
  bookDisplay: "Genesis",
  chapter: 1,
  verses: [
    { verse: 1, text: "In the beginning God created the heaven and the earth." },
    { verse: 2, text: "And the earth was without form, and void." },
  ],
};

const SAMPLE_COMMENTARY_JSON = JSON.stringify({
  summary: "The creation of the world.",
  context: "Written by Moses.",
  themes: ["Creation", "Sovereignty"],
  application: "Consider the power of God.",
  crossReferences: ["John 1:1", "Hebrews 11:3"],
});

function mockClaudeResponse(text: string) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({
      content: [{ type: "text", text }],
    }),
  });
}

describe("ClaudeCommentaryService", () => {
  describe("isAvailable", () => {
    it("returns false with no API key", () => {
      const service = new ClaudeCommentaryService();
      expect(service.isAvailable()).toBe(false);
    });

    it("returns true after setting an API key", () => {
      const service = new ClaudeCommentaryService();
      service.setApiKey("sk-ant-test-key");
      expect(service.isAvailable()).toBe(true);
    });

    it("returns false for empty string key", () => {
      const service = new ClaudeCommentaryService();
      service.setApiKey("");
      expect(service.isAvailable()).toBe(false);
    });

    it("returns true when constructed with a key", () => {
      const service = new ClaudeCommentaryService("sk-ant-test-key");
      expect(service.isAvailable()).toBe(true);
    });
  });

  describe("getCommentary", () => {
    it("throws when no API key is set", async () => {
      const service = new ClaudeCommentaryService();
      await expect(service.getCommentary(SAMPLE_CHAPTER)).rejects.toThrow(
        "Commentary unavailable: no API key configured."
      );
    });

    it("calls Anthropic API and parses JSON response", async () => {
      mockClaudeResponse(SAMPLE_COMMENTARY_JSON);
      const service = new ClaudeCommentaryService("sk-test");
      const commentary = await service.getCommentary(SAMPLE_CHAPTER);

      expect(commentary.book).toBe("genesis");
      expect(commentary.chapter).toBe(1);
      expect(commentary.summary).toBe("The creation of the world.");
      expect(commentary.themes).toEqual(["Creation", "Sovereignty"]);
    });

    it("sends correct headers to Anthropic API", async () => {
      mockClaudeResponse(SAMPLE_COMMENTARY_JSON);
      const service = new ClaudeCommentaryService("sk-test");
      await service.getCommentary(SAMPLE_CHAPTER);

      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.anthropic.com/v1/messages",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "x-api-key": "sk-test",
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
          }),
        })
      );
    });

    it("caches commentary in AsyncStorage", async () => {
      mockClaudeResponse(SAMPLE_COMMENTARY_JSON);
      const service = new ClaudeCommentaryService("sk-test");
      await service.getCommentary(SAMPLE_CHAPTER);

      // Second call should not trigger another fetch
      const commentary2 = await service.getCommentary(SAMPLE_CHAPTER);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(commentary2.summary).toBe("The creation of the world.");
    });

    it("handles markdown-wrapped JSON from Claude", async () => {
      mockClaudeResponse("```json\n" + SAMPLE_COMMENTARY_JSON + "\n```");
      const service = new ClaudeCommentaryService("sk-test");
      const commentary = await service.getCommentary(SAMPLE_CHAPTER);
      expect(commentary.summary).toBe("The creation of the world.");
    });

    it("falls back gracefully on non-JSON response", async () => {
      mockClaudeResponse("This is not JSON at all.");
      const service = new ClaudeCommentaryService("sk-test");
      const commentary = await service.getCommentary(SAMPLE_CHAPTER);
      expect(commentary.summary).toBe("This is not JSON at all.");
      expect(commentary.themes).toEqual([]);
    });

    it("throws on API error", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => "Unauthorized",
      });
      const service = new ClaudeCommentaryService("sk-bad");
      await expect(service.getCommentary(SAMPLE_CHAPTER)).rejects.toThrow(
        "Anthropic API error 401"
      );
    });
  });

  describe("explainVerses", () => {
    it("throws when no API key is set", async () => {
      const service = new ClaudeCommentaryService();
      await expect(
        service.explainVerses(SAMPLE_CHAPTER, 1, 1)
      ).rejects.toThrow("Commentary unavailable");
    });

    it("calls Claude and returns the text", async () => {
      mockClaudeResponse("This verse talks about creation.");
      const service = new ClaudeCommentaryService("sk-test");
      const explanation = await service.explainVerses(SAMPLE_CHAPTER, 1, 1);
      expect(explanation).toBe("This verse talks about creation.");
    });

    it("sends the correct verse text in the prompt", async () => {
      mockClaudeResponse("Explanation text.");
      const service = new ClaudeCommentaryService("sk-test");
      await service.explainVerses(SAMPLE_CHAPTER, 1, 2);

      const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
      const userMessage = body.messages[0].content;
      expect(userMessage).toContain("In the beginning");
      expect(userMessage).toContain("without form");
    });

    it("throws user-friendly error on network failure", async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(
        new TypeError("Network request failed")
      );
      const service = new ClaudeCommentaryService("sk-test");
      await expect(
        service.explainVerses(SAMPLE_CHAPTER, 1, 1)
      ).rejects.toThrow("Unable to reach the AI service");
    });
  });
});
