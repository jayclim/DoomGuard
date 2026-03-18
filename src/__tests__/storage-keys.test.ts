import { STORAGE_KEYS } from "../storage/keys";

describe("STORAGE_KEYS", () => {
  it("has unique values (no duplicated keys)", () => {
    const values = Object.values(STORAGE_KEYS);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });

  it("all keys start with @ prefix", () => {
    for (const value of Object.values(STORAGE_KEYS)) {
      expect(value.startsWith("@")).toBe(true);
    }
  });

  it("contains all expected keys", () => {
    expect(STORAGE_KEYS.COMPLETED_DAYS).toBeDefined();
    expect(STORAGE_KEYS.START_DATE).toBeDefined();
    expect(STORAGE_KEYS.ANTHROPIC_API_KEY).toBeDefined();
    expect(STORAGE_KEYS.SCRIPTURE_CACHE_PREFIX).toBeDefined();
    expect(STORAGE_KEYS.COMMENTARY_CACHE_PREFIX).toBeDefined();
    expect(STORAGE_KEYS.STREAK_DATA).toBeDefined();
  });
});
