import AsyncStorage from "@react-native-async-storage/async-storage";
import { BibleAPIClient, _clearMemoryCacheForTests } from "../services/scripture/BibleAPIClient";

beforeEach(async () => {
  await AsyncStorage.clear();
  _clearMemoryCacheForTests();
  (global.fetch as jest.Mock) = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

function mockFetch(data: object, ok = true, status = 200) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  });
}

const SAMPLE_RESPONSE = {
  data: [
    { book: "Genesis", chapter: "1", verse: "1", text: "In the beginning God created the heaven and the earth." },
    { book: "Genesis", chapter: "1", verse: "2", text: "And the earth was without form, and void." },
  ],
};

describe("BibleAPIClient", () => {
  describe("fetchChapter", () => {
    it("fetches and parses chapter data from CDN", async () => {
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-kjv");
      const chapter = await client.fetchChapter("genesis", 1);

      expect(chapter.book).toBe("genesis");
      expect(chapter.chapter).toBe(1);
      expect(chapter.verses).toHaveLength(2);
      expect(chapter.verses[0].verse).toBe(1);
      expect(chapter.verses[0].text).toBe("In the beginning God created the heaven and the earth.");
      expect(chapter.verses[1].verse).toBe(2);
    });

    it("builds the correct URL", async () => {
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-kjv");
      await client.fetchChapter("genesis", 1);

      expect(global.fetch).toHaveBeenCalledWith(
        "https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles/en-kjv/books/genesis/chapters/1.json"
      );
    });

    it("caches fetched chapters in AsyncStorage", async () => {
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-kjv");
      await client.fetchChapter("genesis", 1);

      // Second call should not trigger another fetch
      const chapter2 = await client.fetchChapter("genesis", 1);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(chapter2.verses).toHaveLength(2);
    });

    it("throws on non-OK response", async () => {
      mockFetch({}, false, 404);
      const client = new BibleAPIClient("en-kjv");

      await expect(client.fetchChapter("nonexistent", 1)).rejects.toThrow(
        "Bible API error: 404"
      );
    });

    it("throws user-friendly error on network failure", async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(new TypeError("Network request failed"));
      const client = new BibleAPIClient("en-kjv");

      await expect(client.fetchChapter("genesis", 1)).rejects.toThrow(
        "You're offline"
      );
    });

    it("uses the correct version in URL", async () => {
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-web");
      await client.fetchChapter("genesis", 1);

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/en-web/")
      );
    });

    it("parses verse numbers as integers", async () => {
      mockFetch({
        data: [
          { book: "Genesis", chapter: "1", verse: "10", text: "Test verse" },
        ],
      });
      const client = new BibleAPIClient("en-kjv");
      const chapter = await client.fetchChapter("genesis", 1);
      expect(chapter.verses[0].verse).toBe(10);
      expect(typeof chapter.verses[0].verse).toBe("number");
    });

    it("trims whitespace from verse text", async () => {
      mockFetch({
        data: [
          { book: "Genesis", chapter: "1", verse: "1", text: "  Trimmed text.  " },
        ],
      });
      const client = new BibleAPIClient("en-kjv");
      const chapter = await client.fetchChapter("genesis", 1);
      expect(chapter.verses[0].text).toBe("Trimmed text.");
    });
  });

  describe("fetchVerse", () => {
    it("returns a specific verse from a chapter", async () => {
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-kjv");
      const verse = await client.fetchVerse("genesis", 1, 2);
      expect(verse.verse).toBe(2);
      expect(verse.text).toBe("And the earth was without form, and void.");
    });

    it("throws if verse not found", async () => {
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-kjv");
      await expect(client.fetchVerse("genesis", 1, 99)).rejects.toThrow(
        "Verse 99 not found"
      );
    });
  });

  describe("setVersion", () => {
    it("changes the version used in subsequent fetches", async () => {
      mockFetch(SAMPLE_RESPONSE);
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-kjv");
      await client.fetchChapter("genesis", 1);

      client.setVersion("en-asv");
      await client.fetchChapter("genesis", 1);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect((global.fetch as jest.Mock).mock.calls[1][0]).toContain("/en-asv/");
    });
  });

  describe("getAvailableVersions", () => {
    it("returns known public-domain versions", async () => {
      const client = new BibleAPIClient();
      const versions = await client.getAvailableVersions();
      expect(versions).toContain("en-kjv");
      expect(versions).toContain("en-web");
      expect(versions.length).toBeGreaterThanOrEqual(5);
    });
  });

  describe("toDisplayName (via fetchChapter)", () => {
    it("generates correct display name for simple books", async () => {
      mockFetch(SAMPLE_RESPONSE);
      const client = new BibleAPIClient("en-kjv");
      const chapter = await client.fetchChapter("genesis", 1);
      expect(chapter.bookDisplay).toBe("Genesis");
    });

    it("generates correct display name for numbered books", async () => {
      mockFetch({ data: [{ book: "1 Samuel", chapter: "1", verse: "1", text: "Test" }] });
      const client = new BibleAPIClient("en-kjv");
      const chapter = await client.fetchChapter("1samuel", 1);
      expect(chapter.bookDisplay).toBe("1 Samuel");
    });
  });
});
