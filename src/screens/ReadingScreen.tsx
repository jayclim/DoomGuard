// src/screens/ReadingScreen.tsx
// ---------------------------------------------------------
// Bible reader. Now a standalone navigation screen that
// accepts { dayNumber } route params.
//
// dayNumber > 0  → plan reading (today or catch-up)
// dayNumber === -1  → free read (book + chapter from params)
// ---------------------------------------------------------

import React, { useState, useCallback, useRef, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import type { DayEntry, Chapter, ChapterRef } from "../domain/models";
import { getDayEntry, calculatePlanDay } from "../data/reading-plan";
import { getReadingService } from "../services/factory";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";
import { useScripture } from "../hooks/useScripture";
import { useCommentary } from "../hooks/useCommentary";
import { useStreak } from "../hooks/useStreak";
import { VerseList } from "../components/VerseList";
import { ChapterNav } from "../components/ChapterNav";
import { CommentaryPanel } from "../components/CommentaryPanel";

type Props = NativeStackScreenProps<RootStackParamList, "Reading">;

export function ReadingScreen({ route, navigation }: Props) {
  const { dayNumber, book, bookDisplay, chapter: freeChapter } = route.params;
  const isFreeRead = dayNumber === -1;

  // Build the day entry — either from the plan or from free-read params
  const dayEntry: DayEntry | null = useMemo(() => {
    if (isFreeRead && book && freeChapter) {
      return {
        day: -1,
        label: `${bookDisplay ?? book} ${freeChapter}`,
        chapters: [
          {
            book,
            bookDisplay: bookDisplay ?? book,
            chapter: freeChapter,
          },
        ],
      };
    }
    return dayNumber > 0 ? (getDayEntry(dayNumber) ?? null) : null;
  }, [dayNumber, isFreeRead, book, bookDisplay, freeChapter]);

  const chapterRefs: ChapterRef[] = dayEntry?.chapters ?? [];
  const { chapters, loading, error, refresh: retryScripture } = useScripture(chapterRefs);
  const {
    commentary,
    loading: commentaryLoading,
    error: commentaryError,
    isAvailable: aiAvailable,
    fetchCommentary,
    explainVerses,
  } = useCommentary();
  const { recordCompletion } = useStreak();

  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [readChapters, setReadChapters] = useState<Set<number>>(new Set());
  const [showCommentary, setShowCommentary] = useState(false);
  const [verseExplanation, setVerseExplanation] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const activeChapter: Chapter | null = chapters[activeChapterIdx] ?? null;
  const allRead = readChapters.size >= chapterRefs.length;

  // Determine if this is today's reading
  const isTodayReading = useMemo(() => {
    if (isFreeRead || dayNumber <= 0) return false;
    const svc = getReadingService() as LocalReadingRepository;
    // Synchronous check — we just compare day numbers
    return true; // Will be validated at completion time
  }, [isFreeRead, dayNumber]);

  // ── Mark chapter as read when scrolled to bottom ────────

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const distanceFromBottom =
        contentSize.height - layoutMeasurement.height - contentOffset.y;

      if (distanceFromBottom < 80) {
        setReadChapters((prev) => {
          const next = new Set(prev);
          next.add(activeChapterIdx);
          return next;
        });
      }
    },
    [activeChapterIdx]
  );

  // ── Switch chapter tab ──────────────────────────────────

  const handleSelectChapter = useCallback(
    (idx: number) => {
      setActiveChapterIdx(idx);
      setShowCommentary(false);
      setVerseExplanation(null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    []
  );

  // ── AI: chapter commentary ──────────────────────────────

  const handleStudyNotes = useCallback(() => {
    if (!activeChapter) return;
    setVerseExplanation(null);
    setShowCommentary(true);
    fetchCommentary(activeChapter);
  }, [activeChapter, fetchCommentary]);

  // ── AI: verse explanation (long-press) ──────────────────

  const handleExplainVerse = useCallback(
    async (verseNum: number) => {
      if (!activeChapter || !aiAvailable) return;
      setShowCommentary(true);
      setVerseExplanation("Loading...");
      const explanation = await explainVerses(activeChapter, verseNum, verseNum);
      setVerseExplanation(explanation ?? "Could not generate explanation.");
    },
    [activeChapter, aiAvailable, explainVerses]
  );

  // ── Mark day complete ───────────────────────────────────

  const handleComplete = useCallback(async () => {
    if (isFreeRead) {
      navigation.goBack();
      return;
    }

    if (!allRead) {
      Alert.alert(
        "Keep reading",
        "Scroll through all chapters before marking complete."
      );
      return;
    }

    await getReadingService().markDayComplete(dayNumber);
    await recordCompletion();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    // Check if this was today's reading
    const svc = getReadingService() as LocalReadingRepository;
    const startDate = await svc.getStartDate();
    const todayNum = startDate ? calculatePlanDay(startDate) : 1;

    if (dayNumber === todayNum) {
      // Today's reading done — go to Instagram
      navigation.navigate("Home");
    } else {
      // Past day — go back to DoomGuard hub
      navigation.goBack();
    }
  }, [isFreeRead, allRead, dayNumber, navigation, recordCompletion]);

  // ── Loading / error states ──────────────────────────────

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#C4A97D" />
        <Text style={styles.loadingText}>Loading scripture...</Text>
      </View>
    );
  }

  if (error || !activeChapter) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error ?? "No chapter found."}</Text>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={retryScripture}
          activeOpacity={0.8}
        >
          <Text style={styles.retryBtnText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Button text varies by mode ─────────────────────────

  let completeBtnText = "Keep Reading...";
  if (allRead) {
    if (isFreeRead) {
      completeBtnText = "Done";
    } else {
      completeBtnText = "Mark Complete";
    }
  }

  return (
    <View style={styles.root}>
      {/* Day label */}
      <View style={styles.dayHeader}>
        <Text style={styles.dayLabel}>{dayEntry?.label ?? ""}</Text>
        {!isFreeRead && (
          <Text style={styles.progress}>
            {readChapters.size}/{chapterRefs.length} read
          </Text>
        )}
      </View>

      {/* Chapter tabs */}
      {chapterRefs.length > 1 && (
        <ChapterNav
          chapters={chapterRefs}
          activeIndex={activeChapterIdx}
          completedIndices={readChapters}
          onSelect={handleSelectChapter}
        />
      )}

      {/* Scripture body */}
      <ScrollView
        ref={scrollRef}
        style={styles.scrollArea}
        onScroll={handleScroll}
        scrollEventThrottle={200}
        contentContainerStyle={styles.scrollContent}
      >
        <VerseList
          chapter={activeChapter}
          onExplainVerse={aiAvailable ? handleExplainVerse : undefined}
        />

        {/* Scroll-to-bottom hint */}
        {!readChapters.has(activeChapterIdx) && (
          <Text style={styles.scrollHint}>Scroll to finish this chapter</Text>
        )}

        {/* Study Notes button */}
        {aiAvailable && (
          <TouchableOpacity
            style={styles.studyNotesBtn}
            onPress={handleStudyNotes}
            activeOpacity={0.8}
          >
            <Text style={styles.studyNotesBtnText}>Study Notes</Text>
          </TouchableOpacity>
        )}

        <View style={{ height: showCommentary ? 300 : 100 }} />
      </ScrollView>

      {/* Mark Complete floating button */}
      {!isFreeRead && (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.completeBtn, allRead && styles.completeBtnReady]}
            onPress={handleComplete}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.completeBtnText,
                allRead && styles.completeBtnTextReady,
              ]}
            >
              {completeBtnText}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Free read: simple done button */}
      {isFreeRead && (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.completeBtn, styles.completeBtnReady]}
            onPress={() => navigation.goBack()}
            activeOpacity={0.8}
          >
            <Text style={styles.completeBtnTextReady}>Done</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* AI Commentary drawer */}
      <CommentaryPanel
        commentary={commentary}
        loading={commentaryLoading}
        error={commentaryError}
        visible={showCommentary}
        onClose={() => setShowCommentary(false)}
        verseExplanation={verseExplanation}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#121010" },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#121010",
    padding: 24,
  },
  loadingText: { color: "#8B7D6B", fontSize: 14, marginTop: 12 },
  errorText: { color: "#CF6679", fontSize: 16, textAlign: "center" },
  retryBtn: {
    marginTop: 20,
    backgroundColor: "#2D2620",
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 10,
  },
  retryBtnText: { color: "#C4A97D", fontSize: 15, fontWeight: "600" },

  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    backgroundColor: "#151210",
  },
  dayLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#C4A97D",
    letterSpacing: 0.5,
    flex: 1,
  },
  progress: { fontSize: 12, color: "#6B8F63", fontWeight: "500" },

  scrollArea: { flex: 1 },
  scrollContent: { paddingTop: 16 },
  scrollHint: {
    textAlign: "center",
    color: "#4A3F34",
    fontSize: 13,
    marginVertical: 16,
  },

  studyNotesBtn: {
    alignSelf: "center",
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#C4A97D",
    borderRadius: 24,
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginVertical: 16,
  },
  studyNotesBtnText: {
    color: "#C4A97D",
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: 0.3,
  },

  bottomBar: {
    padding: 16,
    paddingBottom: 32,
    backgroundColor: "#151210",
    borderTopWidth: 1,
    borderTopColor: "#2D2620",
  },
  completeBtn: {
    backgroundColor: "#2D2620",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  completeBtnReady: { backgroundColor: "#C4A97D" },
  completeBtnText: { color: "#6B5E50", fontSize: 16, fontWeight: "600" },
  completeBtnTextReady: { color: "#151210", fontSize: 16, fontWeight: "600" },
});
