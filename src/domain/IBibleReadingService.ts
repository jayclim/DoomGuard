// src/domain/IBibleReadingService.ts
// ─────────────────────────────────────────────────────────
// THE CONTRACT — unchanged from v1.
// The UI only ever talks to this interface.
// ─────────────────────────────────────────────────────────

import type { ReadingPlan, DayEntry, ServiceCredentials, ServiceStatus } from "./models";

export interface IBibleReadingService {
  authenticate(credentials: ServiceCredentials): Promise<void>;
  logout(): Promise<void>;
  getStatus(): ServiceStatus;

  /** The single boolean that gates Instagram. */
  isReadingCompleteToday(forceRefresh?: boolean): Promise<boolean>;

  getReadingPlan(): Promise<ReadingPlan>;
  getTodayEntry(): Promise<DayEntry | null>;
  markDayComplete(dayNumber: number): Promise<void>;

  /** Reset all reading progress and plan start date. */
  resetProgress(): Promise<void>;

  /** Get all past days the user missed (incomplete, before today). */
  getIncompletePastDays(): Promise<DayEntry[]>;

  /** Check if a specific day number has been completed. */
  isDayComplete(dayNumber: number): Promise<boolean>;

  /** Get all completed day numbers (for plan viewer). */
  getAllCompletedDayNumbers(): Promise<number[]>;
}
