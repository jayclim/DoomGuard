import AsyncStorage from "@react-native-async-storage/async-storage";
import { StreakTracker } from "../services/local/StreakTracker";
import { STORAGE_KEYS } from "../storage/keys";

// jest-expo provides the AsyncStorage mock automatically

beforeEach(async () => {
  await AsyncStorage.clear();
});

function mockToday(dateStr: string) {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(`${dateStr}T12:00:00Z`));
}

afterEach(() => {
  jest.useRealTimers();
});

describe("StreakTracker", () => {
  it("starts with zero streak", async () => {
    const tracker = new StreakTracker();
    const data = await tracker.getStreak();
    expect(data.currentStreak).toBe(0);
    expect(data.longestStreak).toBe(0);
    expect(data.lastCompletedDate).toBeNull();
  });

  it("records first completion as streak of 1", async () => {
    mockToday("2026-03-17");
    const tracker = new StreakTracker();
    const data = await tracker.recordCompletion();
    expect(data.currentStreak).toBe(1);
    expect(data.longestStreak).toBe(1);
    expect(data.lastCompletedDate).toBe("2026-03-17");
  });

  it("increments streak for consecutive days", async () => {
    mockToday("2026-03-17");
    const tracker = new StreakTracker();
    await tracker.recordCompletion();

    jest.setSystemTime(new Date("2026-03-18T12:00:00Z"));
    // Need a fresh tracker to avoid loaded cache with old date logic
    const tracker2 = new StreakTracker();
    const data = await tracker2.recordCompletion();
    expect(data.currentStreak).toBe(2);
    expect(data.longestStreak).toBe(2);
  });

  it("does not double-count same-day completion", async () => {
    mockToday("2026-03-17");
    const tracker = new StreakTracker();
    await tracker.recordCompletion();
    const data = await tracker.recordCompletion();
    expect(data.currentStreak).toBe(1);
  });

  it("resets streak after a gap", async () => {
    mockToday("2026-03-17");
    const tracker = new StreakTracker();
    await tracker.recordCompletion();

    // Skip a day
    jest.setSystemTime(new Date("2026-03-19T12:00:00Z"));
    const tracker2 = new StreakTracker();
    const data = await tracker2.recordCompletion();
    expect(data.currentStreak).toBe(1);
  });

  it("tracks longest streak across resets", async () => {
    mockToday("2026-03-17");
    const tracker = new StreakTracker();
    await tracker.recordCompletion();

    jest.setSystemTime(new Date("2026-03-18T12:00:00Z"));
    const tracker2 = new StreakTracker();
    await tracker2.recordCompletion();

    jest.setSystemTime(new Date("2026-03-19T12:00:00Z"));
    const tracker3 = new StreakTracker();
    await tracker3.recordCompletion();
    // Streak is now 3

    // Skip a day — streak resets to 1
    jest.setSystemTime(new Date("2026-03-21T12:00:00Z"));
    const tracker4 = new StreakTracker();
    const data = await tracker4.recordCompletion();
    expect(data.currentStreak).toBe(1);
    expect(data.longestStreak).toBe(3);
  });

  it("persists data to AsyncStorage", async () => {
    mockToday("2026-03-17");
    const tracker = new StreakTracker();
    await tracker.recordCompletion();

    const raw = await AsyncStorage.getItem(STORAGE_KEYS.STREAK_DATA);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.currentStreak).toBe(1);
    expect(parsed.lastCompletedDate).toBe("2026-03-17");
  });

  it("loads persisted data on fresh instance", async () => {
    mockToday("2026-03-17");
    const tracker1 = new StreakTracker();
    await tracker1.recordCompletion();

    const tracker2 = new StreakTracker();
    const data = await tracker2.getStreak();
    expect(data.currentStreak).toBe(1);
    expect(data.lastCompletedDate).toBe("2026-03-17");
  });

  it("reset() clears all streak data", async () => {
    mockToday("2026-03-17");
    const tracker = new StreakTracker();
    await tracker.recordCompletion();
    await tracker.reset();

    const data = await tracker.getStreak();
    expect(data.currentStreak).toBe(0);
    expect(data.longestStreak).toBe(0);
    expect(data.lastCompletedDate).toBeNull();

    const raw = await AsyncStorage.getItem(STORAGE_KEYS.STREAK_DATA);
    expect(raw).toBeNull();
  });
});
