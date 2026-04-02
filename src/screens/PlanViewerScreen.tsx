// src/screens/PlanViewerScreen.tsx
// ---------------------------------------------------------
// Reading plan browser with completion status.
// For catch-up mode, shows a toggle between the original
// 365-day plan and the expedited catch-up plan.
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

type PlanTab = "catchup" | "original";

export function PlanViewerScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {
    planDays,
    originalDays,
    completedCount,
    todayIndex,
    originalTodayIndex,
    displayTotal,
    isCatchUpMode,
    loading,
  } = usePlanData();
  const listRef = useRef<FlatList<PlanDayInfo>>(null);
  const [expandedDay, setExpandedDay] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<PlanTab>("catchup");

  const activeDays = activeTab === "original" ? originalDays : planDays;
  const activeIndex = activeTab === "original" ? originalTodayIndex : todayIndex;

  // Auto-scroll to today on mount / tab change
  useEffect(() => {
    if (!loading && activeDays.length > 0 && activeIndex >= 0) {
      setTimeout(() => {
        listRef.current?.scrollToIndex({
          index: Math.max(0, activeIndex - 2),
          animated: false,
        });
      }, 300);
    }
  }, [loading, activeDays.length, activeIndex, activeTab]);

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
      // Only allow navigating to catch-up plan days (those can be read)
      if (activeTab === "catchup") {
        navigation.navigate("Reading", { dayNumber });
      }
    },
    [navigation, activeTab]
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
            <TouchableOpacity
              style={styles.rowMain}
              onPress={() => openDay(entry.day)}
              activeOpacity={activeTab === "catchup" ? 0.7 : 1}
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

              {entry.chapters.length > 1 && activeTab === "catchup" && (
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
    [expandedDay, openDay, openChapter, toggleDay, activeTab]
  );

  const keyExtractor = useCallback(
    (item: PlanDayInfo) => `${activeTab}-${item.entry.day}`,
    [activeTab]
  );

  const totalDays = displayTotal > 0 ? displayTotal : planDays.length;
  const remaining = totalDays - completedCount;

  return (
    <View style={styles.container}>
      <ProgressBar completedDays={completedCount} totalDays={totalDays} />
      <Text style={styles.summary}>
        {completedCount} completed · {remaining} remaining
      </Text>

      {/* Tab toggle — only for catch-up mode */}
      {isCatchUpMode && (
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tab, activeTab === "catchup" && styles.tabActive]}
            onPress={() => { setActiveTab("catchup"); setExpandedDay(null); }}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeTab === "catchup" && styles.tabTextActive]}>
              Catch-Up Plan
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === "original" && styles.tabActive]}
            onPress={() => { setActiveTab("original"); setExpandedDay(null); }}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeTab === "original" && styles.tabTextActive]}>
              Original Plan
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        ref={listRef}
        data={activeDays}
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
    fontSize: 14,
    color: "#8B7D6B",
    marginBottom: 10,
  },
  tabRow: {
    flexDirection: "row",
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: "#1C1814",
    borderRadius: 10,
    overflow: "hidden",
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
  },
  tabActive: {
    backgroundColor: "#2D2620",
  },
  tabText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#8B7D6B",
  },
  tabTextActive: {
    color: "#C4A97D",
  },
  listContent: { paddingBottom: 40 },

  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    paddingHorizontal: 20,
    paddingVertical: 10,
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
    width: 28,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  rowTextCol: {
    flex: 1,
    marginLeft: 12,
  },
  rowDay: {
    fontSize: 15,
    fontWeight: "600",
    color: "#D4C8B8",
  },
  rowDayToday: { color: "#C4A97D" },
  rowDayDone: { color: "#8B7D6B" },
  rowLabel: {
    fontSize: 14,
    color: "#8B7D6B",
    marginTop: 2,
  },
  rowLabelToday: { color: "#C4A97D" },
  rowLabelDone: { color: "#6B5E50" },

  dropdownBtn: {
    width: 40,
    height: 40,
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
    paddingVertical: 12,
    paddingLeft: 40,
  },
  chapterDot: {
    color: "#4A3F34",
    fontSize: 16,
    marginRight: 12,
  },
  chapterLabel: {
    flex: 1,
    fontSize: 16,
    color: "#D4C8B8",
  },
  chapterAction: {
    fontSize: 15,
    color: "#C4A97D",
    fontWeight: "600",
  },
  readAllBtn: {
    marginTop: 6,
    marginBottom: 6,
    marginLeft: 40,
    backgroundColor: "#2D2620",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: "center",
  },
  readAllText: {
    fontSize: 15,
    color: "#C4A97D",
    fontWeight: "600",
  },
});
