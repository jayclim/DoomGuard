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
  getReadingDate,
  setActivePlan,
  getActivePlan,
  setOriginalPlan,
  getOriginalPlan,
  computeOriginalProgress,
  findChapterIndex as findChapterIdx,
  BOOKS,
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

  invalidateCache(): void {
    this.loaded = false;
  }

  async isReadingCompleteToday(forceRefresh?: boolean): Promise<boolean> {
    if (forceRefresh) this.loaded = false;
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
    // Preserve original catch-up parameters for deadline calculation & display
    if (this.planConfig.mode === "catching-up" && this.planConfig.catchUpDays) {
      this.planConfig.originalStartDate = this.startDate.toISOString();
      this.planConfig.originalCatchUpDays = this.planConfig.catchUpDays;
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
    const today = getReadingDate(new Date()).getTime().toString();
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
      this.planConfig.pendingReadAhead = (this.planConfig.pendingReadAhead ?? 0) + count;
      await AsyncStorage.setItem(KEYS.PLAN_CONFIG, JSON.stringify(this.planConfig));
    }
  }

  /** Get extra chapters read today (catch-up read-ahead). */
  async getExtraReadingToday(): Promise<number> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.EXTRA_READING);
      if (!raw) return 0;
      const data = JSON.parse(raw);
      const today = getReadingDate(new Date()).getTime().toString();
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
    let total = this.planConfig.startChapterIndex + (this.planConfig.pendingReadAhead ?? 0);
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

  /**
   * Day-transition handler for catch-up mode. Called once per new day in
   * ensureLoaded when pendingReadAhead > 0.
   *
   * 1. Expands yesterday's plan entry to include the extra chapters that
   *    were read ahead (so the plan viewer shows them under that day).
   * 2. Regenerates today onward with fewer remaining chapters.
   * 3. Checks if the user has caught up to the original plan — if so,
   *    switches to on-track mode.
   *
   * Does NOT touch startDate or completedDays.
   */
  private async foldReadAheadAndRegenerate(): Promise<void> {
    if (this.planConfig.mode !== "catching-up") return;
    if (!this.planConfig.catchUpDays) return;

    const pending = this.planConfig.pendingReadAhead ?? 0;
    if (pending === 0) return;

    const existingPlan = getActivePlan();
    if (existingPlan.length === 0) return;

    const currentDay = this.getCatchUpDayNumber();
    const displayTotal = this.planConfig.originalTotalDays ?? this.planConfig.totalDays;
    const yesterdayIdx = currentDay - 2; // 0-indexed; day before today

    // --- 1. Fold extra chapters into yesterday's entry ---
    if (yesterdayIdx >= 0 && yesterdayIdx < existingPlan.length) {
      const yesterdayEntry = existingPlan[yesterdayIdx];
      const lastChapter = yesterdayEntry.chapters[yesterdayEntry.chapters.length - 1];
      const lastGlobalIdx = findChapterIdx(lastChapter.book, lastChapter.chapter);

      if (lastGlobalIdx >= 0) {
        // Build chapter refs for the extra chapters read
        const allChapters = Array.from({ length: pending }, (_, i) => {
          const globalIdx = lastGlobalIdx + 1 + i;
          return globalIdx;
        });
        const extraRefs = allChapters
          .map((gi) => {
            let accum = 0;
            for (const book of BOOKS) {
              if (accum + book.chapters > gi) {
                const ch = gi - accum + 1;
                return { book: book.key, bookDisplay: book.name, chapter: ch };
              }
              accum += book.chapters;
            }
            return null;
          })
          .filter((r): r is { book: string; bookDisplay: string; chapter: number } => r !== null);

        if (extraRefs.length > 0) {
          const expandedChapters = [...yesterdayEntry.chapters, ...extraRefs];
          existingPlan[yesterdayIdx] = {
            ...yesterdayEntry,
            chapters: expandedChapters,
            label: this.buildDayLabel(yesterdayEntry.day, expandedChapters),
          };
        }
      }
    }

    // --- 2. Fold pending into startChapterIndex, clear pending ---
    this.planConfig.startChapterIndex += pending;
    this.planConfig.pendingReadAhead = 0;

    // --- 3. Check if caught up → switch to on-track ---
    const origTotalDays = this.planConfig.originalTotalDays ?? this.planConfig.totalDays;
    const origStart = this.planConfig.originalStartDate
      ? new Date(this.planConfig.originalStartDate)
      : this.startDate!;
    const origCatchUpDays = this.planConfig.originalCatchUpDays
      ?? this.planConfig.catchUpDays!;
    const daysSinceCatchUpStart = calculatePlanDay(origStart, new Date(), origCatchUpDays);
    const currentOrigDay = Math.min(
      origTotalDays,
      (origTotalDays - origCatchUpDays) + daysSinceCatchUpStart,
    );
    const origPlan = getOriginalPlan();
    let expectedChapters = 0;
    for (let d = 0; d < currentOrigDay && d < origPlan.length; d++) {
      expectedChapters += origPlan[d].chapters.length;
    }

    if (this.planConfig.startChapterIndex >= expectedChapters) {
      // User has caught up — switch to on-track mode
      this.planConfig.mode = "on-track";
      this.planConfig.totalDays = origTotalDays;
      this.planConfig.catchUpDays = undefined;
      const chaptersRead = this.planConfig.startChapterIndex;
      this.planConfig.startChapterIndex = 0;
      // Mark original plan days as complete
      let accum = 0;
      for (const day of origPlan) {
        accum += day.chapters.length;
        if (accum <= chaptersRead) {
          this.completedDays.add(day.day);
        } else {
          break;
        }
      }
      this.startDate = origStart;
      this.generatePlans();
      await AsyncStorage.setItem(KEYS.START_DATE, this.startDate.toISOString());
      await AsyncStorage.setItem(KEYS.PLAN_CONFIG, JSON.stringify(this.planConfig));
      await this.persistCompletedDays();
      return;
    }

    // --- 4. Regenerate from today onward, keeping past days intact ---
    const keptDays = existingPlan.slice(0, currentDay - 1); // days before today
    let chaptersInKeptDays = 0;
    for (const d of keptDays) chaptersInKeptDays += d.chapters.length;

    const remainingDays = this.planConfig.catchUpDays - (currentDay - 1);
    let suffix: DayEntry[] = [];
    if (remainingDays > 0) {
      const suffixStart = this.planConfig.startChapterIndex + chaptersInKeptDays;
      const rawSuffix = generatePlan(remainingDays, suffixStart);
      suffix = rawSuffix.map((entry, i) => ({
        ...entry,
        day: currentDay + i,
        label: this.buildDayLabel(currentDay + i, entry.chapters),
      }));
    }

    const newActive = [...keptDays, ...suffix];
    setActivePlan(newActive, displayTotal);
    await AsyncStorage.setItem(KEYS.PLAN_CONFIG, JSON.stringify(this.planConfig));
  }

  /** Build a compact label for a day entry. */
  private buildDayLabel(day: number, refs: { book?: string; bookDisplay: string; chapter: number }[]): string {
    if (refs.length === 0) return `Day ${day}`;
    const groups: { book: string; start: number; end: number }[] = [];
    let current = { book: refs[0].bookDisplay, start: refs[0].chapter, end: refs[0].chapter };
    for (let i = 1; i < refs.length; i++) {
      const r = refs[i];
      if (r.bookDisplay === current.book && r.chapter === current.end + 1) {
        current.end = r.chapter;
      } else {
        groups.push({ ...current });
        current = { book: r.bookDisplay, start: r.chapter, end: r.chapter };
      }
    }
    groups.push(current);
    const parts = groups.map((g) =>
      g.start === g.end ? `${g.book} ${g.start}` : `${g.book} ${g.start}–${g.end}`
    );
    return `Day ${day}: ${parts.join(", ")}`;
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

    // Day-transition: if there's pending read-ahead from a previous day,
    // fold it into the old day's entry and regenerate from today onward.
    if (
      this.planConfig.mode === "catching-up" &&
      this.startDate &&
      (this.planConfig.pendingReadAhead ?? 0) > 0
    ) {
      await this.foldReadAheadAndRegenerate();
    }

    this.loaded = true;
  }

  private async persistCompletedDays(): Promise<void> {
    const arr = Array.from(this.completedDays);
    await AsyncStorage.setItem(KEYS.COMPLETED_DAYS, JSON.stringify(arr));
  }
}
