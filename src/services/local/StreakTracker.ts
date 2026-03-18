// src/services/local/StreakTracker.ts
// ─────────────────────────────────────────────────────────
// Tracks consecutive-day reading streaks in AsyncStorage.
// ─────────────────────────────────────────────────────────

import AsyncStorage from "@react-native-async-storage/async-storage";
import { STORAGE_KEYS } from "../../storage/keys";

export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  lastCompletedDate: string | null; // ISO date "YYYY-MM-DD"
}

const DEFAULT_STREAK: StreakData = {
  currentStreak: 0,
  longestStreak: 0,
  lastCompletedDate: null,
};

function todayDateString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function yesterdayDateString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export class StreakTracker {
  private data: StreakData = { ...DEFAULT_STREAK };
  private loaded = false;

  async load(): Promise<StreakData> {
    if (this.loaded) return this.data;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.STREAK_DATA);
      if (raw) {
        this.data = JSON.parse(raw) as StreakData;
      }
    } catch {
      this.data = { ...DEFAULT_STREAK };
    }
    this.loaded = true;
    return this.data;
  }

  async getStreak(): Promise<StreakData> {
    return this.load();
  }

  async recordCompletion(): Promise<StreakData> {
    await this.load();

    const today = todayDateString();
    const yesterday = yesterdayDateString();

    // Already completed today — no change.
    if (this.data.lastCompletedDate === today) {
      return this.data;
    }

    if (this.data.lastCompletedDate === yesterday) {
      // Consecutive day — extend streak.
      this.data.currentStreak += 1;
    } else {
      // Gap — reset streak to 1.
      this.data.currentStreak = 1;
    }

    this.data.lastCompletedDate = today;
    this.data.longestStreak = Math.max(this.data.longestStreak, this.data.currentStreak);

    await this.persist();
    return this.data;
  }

  async reset(): Promise<void> {
    this.data = { ...DEFAULT_STREAK };
    this.loaded = true;
    await AsyncStorage.removeItem(STORAGE_KEYS.STREAK_DATA);
  }

  private async persist(): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.STREAK_DATA, JSON.stringify(this.data));
    } catch {
      // Non-fatal.
    }
  }
}
