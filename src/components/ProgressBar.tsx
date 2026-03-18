// src/components/ProgressBar.tsx

import React from "react";
import { StyleSheet, Text, View } from "react-native";

interface ProgressBarProps {
  completedDays: number;
  totalDays: number;
}

export function ProgressBar({ completedDays, totalDays }: ProgressBarProps) {
  const pct = totalDays > 0 ? Math.round((completedDays / totalDays) * 100) : 0;
  const widthPct = `${Math.min(pct, 100)}%`;

  return (
    <View style={styles.container}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: widthPct as unknown as number }]} />
      </View>
      <Text style={styles.label}>
        {completedDays} of {totalDays} days ({pct}%)
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  track: {
    height: 8,
    backgroundColor: "#2D2620",
    borderRadius: 4,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: "#C4A97D",
    borderRadius: 4,
  },
  label: {
    marginTop: 6,
    fontSize: 12,
    color: "#8B7D6B",
    textAlign: "center",
  },
});
