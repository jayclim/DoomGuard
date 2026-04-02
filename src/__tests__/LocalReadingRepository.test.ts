import AsyncStorage from "@react-native-async-storage/async-storage";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("LocalReadingRepository", () => {
  describe("plan lifecycle", () => {
    it("hasPlanStarted returns false initially", async () => {
      const repo = new LocalReadingRepository();
      expect(await repo.hasPlanStarted()).toBe(false);
    });

    it("hasPlanStarted returns true after startPlan", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      expect(await repo.hasPlanStarted()).toBe(true);
    });

    it("getStartDate returns null before plan starts", async () => {
      const repo = new LocalReadingRepository();
      expect(await repo.getStartDate()).toBeNull();
    });

    it("getStartDate returns a Date after plan starts", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      const date = await repo.getStartDate();
      expect(date).toBeInstanceOf(Date);
    });
  });

  describe("reading completion gate", () => {
    it("isReadingCompleteToday returns false initially", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      expect(await repo.isReadingCompleteToday()).toBe(false);
    });

    it("isReadingCompleteToday returns true after marking today complete", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      const entry = await repo.getTodayEntry();
      expect(entry).not.toBeNull();

      await repo.markDayComplete(entry!.day);
      expect(await repo.isReadingCompleteToday()).toBe(true);
    });
  });

  describe("getReadingPlan", () => {
    it("returns a plan with correct structure", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      const plan = await repo.getReadingPlan();

      expect(plan.id).toBe("bible-reading-plan");
      expect(plan.name).toBe("The Bible in One Year");
      expect(plan.totalDays).toBe(365);
      expect(plan.completedDays).toBe(0);
      expect(plan.todayEntry).not.toBeNull();
    });

    it("increments completedDays after marking a day", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      await repo.markDayComplete(1);
      const plan = await repo.getReadingPlan();
      expect(plan.completedDays).toBe(1);
    });
  });

  describe("getTodayEntry", () => {
    it("returns day 1 on the start date", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      const entry = await repo.getTodayEntry();
      expect(entry).not.toBeNull();
      expect(entry!.day).toBe(1);
    });
  });

  describe("persistence", () => {
    it("persists completed days across instances", async () => {
      const repo1 = new LocalReadingRepository();
      await repo1.startPlan();
      await repo1.markDayComplete(1);

      const repo2 = new LocalReadingRepository();
      expect(await repo2.isReadingCompleteToday()).toBe(true);
    });

    it("persists plan start date across instances", async () => {
      const repo1 = new LocalReadingRepository();
      await repo1.startPlan();

      const repo2 = new LocalReadingRepository();
      expect(await repo2.hasPlanStarted()).toBe(true);
    });
  });

  describe("resetProgress", () => {
    it("clears completed days and start date", async () => {
      const repo = new LocalReadingRepository();
      await repo.startPlan();
      await repo.markDayComplete(1);
      await repo.resetProgress();

      expect(await repo.hasPlanStarted()).toBe(false);
      expect(await repo.isReadingCompleteToday()).toBe(false);
    });

    it("persists reset across instances", async () => {
      const repo1 = new LocalReadingRepository();
      await repo1.startPlan();
      await repo1.markDayComplete(1);
      await repo1.resetProgress();

      const repo2 = new LocalReadingRepository();
      expect(await repo2.hasPlanStarted()).toBe(false);
    });
  });

  describe("auth (no-op for local)", () => {
    it("getStatus returns authenticated", () => {
      const repo = new LocalReadingRepository();
      expect(repo.getStatus()).toBe("authenticated");
    });

    it("authenticate is a no-op", async () => {
      const repo = new LocalReadingRepository();
      await expect(
        repo.authenticate({ token: "test" })
      ).resolves.toBeUndefined();
    });

    it("logout changes status to idle", async () => {
      const repo = new LocalReadingRepository();
      await repo.logout();
      expect(repo.getStatus()).toBe("idle");
    });
  });
});
