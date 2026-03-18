import { READING_PLAN, getDayEntry, calculatePlanDay, TOTAL_CHAPTERS, BOOKS } from "../data/reading-plan";

describe("reading-plan", () => {
  describe("READING_PLAN", () => {
    it("has exactly 365 days", () => {
      expect(READING_PLAN).toHaveLength(365);
    });

    it("covers every day from 1 to 365", () => {
      for (let i = 0; i < 365; i++) {
        expect(READING_PLAN[i].day).toBe(i + 1);
      }
    });

    it("assigns every chapter in the Bible exactly once", () => {
      const allChapters = READING_PLAN.flatMap((d) =>
        d.chapters.map((c) => `${c.book}:${c.chapter}`)
      );
      expect(allChapters).toHaveLength(TOTAL_CHAPTERS);

      const unique = new Set(allChapters);
      expect(unique.size).toBe(TOTAL_CHAPTERS);
    });

    it("each day has at least 1 chapter", () => {
      for (const day of READING_PLAN) {
        expect(day.chapters.length).toBeGreaterThanOrEqual(1);
      }
    });

    it("day 1 starts with Genesis", () => {
      const day1 = READING_PLAN[0];
      expect(day1.chapters[0].book).toBe("genesis");
      expect(day1.chapters[0].chapter).toBe(1);
    });

    it("last day ends with Revelation", () => {
      const lastDay = READING_PLAN[364];
      const lastChapter = lastDay.chapters[lastDay.chapters.length - 1];
      expect(lastChapter.book).toBe("revelation");
      expect(lastChapter.chapter).toBe(22);
    });

    it("each day has a label containing 'Day'", () => {
      for (const day of READING_PLAN) {
        expect(day.label).toContain(`Day ${day.day}`);
      }
    });
  });

  describe("BOOKS", () => {
    it("has 66 books", () => {
      expect(BOOKS).toHaveLength(66);
    });

    it("total chapters sum to 1189", () => {
      expect(TOTAL_CHAPTERS).toBe(1189);
    });

    it("uses API-compatible slugs (no hyphens in numbered books)", () => {
      const numberedBooks = BOOKS.filter((b) => /^\d/.test(b.key));
      for (const book of numberedBooks) {
        expect(book.key).not.toContain("-");
      }
    });

    it("song of solomon uses 'songofsolomon' slug", () => {
      const sos = BOOKS.find((b) => b.name === "Song of Solomon");
      expect(sos).toBeDefined();
      expect(sos!.key).toBe("songofsolomon");
    });
  });

  describe("getDayEntry", () => {
    it("returns the correct day for valid day numbers", () => {
      expect(getDayEntry(1)?.day).toBe(1);
      expect(getDayEntry(100)?.day).toBe(100);
      expect(getDayEntry(365)?.day).toBe(365);
    });

    it("returns null for out-of-range days", () => {
      expect(getDayEntry(0)).toBeNull();
      expect(getDayEntry(366)).toBeNull();
      expect(getDayEntry(-1)).toBeNull();
    });
  });

  describe("calculatePlanDay", () => {
    it("returns 1 on the start date", () => {
      const today = new Date("2026-01-01");
      expect(calculatePlanDay(today, today)).toBe(1);
    });

    it("returns 2 on the day after start", () => {
      const start = new Date("2026-01-01");
      const tomorrow = new Date("2026-01-02");
      expect(calculatePlanDay(start, tomorrow)).toBe(2);
    });

    it("returns 365 on the last day of the plan", () => {
      const start = new Date("2026-01-01");
      const lastDay = new Date("2026-12-31");
      expect(calculatePlanDay(start, lastDay)).toBe(365);
    });

    it("clamps to 365 if past the plan duration", () => {
      const start = new Date("2026-01-01");
      const wayLater = new Date("2028-06-15");
      expect(calculatePlanDay(start, wayLater)).toBe(365);
    });

    it("clamps to 1 if today is before start date", () => {
      const start = new Date("2026-06-01");
      const before = new Date("2026-05-01");
      expect(calculatePlanDay(start, before)).toBe(1);
    });
  });
});
