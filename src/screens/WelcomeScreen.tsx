// src/screens/WelcomeScreen.tsx
// ─────────────────────────────────────────────────────────
// Onboarding screen shown once before the plan starts.
// ─────────────────────────────────────────────────────────

import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { getReadingService } from "../services/factory";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";

type Props = NativeStackScreenProps<RootStackParamList, "Welcome">;

export function WelcomeScreen({ navigation }: Props) {
  const [starting, setStarting] = useState(false);

  const handleBegin = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const svc = getReadingService() as LocalReadingRepository;
      await svc.startPlan();
      navigation.replace("DoomGuard");
    } catch {
      setStarting(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.content}>
        {/* Title */}
        <Text style={styles.title}>DoomGuard</Text>
        <Text style={styles.tagline}>Read the Bible. Unlock Instagram.</Text>

        {/* Explanation */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>How it works</Text>
          <View style={styles.step}>
            <Text style={styles.stepNumber}>1</Text>
            <Text style={styles.stepText}>
              Each day, read your assigned Bible chapters inside the app.
            </Text>
          </View>
          <View style={styles.step}>
            <Text style={styles.stepNumber}>2</Text>
            <Text style={styles.stepText}>
              Scroll through each chapter and tap "Mark Complete" when you're done.
            </Text>
          </View>
          <View style={styles.step}>
            <Text style={styles.stepNumber}>3</Text>
            <Text style={styles.stepText}>
              Instagram unlocks for the rest of the day — with Reels and Explore removed.
            </Text>
          </View>
        </View>

        {/* Plan info */}
        <Text style={styles.planInfo}>
          365 days · ~3 chapters per day · Genesis to Revelation
        </Text>
      </View>

      {/* CTA */}
      <View style={styles.bottomSection}>
        <TouchableOpacity
          style={[styles.beginBtn, starting && styles.beginBtnDisabled]}
          onPress={handleBegin}
          activeOpacity={0.8}
          disabled={starting}
        >
          <Text style={styles.beginBtnText}>
            {starting ? "Starting…" : "Begin My Journey"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#121010",
    justifyContent: "space-between",
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  title: {
    fontSize: 42,
    fontWeight: "800",
    color: "#C4A97D",
    fontFamily: "serif",
    letterSpacing: 1,
    marginBottom: 8,
  },
  tagline: {
    fontSize: 16,
    color: "#8B7D6B",
    fontWeight: "500",
    marginBottom: 40,
    letterSpacing: 0.3,
  },
  card: {
    backgroundColor: "#1C1814",
    borderRadius: 16,
    padding: 24,
    width: "100%",
    borderWidth: 1,
    borderColor: "#2D2620",
    marginBottom: 24,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    marginBottom: 20,
    textTransform: "uppercase",
  },
  step: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
    gap: 14,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#2D2620",
    color: "#C4A97D",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 28,
    overflow: "hidden",
  },
  stepText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    color: "#D4C8B8",
  },
  planInfo: {
    fontSize: 13,
    color: "#8B7D6B",
    textAlign: "center",
    letterSpacing: 0.3,
  },
  bottomSection: {
    padding: 24,
    paddingBottom: 48,
  },
  beginBtn: {
    backgroundColor: "#C4A97D",
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: "center",
  },
  beginBtnDisabled: {
    opacity: 0.6,
  },
  beginBtnText: {
    color: "#121010",
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
});
