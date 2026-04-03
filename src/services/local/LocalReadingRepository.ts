// src/services/local/LocalReadingRepository.ts
// ─────────────────────────────────────────────────────────
// The primary implementation of IBibleReadingService.
//
// For catch-up mode, TWO plans are maintained:
//   - Original plan: standard 365-day whole-Bible (for progress tracking)
//   - Catch-up plan: expedited, remaining chapters over remaining days
//     (the "active plan" used for daily reading assignments)
// ─────────────────────────────────────────────────────────

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { IBibleReadingService } from "../../domain/IBibleReadingService";
import type {
  ReadingPlan,
  DayEntry,
  PlanConfig,
  ServiceCredentials,
  ServiceStatus,
} from "../../domain/models";
import {
  generatePlan,
  calculatePlanDay,
  setActivePlan,
  getActivePlan,
  setOriginalPlan,
  computeOriginalProgress,
} from "../../data/reading-plan";
import { STORAGE_KEYS } from "../../storage/keys";

const KEYS = {
  COMPLETED_DAYS: STORAGE_KEYS.COMPLETED_DAYS,
  START_DATE: STORAGE_KEYS.START_DATE,
  PLAN_CONFIG: STORAGE_KEYS.PLAN_CONFIG,
  EXTRA_READING: STORAGE_KEYS.EXTRA_READING,
  PARTIAL_PROGRESS: STORAGE_KEYS.PARTIAL_PROGRESS,
} as const;

const DEFAULT_CONFIG: PlanConfig = {
  mode: "on-track",
  totalDays: 365,
  startChapterIndex: 0,
};

export class LocalReadingRepository implements IBibleReadingService {
  private status: ServiceStatus = "authenticated";
  private completedDays: Set<number> = new Set();
  private startDate: Date | null = null;
  private planConfig: PlanConfig = DEFAULT_CONFIG;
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
    const todayDayNum = this.getCatchUpDayNumber();
    return this.completedDays.has(todayDayNum);
  }

  // ── Plan info ───────────────────────────────────────────

  async getReadingPlan(): Promise<ReadingPlan> {
    await this.ensureLoaded();
    const displayTotal = this.planConfig.originalTotalDays ?? this.planConfig.totalDays;

    // For catch-up: progress = original plan days covered by total chapters read
    let completed: number;
    if (this.planConfig.mode === "catching-up") {
      const chaptersRead = this.computeTotalChaptersRead();
      completed = computeOriginalProgress(chaptersRead);
    } else {
      completed = this.completedDays.size;
    }

    return {
      id: "bible-reading-plan",
      name: this.getPlanName(),
      totalDays: displayTotal,
      completedDays: completed,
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
    await this.clearPartialProgress(dayNumber);
  }

  // ── Plan start date management ──────────────────────────

  async startPlan(config?: PlanConfig, _customStartDate?: Date): Promise<void> {
    // For catch-up, start date is always TODAY (when catch-up begins).
    // The original start/end dates are encoded in totalDays/catchUpDays.
    this.startDate = new Date();
    this.planConfig = config ?? DEFAULT_CONFIG;
    if (!this.planConfig.originalTotalDays) {
      this.planConfig.originalTotalDays = this.planConfig.totalDays;
    }
    this.completedDays.clear();

    this.generatePlans();

    await AsyncStorage.setItem(KEYS.START_DATE, this.startDate.toISOString());
    await AsyncStorage.setItem(KEYS.PLAN_CONFIG, JSON.stringify(this.planConfig));
    await AsyncStorage.removeItem(KEYS.COMPLETED_DAYS);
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
    this.planConfig = DEFAULT_CONFIG;
    this.loaded = false;
    await AsyncStorage.multiRemove([KEYS.COMPLETED_DAYS, KEYS.START_DATE, KEYS.PLAN_CONFIG, KEYS.EXTRA_READING, KEYS.PARTIAL_PROGRESS]);
    const plan = generatePlan(365, 0);
    setActivePlan(plan, 365);
    setOriginalPlan(plan);
  }

  async getPlanConfig(): Promise<PlanConfig> {
    await this.ensureLoaded();
    return this.planConfig;
  }

  /** Record extra chapters read ahead (catch-up mode). */
  async recordExtraReading(count: number = 1): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    let existing = { date: today, count: 0 };
    try {
      const raw = await AsyncStorage.getItem(KEYS.EXTRA_READING);
      if (raw) {
        existing = JSON.parse(raw);
        if (existing.date !== today) existing = { date: today, count: 0 };
      }
    } catch { /* ignore */ }
    existing.count += count;
    await AsyncStorage.setItem(KEYS.EXTRA_READING, JSON.stringify(existing));

    if (this.planConfig.mode === "catching-up") {
      this.planConfig.startChapterIndex += count;
      await AsyncStorage.setItem(KEYS.PLAN_CONFIG, JSON.stringify(this.planConfig));
    }
  }

  /** Get extra chapters read today (catch-up read-ahead). */
  async getExtraReadingToday(): Promise<number> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.EXTRA_READING);
      if (!raw) return 0;
      const data = JSON.parse(raw);
      const today = new Date().toISOString().slice(0, 10);
      return data.date === today ? data.count : 0;
    } catch {
      return 0;
    }
  }

  // ── Plan data queries ─────────────────────────────────

  async getIncompletePastDays(): Promise<DayEntry[]> {
    await this.ensureLoaded();
    const todayNum = this.getCatchUpDayNumber();
    const plan = getActivePlan();
    const missed: DayEntry[] = [];
    for (let d = 1; d < todayNum; d++) {
      if (!this.completedDays.has(d)) {
        const entry = plan[d - 1];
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

  // ── Partial chapter progress ───────────────────────────

  /** Save which chapter indices have been read for a given day. */
  async savePartialProgress(dayNumber: number, readIndices: number[]): Promise<void> {
    try {
      const all = await this.loadAllPartialProgress();
      all[dayNumber] = readIndices;
      await AsyncStorage.setItem(KEYS.PARTIAL_PROGRESS, JSON.stringify(all));
    } catch { /* ignore */ }
  }

  /** Get read chapter indices for a given day. */
  async getPartialProgress(dayNumber: number): Promise<number[]> {
    try {
      const all = await this.loadAllPartialProgress();
      return all[dayNumber] ?? [];
    } catch {
      return [];
    }
  }

  /** Clear partial progress for a day (called when day is marked complete). */
  async clearPartialProgress(dayNumber: number): Promise<void> {
    try {
      const all = await this.loadAllPartialProgress();
      delete all[dayNumber];
      await AsyncStorage.setItem(KEYS.PARTIAL_PROGRESS, JSON.stringify(all));
    } catch { /* ignore */ }
  }

  private async loadAllPartialProgress(): Promise<Record<number, number[]>> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.PARTIAL_PROGRESS);
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return {};
  }

  // ── Private ─────────────────────────────────────────────

  private getPlanName(): string {
    const { mode } = this.planConfig;
    const displayTotal = this.planConfig.originalTotalDays ?? this.planConfig.totalDays;
    if (mode === "just-read") {
      return this.planConfig.dailyType === "votd" ? "Verse of the Day" : "Chapter a Day";
    }
    if (mode === "catching-up") return `Catch Up (${displayTotal} days)`;
    if (displayTotal === 182) return "The Bible in 6 Months";
    if (displayTotal === 365) return "The Bible in One Year";
    if (displayTotal === 730) return "The Bible in Two Years";
    return `The Bible in ${displayTotal} Days`;
  }

  /**
   * For catch-up mode: which day of the catch-up plan is today?
   * startDate = when the user began the catch-up.
   * Returns 1-indexed day number within the catch-up plan.
   */
  private getCatchUpDayNumber(): number {
    if (!this.startDate) return 1;
    if (this.planConfig.mode === "catching-up") {
      const catchUpDays = this.planConfig.catchUpDays ?? this.planConfig.totalDays;
      return calculatePlanDay(this.startDate, new Date(), catchUpDays);
    }
    // Non-catch-up modes: day number within the full plan
    const max = this.planConfig.originalTotalDays ?? this.planConfig.totalDays;
    return calculatePlanDay(this.startDate, new Date(), max);
  }

  /**
   * Compute total chapters read: initial startChapterIndex + chapters from
   * completed catch-up days.
   */
  private computeTotalChaptersRead(): number {
    const plan = getActivePlan();
    let total = this.planConfig.startChapterIndex;
    // Count chapters from all completed catch-up days
    for (const dayNum of this.completedDays) {
      const entry = plan[dayNum - 1];
      if (entry) total += entry.chapters.length;
    }
    return total;
  }

  private getTodayEntrySync(): DayEntry | null {
    const plan = getActivePlan();
    if (plan.length === 0) return null;
    const dayNum = this.getCatchUpDayNumber();
    return plan[dayNum - 1] ?? null;
  }

  /** Generate both original and catch-up plans from config. */
  private generatePlans(): void {
    if (this.planConfig.totalDays <= 0) {
      setActivePlan([], 0);
      setOriginalPlan([]);
      return;
    }

    const displayTotal = this.planConfig.originalTotalDays ?? this.planConfig.totalDays;

    // Always generate the original 365-day whole-Bible plan for progress tracking
    const origPlan = generatePlan(displayTotal, 0);
    setOriginalPlan(origPlan);

    if (this.planConfig.mode === "catching-up" && this.planConfig.catchUpDays) {
      // Catch-up plan: remaining chapters over remaining days
      const catchUpPlan = generatePlan(
        this.planConfig.catchUpDays,
        this.planConfig.startChapterIndex,
      );
      setActivePlan(catchUpPlan, displayTotal);
    } else {
      // On-track / just-read: single plan is both active and original
      setActivePlan(origPlan, displayTotal);
    }
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;

    // Load plan config.
    try {
      const raw = await AsyncStorage.getItem(KEYS.PLAN_CONFIG);
      if (raw) {
        this.planConfig = JSON.parse(raw);
      }
    } catch {
      this.planConfig = DEFAULT_CONFIG;
    }

    // Generate plans from config.
    this.generatePlans();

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
