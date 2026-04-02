// src/screens/VerseOfDayScreen.tsx
// ---------------------------------------------------------
// Daily verse of the day screen. Fetches from ourmanna API
// and also shows quick access to free Bible reading.
// ---------------------------------------------------------

import React, { useState, useEffect, useCallback } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";

const SERIF_REGULAR = Platform.select({ ios: "Georgia", default: "NotoSerif_400Regular" });

interface VerseData {
  verse: string;
  reference: string;
}

export function VerseOfDayScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [verseData, setVerseData] = useState<VerseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchVerse = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        "https://beta.ourmanna.com/api/v1/get?format=json&order=daily"
      );
      if (!res.ok) throw new Error("Failed to fetch");
      const json = await res.json();
      const detail = json?.verse?.details;
      if (detail?.text && detail?.reference) {
        setVerseData({
          verse: detail.text.trim(),
          reference: detail.reference.trim(),
        });
      } else {
        throw new Error("Unexpected response");
      }
    } catch {
      setError("Could not load verse of the day. Check your connection.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVerse();
  }, [fetchVerse]);

  const openBibleBrowser = useCallback(() => {
    navigation.navigate("Reading", {
      dayNumber: -1,
      book: "psalms",
      bookDisplay: "Psalms",
      chapter: 1,
    });
  }, [navigation]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Verse of the Day card */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>VERSE OF THE DAY</Text>

        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#C4A97D" />
          </View>
        )}

        {error && (
          <View>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={fetchVerse}
              activeOpacity={0.8}
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {verseData && !loading && (
          <View>
            <Text style={[styles.verseText, { fontFamily: SERIF_REGULAR }]}>
              "{verseData.verse}"
            </Text>
            <Text style={styles.reference}>— {verseData.reference}</Text>
          </View>
        )}
      </View>

      {/* Quick read suggestion */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>QUICK READ</Text>
        <Text style={styles.description}>
          Open any book and chapter for free reading outside your plan.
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121010" },
  content: { padding: 20, paddingBottom: 40 },

  card: {
    backgroundColor: "#1C1814",
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: "#2D2620",
    marginBottom: 20,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    marginBottom: 16,
  },

  loadingContainer: {
    paddingVertical: 40,
    alignItems: "center",
  },
  errorText: {
    color: "#CF6679",
    fontSize: 15,
    textAlign: "center",
    marginBottom: 12,
  },
  retryBtn: {
    backgroundColor: "#2D2620",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
    alignSelf: "center",
  },
  retryBtnText: {
    color: "#C4A97D",
    fontSize: 15,
    fontWeight: "600",
  },

  verseText: {
    fontSize: 22,
    lineHeight: 36,
    color: "#E8E0D4",
    letterSpacing: 0.3,
    marginBottom: 16,
  },
  reference: {
    fontSize: 16,
    color: "#C4A97D",
    fontWeight: "600",
    textAlign: "right",
  },

  description: {
    fontSize: 15,
    color: "#8B7D6B",
    lineHeight: 22,
    marginBottom: 16,
  },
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
});
