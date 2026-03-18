// src/hooks/usePlanData.ts
// ---------------------------------------------------------
// Combines the static 365-day reading plan with live
// completion data from the reading service.
// ---------------------------------------------------------

import { useState, useEffect, useCallback } from "react";
import type { DayEntry } from "../domain/models";
import { READING_PLAN, calculatePlanDay } from "../data/reading-plan";
import { getReadingService } from "../services/factory";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";

export interface PlanDayInfo {
  entry: DayEntry;
  isCompleted: boolean;
  isToday: boolean;
  isPast: boolean;
  isMissed: boolean;
}

export function usePlanData() {
  const [planDays, setPlanDays] = useState<PlanDayInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [completedCount, setCompletedCount] = useState(0);
  const [todayIndex, setTodayIndex] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const svc = getReadingService();
      const completedNums = await svc.getAllCompletedDayNumbers();
      const completedSet = new Set(completedNums);

      // Get today's day number
      const repo = svc as LocalReadingRepository;
      const startDate = await repo.getStartDate();
      const todayNum = startDate ? calculatePlanDay(startDate) : 1;

      const days: PlanDayInfo[] = READING_PLAN.map((entry, idx) => {
        const dayNum = idx + 1;
        const isCompleted = completedSet.has(dayNum);
        const isToday = dayNum === todayNum;
        const isPast = dayNum < todayNum;
        return {
          entry,
          isCompleted,
          isToday,
          isPast,
          isMissed: isPast && !isCompleted,
        };
      });

      setPlanDays(days);
      setCompletedCount(completedNums.length);
      setTodayIndex(todayNum - 1);
    } catch {
      // Non-fatal — will show empty plan.
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { planDays, loading, completedCount, todayIndex, refresh: load };
}
