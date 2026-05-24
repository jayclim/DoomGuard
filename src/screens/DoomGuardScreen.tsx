// src/screens/DoomGuardScreen.tsx
// ---------------------------------------------------------
// The DoomGuard hub screen. Shows today's reading plan,
// progress bar, streak, verse of the day, and quick actions.
// ---------------------------------------------------------

import React, { useState, useCallback, useEffect } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { RootStackParamList, DoomGuardTabParamList } from "../navigation/AppNavigator";
import type { DayEntry, PlanConfig } from "../domain/models";
import { useBibleReading } from "../hooks/useBibleReading";
import { useStreak } from "../hooks/useStreak";
import { getReadingService } from "../services/factory";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";
import { calculatePlanDay, BOOKS, findChapterIndex } from "../data/reading-plan";
import { ProgressBar } from "../components/ProgressBar";
import { ChatButton } from "../components/ChatButton";
import { useChatOverlay } from "../navigation/AppNavigator";

const SERIF_REGULAR = Platform.select({ ios: "Georgia", default: "NotoSerif_400Regular" });

type NavProp = CompositeNavigationProp<
  BottomTabNavigationProp<DoomGuardTabParamList, "Today">,
  NativeStackNavigationProp<RootStackParamList>
>;

interface VerseData {
  verse: string;
  reference: string;
  version?: string;
}

export function DoomGuardScreen() {
  const navigation = useNavigation<NavProp>();
  const { openChat } = useChatOverlay();
  const { isComplete, todayEntry, plan, refresh } = useBibleReading();
  const { streak } = useStreak();
  const [missedDays, setMissedDays] = useState<DayEntry[]>([]);
  const [verseOfDay, setVerseOfDay] = useState<VerseData | null>(null);
  const [verseLoading, setVerseLoading] = useState(true);
  const [planConfig, setPlanConfig] = useState<PlanConfig | null>(null);
  const [extraChapters, setExtraChapters] = useState(0);
  const [partialProgress, setPartialProgress] = useState<number[]>([]);

  // Refresh data on focus
  useFocusEffect(useCallback(() => {
    refresh();
    const svc = getReadingService() as LocalReadingRepository;
    svc.getPlanConfig().then(setPlanConfig).catch(() => {});
    svc.getExtraReadingToday().then(setExtraChapters).catch(() => setExtraChapters(0));
    getReadingService()
      .getIncompletePastDays()
      .then(setMissedDays)
      .catch(() => setMissedDays([]));
  }, [refresh]));

  // Load partial progress for today's reading
  useFocusEffect(useCallback(() => {
    if (!todayEntry || isComplete) {
      setPartialProgress([]);
      return;
    }
    const svc = getReadingService() as LocalReadingRepository;
    svc.getPartialProgress(todayEntry.day).then(setPartialProgress).catch(() => setPartialProgress([]));
  }, [todayEntry, isComplete]));

  // Fetch verse of the day
  useEffect(() => {
    (async () => {
      setVerseLoading(true);
      try {
        const res = await fetch(
          "https://beta.ourmanna.com/api/v1/get?format=json&order=daily"
        );
        if (!res.ok) throw new Error("Failed");
        const json = await res.json();
        const detail = json?.verse?.details;
        if (detail?.text && detail?.reference) {
          setVerseOfDay({
            verse: detail.text.trim(),
            reference: detail.reference.trim(),
            version: detail.version?.trim(),
          });
        }
      } catch {
        // Non-fatal — verse of the day is optional
      } finally {
        setVerseLoading(false);
      }
    })();
  }, []);

  const openReading = useCallback(
    (dayNumber: number, initialChapterIdx?: number) => {
      navigation.navigate("Reading", { dayNumber, initialChapterIdx });
    },
    [navigation]
  );

  const openInstagram = useCallback(() => {
    navigation.navigate("Instagram");
  }, [navigation]);

  const openBibleBrowser = useCallback(() => {
    navigation.navigate("Bible");
  }, [navigation]);

  const openPlanViewer = useCallback(() => {
    navigation.navigate("PlanViewer");
  }, [navigation]);

  const openReadAhead = useCallback(() => {
    if (!todayEntry || todayEntry.chapters.length === 0) return;
    const lastCh = todayEntry.chapters[todayEntry.chapters.length - 1];
    // Find the next chapter after today's last assigned + any extra already read
    const lastIdx = findChapterIndex(lastCh.book, lastCh.chapter);
    const targetIdx = lastIdx + 1 + extraChapters;
    // Walk the BOOKS list to find the corresponding book/chapter
    let cumulative = 0;
    for (const b of BOOKS) {
      if (cumulative + b.chapters > targetIdx) {
        const ch = targetIdx - cumulative + 1;
        navigation.navigate("Reading", {
          dayNumber: -1,
          book: b.key,
          bookDisplay: b.name,
          chapter: ch,
          readAhead: true,
        });
        return;
      }
      cumulative += b.chapters;
    }
    // Fallback: end of Bible
    const lastBook = BOOKS[BOOKS.length - 1];
    navigation.navigate("Reading", {
      dayNumber: -1,
      book: lastBook.key,
      bookDisplay: lastBook.name,
      chapter: lastBook.chapters,
      readAhead: true,
    });
  }, [todayEntry, extraChapters, navigation]);

  const completedCount = plan?.completedDays ?? 0;
  const totalDays = plan?.totalDays ?? 365;
  const isVotdMode = planConfig?.mode === "just-read" && planConfig?.dailyType === "votd";
  const isCatchUp = planConfig?.mode === "catching-up";
  const displayTotalDays = totalDays;

  const todayDay = todayEntry?.day ?? 1;

  // For catch-up: show overall timeline position using original values
  // (plan may have been regenerated, resetting startDate/catchUpDays)
  let displayDay = todayDay;
  let displayDayTotal = isCatchUp ? (planConfig?.catchUpDays ?? totalDays) : displayTotalDays;
  if (isCatchUp && planConfig?.originalStartDate && planConfig?.originalCatchUpDays) {
    const origStart = new Date(planConfig.originalStartDate);
    displayDay = calculatePlanDay(origStart, new Date(), planConfig.originalCatchUpDays);
    displayDayTotal = planConfig.originalCatchUpDays;
  }

  const markVotdComplete = useCallback(async () => {
    if (!plan) return;
    // For VOTD mode, mark the current "day number" as complete.
    const svc = getReadingService() as LocalReadingRepository;
    const startDate = await svc.getStartDate();
    if (!startDate) return;
    const dayNum = calculatePlanDay(startDate, new Date(), 999999);
    await svc.markDayComplete(dayNum);
    refresh();
  }, [plan, refresh]);

  const statusBarHeight = Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 44;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* ── Header ── */}
      <View style={[styles.header, { paddingTop: statusBarHeight + 16 }]}>
        <View>
          <Text style={styles.title}>DoomGuard</Text>
          <Text style={styles.dayLabel}>
            {totalDays > 0 ? `Day ${displayDay} of ${displayDayTotal}` : isVotdMode ? "Verse of the Day" : "Daily Reading"}
          </Text>
        </View>
        <ChatButton onPress={() => openChat()} />
      </View>

      {/* ── Progress bar ── */}
      {totalDays > 0 && (
        <TouchableOpacity onPress={openPlanViewer} activeOpacity={0.7}>
          <ProgressBar completedDays={completedCount} totalDays={displayTotalDays} />
          <Text style={styles.viewPlanHint}>Tap to view full plan</Text>
        </TouchableOpacity>
      )}

      {/* ── Streak ── */}
      {streak && streak.currentStreak > 0 && (
        <View style={styles.streakRow}>
          <Text style={styles.streakText}>
            {streak.currentStreak} day streak
          </Text>
          {streak.longestStreak > streak.currentStreak && (
            <Text style={styles.streakBest}>Best: {streak.longestStreak}</Text>
          )}
        </View>
      )}

      {/* ── Today's Reading ── */}
      {!isVotdMode && <View style={styles.card}>
        <Text style={styles.cardTitle}>TODAY'S READING</Text>
        {todayEntry ? (
          <>
            <Text style={styles.cardLabel}>{todayEntry.label}</Text>
            <View style={styles.chapterList}>
              {todayEntry.chapters.map((ch, i) => {
                const isRead = partialProgress.includes(i);
                return (
                  <View key={i} style={[styles.chapterPill, isRead && styles.chapterPillRead]}>
                    {isRead && <Text style={styles.chapterCheck}>&#10003; </Text>}
                    <Text style={[styles.chapterItem, isRead && styles.chapterItemRead]}>
                      {ch.bookDisplay} {ch.chapter}
                    </Text>
                  </View>
                );
              })}
            </View>
            {partialProgress.length > 0 && !isComplete && (
              <Text style={styles.partialCounter}>
                {partialProgress.length}/{todayEntry.chapters.length} chapters read
              </Text>
            )}
            {isComplete ? (
              isCatchUp ? (
                <>
                  <View style={styles.completedBadge}>
                    <Text style={styles.completedText}>
                      Completed{extraChapters > 0 ? ` · ${extraChapters} extra` : ""}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.readBtn, { marginTop: 12 }]}
                    onPress={openReadAhead}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.readBtnText}>Read Ahead</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <View style={styles.completedBadge}>
                  <Text style={styles.completedText}>Completed</Text>
                </View>
              )
            ) : (
              <TouchableOpacity
                style={styles.readBtn}
                onPress={() => {
                  const firstUnread = todayEntry!.chapters.findIndex((_, i) => !partialProgress.includes(i));
                  openReading(todayDay, firstUnread > 0 ? firstUnread : undefined);
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.readBtnText}>Continue Reading</Text>
              </TouchableOpacity>
            )}
          </>
        ) : (
          <Text style={styles.cardMuted}>No reading scheduled for today.</Text>
        )}
      </View>}

      {/* ── Missed Days ── */}
      {missedDays.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>CATCH UP ({missedDays.length} missed)</Text>
          <Text style={styles.cardMuted}>
            Completing past days won't unlock Instagram.
          </Text>
          {missedDays.slice(0, 5).map((entry) => (
            <TouchableOpacity
              key={entry.day}
              style={styles.missedRow}
              onPress={() => openReading(entry.day)}
              activeOpacity={0.7}
            >
              <Text style={styles.missedLabel}>{entry.label}</Text>
              <Text style={styles.missedAction}>Read</Text>
            </TouchableOpacity>
          ))}
          {missedDays.length > 5 && (
            <Text style={styles.cardMuted}>
              ...and {missedDays.length - 5} more
            </Text>
          )}
        </View>
      )}

      {/* ── Verse of the Day ── */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>VERSE OF THE DAY</Text>
        {verseLoading && (
          <ActivityIndicator size="small" color="#C4A97D" style={{ paddingVertical: 16 }} />
        )}
        {verseOfDay && !verseLoading && (
          <>
            <Text style={[styles.verseText, { fontFamily: SERIF_REGULAR }]}>
              &ldquo;{verseOfDay.verse}&rdquo;
            </Text>
            <Text style={styles.verseRef}>
              — {verseOfDay.reference}{verseOfDay.version ? ` (${verseOfDay.version})` : ""}
            </Text>
            {isVotdMode && !isComplete && (
              <TouchableOpacity
                style={[styles.readBtn, { marginTop: 16 }]}
                onPress={markVotdComplete}
                activeOpacity={0.8}
              >
                <Text style={styles.readBtnText}>I've Read Today's Verse</Text>
              </TouchableOpacity>
            )}
            {isVotdMode && isComplete && (
              <View style={[styles.completedBadge, { marginTop: 16 }]}>
                <Text style={styles.completedText}>Completed</Text>
              </View>
            )}
          </>
        )}
        {!verseOfDay && !verseLoading && (
          <Text style={styles.cardMuted}>Could not load verse of the day.</Text>
        )}
      </View>

      {/* ── View Plan / Quick Read ── */}
      {totalDays > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>READING PLAN</Text>
          <Text style={styles.cardMuted}>
            View your full plan with completion status.
          </Text>
          <TouchableOpacity
            style={styles.browseBtn}
            onPress={openPlanViewer}
            activeOpacity={0.8}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"
                stroke="#151210"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Path
                d="M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z"
                stroke="#151210"
                strokeWidth={2}
              />
              <Path
                d="M9 12h6M9 16h6"
                stroke="#151210"
                strokeWidth={2}
                strokeLinecap="round"
              />
            </Svg>
            <Text style={styles.browseBtnText}>View Reading Plan</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>QUICK READ</Text>
        <Text style={styles.cardMuted}>
          Open any book and chapter outside your plan.
        </Text>
        <TouchableOpacity
          style={styles.browseBtn}
          onPress={openBibleBrowser}
          activeOpacity={0.8}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
            <Path
              d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"
              stroke="#151210"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"
              stroke="#151210"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <Text style={styles.browseBtnText}>Browse the Bible</Text>
        </TouchableOpacity>
      </View>

      {/* ── Quick Actions ── */}
      <View style={styles.actions}>
        {isComplete && (
          <TouchableOpacity
            style={[styles.actionBtn, styles.instagramBtn]}
            onPress={openInstagram}
            activeOpacity={0.7}
          >
            <Text style={[styles.actionBtnText, styles.instagramBtnText]}>
              Open Instagram
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );
}

// ── Styles ──────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121010" },
  content: { paddingBottom: 40 },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  title: { fontSize: 28, fontWeight: "700", color: "#E8E0D4" },
  dayLabel: { fontSize: 15, color: "#8B7D6B", marginTop: 4 },

  streakRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    marginBottom: 12,
    gap: 12,
  },
  streakText: { fontSize: 17, fontWeight: "600", color: "#C4A97D" },
  streakBest: { fontSize: 14, color: "#8B7D6B" },

  card: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: "#1C1814",
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.2,
    marginBottom: 10,
  },
  cardLabel: { fontSize: 18, fontWeight: "600", color: "#E8E0D4", marginBottom: 10 },
  cardMuted: { fontSize: 14, color: "#8B7D6B", marginBottom: 10, lineHeight: 20 },

  chapterList: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  chapterPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2D2620",
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  chapterPillRead: {
    backgroundColor: "#1A2418",
    borderWidth: 1,
    borderColor: "#4A6741",
  },
  chapterCheck: {
    fontSize: 13,
    color: "#6B8F63",
  },
  chapterItem: {
    fontSize: 15,
    color: "#D4C8B8",
  },
  chapterItemRead: {
    color: "#6B8F63",
  },
  partialCounter: {
    fontSize: 14,
    color: "#6B8F63",
    fontWeight: "500",
    marginBottom: 12,
  },

  completedBadge: {
    backgroundColor: "#1A2418",
    borderWidth: 1,
    borderColor: "#4A6741",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
  },
  completedText: { color: "#6B8F63", fontSize: 17, fontWeight: "600" },

  readBtn: {
    backgroundColor: "#C4A97D",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  readBtnText: { color: "#151210", fontSize: 17, fontWeight: "700" },

  // Verse of the day
  verseText: {
    fontSize: 19,
    lineHeight: 30,
    color: "#E8E0D4",
    letterSpacing: 0.3,
    marginBottom: 12,
  },
  verseRef: {
    fontSize: 15,
    color: "#C4A97D",
    fontWeight: "600",
    textAlign: "right",
  },

  // Browse button
  browseBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#C4A97D",
    paddingVertical: 16,
    borderRadius: 12,
    gap: 10,
  },
  browseBtnText: {
    color: "#151210",
    fontSize: 16,
    fontWeight: "700",
  },

  missedRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2D2620",
  },
  missedLabel: { color: "#D4C8B8", fontSize: 15, flex: 1 },
  missedAction: { color: "#C4A97D", fontSize: 15, fontWeight: "600" },

  actions: { paddingHorizontal: 20, gap: 12, marginTop: 8 },
  actionBtn: {
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  actionBtnText: { color: "#D4C8B8", fontSize: 17, fontWeight: "500" },
  instagramBtn: { backgroundColor: "#C4A97D", borderColor: "#C4A97D" },
  instagramBtnText: { color: "#151210", fontWeight: "700" },
  viewPlanHint: { textAlign: "center", fontSize: 12, color: "#8B7D6B", marginTop: 2, marginBottom: 4 },
});
