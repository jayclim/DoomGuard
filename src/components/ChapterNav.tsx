// src/components/ChapterNav.tsx
// ─────────────────────────────────────────────────────────
// Horizontal tab bar for navigating between today's chapters.
// ─────────────────────────────────────────────────────────

import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { ChapterRef } from "../domain/models";

interface ChapterNavProps {
  chapters: ChapterRef[];
  activeIndex: number;
  completedIndices: Set<number>;
  onSelect: (index: number) => void;
}

export function ChapterNav({
  chapters,
  activeIndex,
  completedIndices,
  onSelect,
}: ChapterNavProps) {
  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {chapters.map((ch, i) => {
          const isActive = i === activeIndex;
          const isDone = completedIndices.has(i);

          return (
            <TouchableOpacity
              key={`${ch.book}-${ch.chapter}`}
              onPress={() => onSelect(i)}
              style={[
                styles.tab,
                isActive && styles.tabActive,
                isDone && !isActive && styles.tabDone,
              ]}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.tabText,
                  isActive && styles.tabTextActive,
                  isDone && !isActive && styles.tabTextDone,
                ]}
              >
                {ch.bookDisplay} {ch.chapter}
              </Text>
              {isDone && (
                <Text style={styles.checkmark}>✓</Text>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1,
    borderBottomColor: "#2D2620",
    backgroundColor: "#151210",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    gap: 6,
  },
  tabActive: {
    backgroundColor: "#C4A97D",
    borderColor: "#C4A97D",
  },
  tabDone: {
    borderColor: "#4A6741",
    backgroundColor: "#1A2418",
  },
  tabText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#8B7D6B",
  },
  tabTextActive: {
    color: "#151210",
    fontWeight: "600",
  },
  tabTextDone: {
    color: "#6B8F63",
  },
  checkmark: {
    fontSize: 12,
    color: "#6B8F63",
    fontWeight: "700",
  },
});
