// src/screens/CelebrationScreen.tsx
// ─────────────────────────────────────────────────────────
// Brief celebration shown after marking the day complete.
// Auto-transitions after 2.5 seconds, or tap to skip.
// ─────────────────────────────────────────────────────────

import React, { useEffect } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface CelebrationScreenProps {
  dayLabel: string;
  currentStreak: number;
  onContinue: () => void;
}

export function CelebrationScreen({ dayLabel, currentStreak, onContinue }: CelebrationScreenProps) {
  useEffect(() => {
    const timer = setTimeout(onContinue, 2500);
    return () => clearTimeout(timer);
  }, [onContinue]);

  return (
    <TouchableOpacity
      style={styles.root}
      activeOpacity={1}
      onPress={onContinue}
    >
      <View style={styles.content}>
        <Text style={styles.checkmark}>✓</Text>
        <Text style={styles.title}>Today's reading: complete!</Text>
        <Text style={styles.dayLabel}>{dayLabel}</Text>

        {currentStreak > 0 && (
          <View style={styles.streakBadge}>
            <Text style={styles.streakNumber}>{currentStreak}</Text>
            <Text style={styles.streakLabel}>
              day{currentStreak !== 1 ? "s" : ""} streak
            </Text>
          </View>
        )}

        <Text style={styles.cta}>Tap to open Instagram</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#121010",
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    alignItems: "center",
    paddingHorizontal: 32,
  },
  checkmark: {
    fontSize: 64,
    color: "#6B8F63",
    marginBottom: 24,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: "#E8E0D4",
    fontFamily: "serif",
    textAlign: "center",
    marginBottom: 8,
  },
  dayLabel: {
    fontSize: 15,
    color: "#C4A97D",
    fontWeight: "500",
    marginBottom: 32,
  },
  streakBadge: {
    flexDirection: "row",
    alignItems: "baseline",
    backgroundColor: "#1A2418",
    borderWidth: 1,
    borderColor: "#4A6741",
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginBottom: 32,
    gap: 6,
  },
  streakNumber: {
    fontSize: 28,
    fontWeight: "800",
    color: "#6B8F63",
  },
  streakLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: "#6B8F63",
  },
  cta: {
    fontSize: 14,
    color: "#4A3F34",
    fontWeight: "500",
  },
});
