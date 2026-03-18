// src/screens/DoomGuardScreen.tsx
// ---------------------------------------------------------
// The DoomGuard hub screen. Three reading modes:
//   - On Track: today's assigned chapters
//   - Catching Up: missed past days
//   - Just Read: free book/chapter browser
// ---------------------------------------------------------

import React, { useState, useCallback, useEffect } from "react";
import {
  FlatList,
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
import type { DayEntry, ReadingMode } from "../domain/models";
import { useBibleReading } from "../hooks/useBibleReading";
import { useStreak } from "../hooks/useStreak";
import { useReadingMode } from "../hooks/useReadingMode";
import { getReadingService } from "../services/factory";
import { ProgressBar } from "../components/ProgressBar";
import { READING_PLAN } from "../data/reading-plan";

// ── Book data for Just Read browser ─────────────────────

interface BookInfo {
  key: string;
  name: string;
  chapters: number;
}

const BIBLE_BOOKS: BookInfo[] = [
  { key: "genesis", name: "Genesis", chapters: 50 },
  { key: "exodus", name: "Exodus", chapters: 40 },
  { key: "leviticus", name: "Leviticus", chapters: 27 },
  { key: "numbers", name: "Numbers", chapters: 36 },
  { key: "deuteronomy", name: "Deuteronomy", chapters: 34 },
  { key: "joshua", name: "Joshua", chapters: 24 },
  { key: "judges", name: "Judges", chapters: 21 },
  { key: "ruth", name: "Ruth", chapters: 4 },
  { key: "1samuel", name: "1 Samuel", chapters: 31 },
  { key: "2samuel", name: "2 Samuel", chapters: 24 },
  { key: "1kings", name: "1 Kings", chapters: 22 },
  { key: "2kings", name: "2 Kings", chapters: 25 },
  { key: "1chronicles", name: "1 Chronicles", chapters: 29 },
  { key: "2chronicles", name: "2 Chronicles", chapters: 36 },
  { key: "ezra", name: "Ezra", chapters: 10 },
  { key: "nehemiah", name: "Nehemiah", chapters: 13 },
  { key: "esther", name: "Esther", chapters: 10 },
  { key: "job", name: "Job", chapters: 42 },
  { key: "psalms", name: "Psalms", chapters: 150 },
  { key: "proverbs", name: "Proverbs", chapters: 31 },
  { key: "ecclesiastes", name: "Ecclesiastes", chapters: 12 },
  { key: "song-of-solomon", name: "Song of Solomon", chapters: 8 },
  { key: "isaiah", name: "Isaiah", chapters: 66 },
  { key: "jeremiah", name: "Jeremiah", chapters: 52 },
  { key: "lamentations", name: "Lamentations", chapters: 5 },
  { key: "ezekiel", name: "Ezekiel", chapters: 48 },
  { key: "daniel", name: "Daniel", chapters: 12 },
  { key: "hosea", name: "Hosea", chapters: 14 },
  { key: "joel", name: "Joel", chapters: 3 },
  { key: "amos", name: "Amos", chapters: 9 },
  { key: "obadiah", name: "Obadiah", chapters: 1 },
  { key: "jonah", name: "Jonah", chapters: 4 },
  { key: "micah", name: "Micah", chapters: 7 },
  { key: "nahum", name: "Nahum", chapters: 3 },
  { key: "habakkuk", name: "Habakkuk", chapters: 3 },
  { key: "zephaniah", name: "Zephaniah", chapters: 3 },
  { key: "haggai", name: "Haggai", chapters: 2 },
  { key: "zechariah", name: "Zechariah", chapters: 14 },
  { key: "malachi", name: "Malachi", chapters: 4 },
  { key: "matthew", name: "Matthew", chapters: 28 },
  { key: "mark", name: "Mark", chapters: 16 },
  { key: "luke", name: "Luke", chapters: 24 },
  { key: "john", name: "John", chapters: 21 },
  { key: "acts", name: "Acts", chapters: 28 },
  { key: "romans", name: "Romans", chapters: 16 },
  { key: "1corinthians", name: "1 Corinthians", chapters: 16 },
  { key: "2corinthians", name: "2 Corinthians", chapters: 13 },
  { key: "galatians", name: "Galatians", chapters: 6 },
  { key: "ephesians", name: "Ephesians", chapters: 6 },
  { key: "philippians", name: "Philippians", chapters: 4 },
  { key: "colossians", name: "Colossians", chapters: 4 },
  { key: "1thessalonians", name: "1 Thessalonians", chapters: 5 },
  { key: "2thessalonians", name: "2 Thessalonians", chapters: 3 },
  { key: "1timothy", name: "1 Timothy", chapters: 6 },
  { key: "2timothy", name: "2 Timothy", chapters: 4 },
  { key: "titus", name: "Titus", chapters: 3 },
  { key: "philemon", name: "Philemon", chapters: 1 },
  { key: "hebrews", name: "Hebrews", chapters: 13 },
  { key: "james", name: "James", chapters: 5 },
  { key: "1peter", name: "1 Peter", chapters: 5 },
  { key: "2peter", name: "2 Peter", chapters: 3 },
  { key: "1john", name: "1 John", chapters: 5 },
  { key: "2john", name: "2 John", chapters: 1 },
  { key: "3john", name: "3 John", chapters: 1 },
  { key: "jude", name: "Jude", chapters: 1 },
  { key: "revelation", name: "Revelation", chapters: 22 },
];

// ── Mode labels ─────────────────────────────────────────

const MODE_OPTIONS: { key: ReadingMode; label: string }[] = [
  { key: "on-track", label: "On Track" },
  { key: "catching-up", label: "Catch Up" },
  { key: "just-read", label: "Just Read" },
];

type NavProp = CompositeNavigationProp<
  BottomTabNavigationProp<DoomGuardTabParamList, "Today">,
  NativeStackNavigationProp<RootStackParamList>
>;

export function DoomGuardScreen() {
  const navigation = useNavigation<NavProp>();
  const { isComplete, todayEntry, plan, refresh } = useBibleReading();
  const { streak } = useStreak();
  const { mode, setMode } = useReadingMode();
  const [missedDays, setMissedDays] = useState<DayEntry[]>([]);
  const [expandedBook, setExpandedBook] = useState<string | null>(null);

  // Refresh data on focus
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // Load missed days for catching-up mode
  useEffect(() => {
    if (mode === "catching-up") {
      getReadingService()
        .getIncompletePastDays()
        .then(setMissedDays)
        .catch(() => setMissedDays([]));
    }
  }, [mode, isComplete]);

  const openSettings = useCallback(() => {
    navigation.navigate("Settings");
  }, [navigation]);

  const openReading = useCallback(
    (dayNumber: number) => {
      navigation.navigate("Reading", { dayNumber });
    },
    [navigation]
  );

  const openFreeRead = useCallback(
    (book: string, bookDisplay: string, chapter: number) => {
      navigation.navigate("Reading", {
        dayNumber: -1,
        book,
        bookDisplay,
        chapter,
      });
    },
    [navigation]
  );

  const openPlanViewer = useCallback(() => {
    navigation.navigate("Plan");
  }, [navigation]);

  const openInstagram = useCallback(() => {
    navigation.navigate("Home");
  }, [navigation]);

  const toggleBook = useCallback(
    (key: string) => {
      setExpandedBook((prev) => (prev === key ? null : key));
    },
    []
  );

  const completedCount = plan?.completedDays ?? 0;
  const todayDay = todayEntry?.day ?? 1;

  const statusBarHeight = Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 44;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* ── Header ── */}
      <View style={[styles.header, { paddingTop: statusBarHeight + 12 }]}>
        <View>
          <Text style={styles.title}>DoomGuard</Text>
          <Text style={styles.dayLabel}>Day {todayDay} of 365</Text>
        </View>
        <TouchableOpacity onPress={openSettings} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.gearIcon}>⚙</Text>
        </TouchableOpacity>
      </View>

      {/* ── Progress bar ── */}
      <ProgressBar completedDays={completedCount} totalDays={365} />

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

      {/* ── Mode toggle ── */}
      <View style={styles.modeRow}>
        {MODE_OPTIONS.map(({ key, label }) => {
          const active = key === mode;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.modeBtn, active && styles.modeBtnActive]}
              onPress={() => setMode(key)}
              activeOpacity={0.7}
            >
              <Text style={[styles.modeBtnText, active && styles.modeBtnTextActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ── Mode content ── */}
      {mode === "on-track" && (
        <OnTrackContent
          todayEntry={todayEntry}
          isComplete={isComplete}
          onRead={() => openReading(todayDay)}
        />
      )}

      {mode === "catching-up" && (
        <CatchingUpContent
          missedDays={missedDays}
          onRead={openReading}
        />
      )}

      {mode === "just-read" && (
        <JustReadContent
          expandedBook={expandedBook}
          onToggleBook={toggleBook}
          onSelectChapter={openFreeRead}
        />
      )}

      {/* ── Bottom actions ── */}
      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={openPlanViewer} activeOpacity={0.7}>
          <Text style={styles.actionBtnText}>View Full Plan</Text>
        </TouchableOpacity>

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

// ── On Track mode content ───────────────────────────────

function OnTrackContent({
  todayEntry,
  isComplete,
  onRead,
}: {
  todayEntry: DayEntry | null;
  isComplete: boolean;
  onRead: () => void;
}) {
  if (!todayEntry) {
    return (
      <View style={styles.card}>
        <Text style={styles.cardMuted}>No reading scheduled for today.</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>TODAY'S READING</Text>
      <Text style={styles.cardLabel}>{todayEntry.label}</Text>
      <View style={styles.chapterList}>
        {todayEntry.chapters.map((ch, i) => (
          <Text key={i} style={styles.chapterItem}>
            {ch.bookDisplay} {ch.chapter}
          </Text>
        ))}
      </View>
      {isComplete ? (
        <View style={styles.completedBadge}>
          <Text style={styles.completedText}>Completed</Text>
        </View>
      ) : (
        <TouchableOpacity style={styles.readBtn} onPress={onRead} activeOpacity={0.8}>
          <Text style={styles.readBtnText}>Continue Reading</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// ── Catching Up mode content ────────────────────────────

function CatchingUpContent({
  missedDays,
  onRead,
}: {
  missedDays: DayEntry[];
  onRead: (dayNumber: number) => void;
}) {
  if (missedDays.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.completedText}>You're all caught up!</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>MISSED DAYS ({missedDays.length})</Text>
      <Text style={styles.cardMuted}>
        Completing past days won't unlock Instagram — only today's reading does.
      </Text>
      {missedDays.slice(0, 20).map((entry) => (
        <TouchableOpacity
          key={entry.day}
          style={styles.missedRow}
          onPress={() => onRead(entry.day)}
          activeOpacity={0.7}
        >
          <Text style={styles.missedLabel}>{entry.label}</Text>
          <Text style={styles.missedAction}>Read</Text>
        </TouchableOpacity>
      ))}
      {missedDays.length > 20 && (
        <Text style={styles.cardMuted}>
          ...and {missedDays.length - 20} more
        </Text>
      )}
    </View>
  );
}

// ── Just Read mode content ──────────────────────────────

function JustReadContent({
  expandedBook,
  onToggleBook,
  onSelectChapter,
}: {
  expandedBook: string | null;
  onToggleBook: (key: string) => void;
  onSelectChapter: (book: string, bookDisplay: string, chapter: number) => void;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>BROWSE THE BIBLE</Text>
      <Text style={styles.cardMuted}>
        Free reading. Doesn't affect your daily plan or streak.
      </Text>
      {BIBLE_BOOKS.map((book) => {
        const isExpanded = expandedBook === book.key;
        return (
          <View key={book.key}>
            <TouchableOpacity
              style={styles.bookRow}
              onPress={() => onToggleBook(book.key)}
              activeOpacity={0.7}
            >
              <View style={styles.bookArrow}>
                <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
                  <Path
                    d={isExpanded ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"}
                    stroke="#8B7D6B"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
              <Text style={styles.bookName}>{book.name}</Text>
              <Text style={styles.bookChapters}>{book.chapters} ch</Text>
            </TouchableOpacity>
            {isExpanded && (
              <View style={styles.chapterGrid}>
                {Array.from({ length: book.chapters }, (_, i) => i + 1).map(
                  (ch) => (
                    <TouchableOpacity
                      key={ch}
                      style={styles.chapterCell}
                      onPress={() => onSelectChapter(book.key, book.name, ch)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.chapterCellText}>{ch}</Text>
                    </TouchableOpacity>
                  )
                )}
              </View>
            )}
          </View>
        );
      })}
    </View>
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
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 4,
  },
  title: { fontSize: 24, fontWeight: "700", color: "#E8E0D4" },
  dayLabel: { fontSize: 13, color: "#8B7D6B", marginTop: 2 },
  gearIcon: { fontSize: 24, color: "#C4A97D" },

  streakRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 8,
    gap: 12,
  },
  streakText: { fontSize: 15, fontWeight: "600", color: "#C4A97D" },
  streakBest: { fontSize: 12, color: "#8B7D6B" },

  modeRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    marginBottom: 16,
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  modeBtnActive: { borderColor: "#C4A97D", backgroundColor: "#2D2620" },
  modeBtnText: { color: "#8B7D6B", fontSize: 13, fontWeight: "500" },
  modeBtnTextActive: { color: "#C4A97D", fontWeight: "600" },

  card: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: "#1C1814",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  cardLabel: { fontSize: 16, fontWeight: "600", color: "#E8E0D4", marginBottom: 8 },
  cardMuted: { fontSize: 13, color: "#8B7D6B", marginBottom: 8, lineHeight: 18 },

  chapterList: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chapterItem: {
    fontSize: 13,
    color: "#D4C8B8",
    backgroundColor: "#2D2620",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },

  completedBadge: {
    backgroundColor: "#1A2418",
    borderWidth: 1,
    borderColor: "#4A6741",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
  },
  completedText: { color: "#6B8F63", fontSize: 15, fontWeight: "600" },

  readBtn: {
    backgroundColor: "#C4A97D",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  readBtnText: { color: "#151210", fontSize: 15, fontWeight: "600" },

  missedRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2D2620",
  },
  missedLabel: { color: "#D4C8B8", fontSize: 14, flex: 1 },
  missedAction: { color: "#C4A97D", fontSize: 14, fontWeight: "600" },

  bookRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2D2620",
  },
  bookArrow: { width: 20, alignItems: "center" as const, justifyContent: "center" as const },
  bookName: { color: "#D4C8B8", fontSize: 14, flex: 1 },
  bookChapters: { color: "#8B7D6B", fontSize: 12 },

  chapterGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingVertical: 8,
    paddingLeft: 20,
  },
  chapterCell: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#2D2620",
    alignItems: "center",
    justifyContent: "center",
  },
  chapterCellText: { color: "#D4C8B8", fontSize: 13, fontWeight: "500" },

  actions: { paddingHorizontal: 20, gap: 10, marginTop: 8 },
  actionBtn: {
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  actionBtnText: { color: "#D4C8B8", fontSize: 15, fontWeight: "500" },
  instagramBtn: { backgroundColor: "#C4A97D", borderColor: "#C4A97D" },
  instagramBtnText: { color: "#151210", fontWeight: "600" },
});
