// src/screens/PlanViewerScreen.tsx
// ---------------------------------------------------------
// Full 365-day reading plan browser with completion status.
// Each day has a dropdown button showing individual chapters.
// ---------------------------------------------------------

import React, { useCallback, useRef, useEffect, useState } from "react";
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { usePlanData } from "../hooks/usePlanData";
import type { PlanDayInfo } from "../hooks/usePlanData";
import { ProgressBar } from "../components/ProgressBar";

export function PlanViewerScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { planDays, completedCount, todayIndex, loading } = usePlanData();
  const listRef = useRef<FlatList<PlanDayInfo>>(null);
  const [expandedDay, setExpandedDay] = useState<number | null>(null);

  // Auto-scroll to today on mount
  useEffect(() => {
    if (!loading && planDays.length > 0 && todayIndex >= 0) {
      setTimeout(() => {
        listRef.current?.scrollToIndex({
          index: Math.max(0, todayIndex - 2),
          animated: false,
        });
      }, 300);
    }
  }, [loading, planDays.length, todayIndex]);

  const toggleDay = useCallback((dayNumber: number) => {
    setExpandedDay((prev) => (prev === dayNumber ? null : dayNumber));
  }, []);

  const openChapter = useCallback(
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

  const openDay = useCallback(
    (dayNumber: number) => {
      navigation.navigate("Reading", { dayNumber });
    },
    [navigation]
  );

  const renderItem = useCallback(
    ({ item }: { item: PlanDayInfo }) => {
      const { entry, isCompleted, isToday, isMissed } = item;
      const isExpanded = expandedDay === entry.day;

      let statusIcon = "○";
      let statusColor = "#4A3F34";
      if (isCompleted) {
        statusIcon = "✓";
        statusColor = "#6B8F63";
      } else if (isToday) {
        statusIcon = "●";
        statusColor = "#C4A97D";
      } else if (isMissed) {
        statusIcon = "!";
        statusColor = "#CF6679";
      }

      return (
        <View>
          <View style={[styles.row, isToday && styles.rowToday]}>
            {/* Status + label */}
            <TouchableOpacity
              style={styles.rowMain}
              onPress={() => openDay(entry.day)}
              activeOpacity={0.7}
            >
              <Text style={[styles.statusIcon, { color: statusColor }]}>
                {statusIcon}
              </Text>
              <View style={styles.rowTextCol}>
                <Text
                  style={[
                    styles.rowDay,
                    isToday && styles.rowDayToday,
                    isCompleted && styles.rowDayDone,
                  ]}
                >
                  Day {entry.day}
                </Text>
                <Text
                  style={[
                    styles.rowLabel,
                    isToday && styles.rowLabelToday,
                    isCompleted && styles.rowLabelDone,
                  ]}
                  numberOfLines={1}
                >
                  {entry.chapters
                    .map((c) => `${c.bookDisplay} ${c.chapter}`)
                    .join(", ")}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Dropdown toggle */}
            <TouchableOpacity
              style={styles.dropdownBtn}
              onPress={() => toggleDay(entry.day)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                <Path
                  d={isExpanded ? "M18 15l-6-6-6 6" : "M6 9l6 6 6-6"}
                  stroke="#8B7D6B"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>
          </View>

          {/* Expanded chapter list */}
          {isExpanded && (
            <View style={styles.chapterList}>
              {entry.chapters.map((ch, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.chapterRow}
                  onPress={() => openChapter(ch.book, ch.bookDisplay, ch.chapter)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.chapterDot}>•</Text>
                  <Text style={styles.chapterLabel}>
                    {ch.bookDisplay} {ch.chapter}
                  </Text>
                  <Text style={styles.chapterAction}>Read</Text>
                </TouchableOpacity>
              ))}

              {entry.chapters.length > 1 && (
                <TouchableOpacity
                  style={styles.readAllBtn}
                  onPress={() => openDay(entry.day)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.readAllText}>Read All Chapters</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      );
    },
    [expandedDay, openDay, openChapter, toggleDay]
  );

  const keyExtractor = useCallback(
    (item: PlanDayInfo) => String(item.entry.day),
    []
  );

  const remaining = 365 - completedCount;

  return (
    <View style={styles.container}>
      <ProgressBar completedDays={completedCount} totalDays={365} />
      <Text style={styles.summary}>
        {completedCount} completed · {remaining} remaining
      </Text>

      <FlatList
        ref={listRef}
        data={planDays}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        onScrollToIndexFailed={() => {}}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121010" },
  summary: {
    textAlign: "center",
    fontSize: 12,
    color: "#8B7D6B",
    marginBottom: 8,
  },
  listContent: { paddingBottom: 40 },

  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#1C1814",
  },
  rowToday: {
    backgroundColor: "#1C1814",
    borderLeftWidth: 3,
    borderLeftColor: "#C4A97D",
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  statusIcon: {
    width: 24,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  rowTextCol: {
    flex: 1,
    marginLeft: 10,
  },
  rowDay: {
    fontSize: 13,
    fontWeight: "600",
    color: "#D4C8B8",
  },
  rowDayToday: { color: "#C4A97D" },
  rowDayDone: { color: "#8B7D6B" },
  rowLabel: {
    fontSize: 12,
    color: "#8B7D6B",
    marginTop: 1,
  },
  rowLabelToday: { color: "#C4A97D" },
  rowLabelDone: { color: "#6B5E50" },

  dropdownBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  chapterList: {
    backgroundColor: "#1C1814",
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2D2620",
  },
  chapterRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingLeft: 34,
  },
  chapterDot: {
    color: "#4A3F34",
    fontSize: 14,
    marginRight: 10,
  },
  chapterLabel: {
    flex: 1,
    fontSize: 14,
    color: "#D4C8B8",
  },
  chapterAction: {
    fontSize: 13,
    color: "#C4A97D",
    fontWeight: "600",
  },
  readAllBtn: {
    marginTop: 4,
    marginBottom: 4,
    marginLeft: 34,
    backgroundColor: "#2D2620",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: "center",
  },
  readAllText: {
    fontSize: 13,
    color: "#C4A97D",
    fontWeight: "600",
  },
});
