// src/components/SkeletonChapter.tsx
// ---------------------------------------------------------
// Pulsing skeleton placeholder that mimics VerseList layout.
// Used during progressive chapter loading.
// ---------------------------------------------------------

import React, { useEffect, useRef } from "react";
import { Animated, Platform, StyleSheet, Text, View } from "react-native";

const SERIF = Platform.select({ ios: "Georgia", default: "NotoSerif_400Regular" });

interface Props {
  bookDisplay?: string;
  chapter?: number;
}

// Shared animation value — all skeletons pulse in sync
let sharedAnim: Animated.Value | null = null;
let sharedAnimRefCount = 0;

function useSharedPulse(): Animated.Value {
  const isFirst = useRef(false);

  if (!sharedAnim) {
    sharedAnim = new Animated.Value(0.3);
  }

  useEffect(() => {
    sharedAnimRefCount++;
    if (sharedAnimRefCount === 1) {
      // First subscriber starts the animation
      isFirst.current = true;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(sharedAnim!, { toValue: 0.7, duration: 800, useNativeDriver: true }),
          Animated.timing(sharedAnim!, { toValue: 0.3, duration: 800, useNativeDriver: true }),
        ])
      );
      loop.start();
    }

    return () => {
      sharedAnimRefCount--;
      if (sharedAnimRefCount === 0) {
        sharedAnim?.stopAnimation();
        sharedAnim = null;
      }
    };
  }, []);

  return sharedAnim!;
}

// Line widths to mimic natural text variation
const LINE_WIDTHS = ["90%", "75%", "85%", "60%", "80%", "70%", "88%", "65%"] as const;

export function SkeletonChapter({ bookDisplay, chapter }: Props) {
  const pulse = useSharedPulse();

  return (
    <View style={styles.container}>
      {/* Chapter header — matches VerseList header structure */}
      <View style={styles.chapterHeader}>
        {bookDisplay ? (
          <Text style={styles.bookName}>{bookDisplay.toUpperCase()}</Text>
        ) : (
          <Animated.View style={[styles.bar, styles.bookNameBar, { opacity: pulse }]} />
        )}
        {chapter ? (
          <Text style={styles.chapterNumber}>{chapter}</Text>
        ) : (
          <Animated.View style={[styles.bar, styles.chapterNumberBar, { opacity: pulse }]} />
        )}
        <View style={styles.headerDivider} />
      </View>

      {/* Text lines */}
      {LINE_WIDTHS.map((width, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            styles.textLine,
            { width, opacity: pulse },
            i === 3 && styles.paragraphGap,
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },

  // Header — matches VerseList
  chapterHeader: {
    alignItems: "center",
    marginBottom: 20,
    paddingTop: 8,
  },
  bookName: {
    fontSize: 13,
    fontWeight: "600",
    color: "#4A3F34",
    letterSpacing: 2,
    marginBottom: 4,
  },
  chapterNumber: {
    fontSize: 48,
    color: "#4A3F34",
    fontFamily: SERIF,
    marginBottom: 8,
  },
  headerDivider: {
    width: 40,
    height: 1,
    backgroundColor: "#2D2620",
  },

  // Skeleton bars
  bar: {
    backgroundColor: "#2D2620",
    borderRadius: 4,
  },
  bookNameBar: {
    width: 80,
    height: 12,
    marginBottom: 8,
  },
  chapterNumberBar: {
    width: 32,
    height: 40,
    marginBottom: 12,
  },
  textLine: {
    height: 14,
    marginBottom: 12,
  },
  paragraphGap: {
    marginTop: 10,
  },
});
