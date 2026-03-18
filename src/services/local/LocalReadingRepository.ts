// src/services/local/LocalReadingRepository.ts
// ─────────────────────────────────────────────────────────
// The NEW primary implementation of IBibleReadingService.
//
// Everything is local. No YouVersion. No network calls for
// completion tracking. The reading plan lives in the app
// bundle. Completion state lives in AsyncStorage.
// ─────────────────────────────────────────────────────────

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { IBibleReadingService } from "../../domain/IBibleReadingService";
import type {
  ReadingPlan,
  DayEntry,
  ServiceCredentials,
  ServiceStatus,
} from "../../domain/models";
import { READING_PLAN, calculatePlanDay } from "../../data/reading-plan";
import { STORAGE_KEYS } from "../../storage/keys";

const KEYS = {
  COMPLETED_DAYS: STORAGE_KEYS.COMPLETED_DAYS,
  START_DATE: STORAGE_KEYS.START_DATE,
} as const;

export class LocalReadingRepository implements IBibleReadingService {
  private status: ServiceStatus = "authenticated"; // Always "auth'd" — it's local
  private completedDays: Set<number> = new Set();
  private startDate: Date | null = null;
  private loaded = false;

  // ── Auth (no-ops for local) ─────────────────────────────

  async authenticate(_credentials: ServiceCredentials): Promise<void> {
    await this.ensureLoaded();
    this.status = "authenticated";
  }

  async logout(): Promise<void> {
    this.status = "idle";
  }

  getStatus(): ServiceStatus {
    return this.status;
  }

  // ── The Gate ────────────────────────────────────────────

  async isReadingCompleteToday(forceRefresh?: boolean): Promise<boolean> {
    await this.ensureLoaded();
    const todayDayNum = this.getTodayDayNumber();
    return this.completedDays.has(todayDayNum);
  }

  // ── Plan info ───────────────────────────────────────────

  async getReadingPlan(): Promise<ReadingPlan> {
    await this.ensureLoaded();
    return {
      id: "bible-in-one-year",
      name: "The Bible in One Year",
      totalDays: 365,
      completedDays: this.completedDays.size,
      todayEntry: this.getTodayEntrySync(),
    };
  }

  async getTodayEntry(): Promise<DayEntry | null> {
    await this.ensureLoaded();
    return this.getTodayEntrySync();
  }

  // ── Mark complete ───────────────────────────────────────

  async markDayComplete(dayNumber: number): Promise<void> {
    await this.ensureLoaded();
    this.completedDays.add(dayNumber);
    await this.persistCompletedDays();
  }

  // ── Plan start date management ──────────────────────────

  async startPlan(): Promise<void> {
    this.startDate = new Date();
    await AsyncStorage.setItem(KEYS.START_DATE, this.startDate.toISOString());
  }

  async getStartDate(): Promise<Date | null> {
    await this.ensureLoaded();
    return this.startDate;
  }

  async hasPlanStarted(): Promise<boolean> {
    await this.ensureLoaded();
    return this.startDate !== null;
  }

  // ── Reset (debug / testing) ─────────────────────────────

  async resetProgress(): Promise<void> {
    this.completedDays.clear();
    this.startDate = null;
    await AsyncStorage.multiRemove([KEYS.COMPLETED_DAYS, KEYS.START_DATE]);
  }

  // ── Plan data queries ─────────────────────────────────

  async getIncompletePastDays(): Promise<DayEntry[]> {
    await this.ensureLoaded();
    const todayNum = this.getTodayDayNumber();
    const missed: DayEntry[] = [];
    for (let d = 1; d < todayNum; d++) {
      if (!this.completedDays.has(d)) {
        const entry = READING_PLAN[d - 1];
        if (entry) missed.push(entry);
      }
    }
    return missed;
  }

  async isDayComplete(dayNumber: number): Promise<boolean> {
    await this.ensureLoaded();
    return this.completedDays.has(dayNumber);
  }

  async getAllCompletedDayNumbers(): Promise<number[]> {
    await this.ensureLoaded();
    return Array.from(this.completedDays).sort((a, b) => a - b);
  }

  // ── Private ─────────────────────────────────────────────

  private getTodayDayNumber(): number {
    if (!this.startDate) return 1;
    return calculatePlanDay(this.startDate);
  }

  private getTodayEntrySync(): DayEntry | null {
    const dayNum = this.getTodayDayNumber();
    return READING_PLAN[dayNum - 1] ?? null;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;

    // Load completed days.
    try {
      const raw = await AsyncStorage.getItem(KEYS.COMPLETED_DAYS);
      if (raw) {
        const arr: number[] = JSON.parse(raw);
        this.completedDays = new Set(arr);
      }
    } catch {
      this.completedDays = new Set();
    }

    // Load start date.
    try {
      const dateStr = await AsyncStorage.getItem(KEYS.START_DATE);
      if (dateStr) {
        this.startDate = new Date(dateStr);
      }
    } catch {
      this.startDate = null;
    }

    this.loaded = true;
  }

  private async persistCompletedDays(): Promise<void> {
    const arr = Array.from(this.completedDays);
    await AsyncStorage.setItem(KEYS.COMPLETED_DAYS, JSON.stringify(arr));
  }
}
