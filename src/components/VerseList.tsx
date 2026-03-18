// src/components/VerseList.tsx
// ---------------------------------------------------------
// Bible app-style verse rendering:
//   - Inline paragraph format (verses flow as continuous text)
//   - Superscript verse numbers in muted color
//   - Section headings between verse groups
//   - Red-letter coloring for Jesus's words
//   - Chapter header: book name above large chapter number
//   - Drop-cap first verse number is hidden (Bible app convention)
// ---------------------------------------------------------

import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { Chapter, Verse } from "../domain/models";
import { useFontSize } from "../hooks/useFontSize";
import { isRedLetterVerse } from "../data/red-letter";

// Font family: bundled Noto Serif on Android, Georgia on iOS
const SERIF_REGULAR = Platform.select({ ios: "Georgia", default: "NotoSerif_400Regular" });
const SERIF_BOLD = Platform.select({ ios: "Georgia", default: "NotoSerif_700Bold" });

interface VerseListProps {
  chapter: Chapter;
  onExplainVerse?: (verseNumber: number) => void;
}

// ── Unicode superscript digits for true superscript rendering ──

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  "0": "\u2070",
  "1": "\u00B9",
  "2": "\u00B2",
  "3": "\u00B3",
  "4": "\u2074",
  "5": "\u2075",
  "6": "\u2076",
  "7": "\u2077",
  "8": "\u2078",
  "9": "\u2079",
};

function toSuperscript(num: number): string {
  return String(num)
    .split("")
    .map((d) => SUPERSCRIPT_DIGITS[d] ?? d)
    .join("");
}

// ── Group verses into paragraphs ────────────────────────

interface ParagraphGroup {
  heading?: string;
  verses: Verse[];
}

function groupIntoParagraphs(verses: Verse[]): ParagraphGroup[] {
  const groups: ParagraphGroup[] = [];
  let current: ParagraphGroup = { verses: [] };

  for (const v of verses) {
    if ((v.paragraphStart || v.heading) && current.verses.length > 0) {
      groups.push(current);
      current = { heading: v.heading, verses: [] };
    } else if (v.heading && current.verses.length === 0) {
      current.heading = v.heading;
    }
    current.verses.push(v);
  }

  if (current.verses.length > 0) {
    groups.push(current);
  }

  return groups;
}

export function VerseList({ chapter, onExplainVerse }: VerseListProps) {
  const { fontSize } = useFontSize();
  const paragraphs = groupIntoParagraphs(chapter.verses);
  const lineHeight = Math.round(fontSize * 1.75);

  // Verse number font size — visible but still superscript-like
  const verseNumSize = Math.round(fontSize * 0.65);

  return (
    <View style={styles.container}>
      {/* ── Chapter header: Book name above chapter number ── */}
      <View style={styles.chapterHeader}>
        <Text style={styles.bookName}>
          {chapter.bookDisplay.toUpperCase()}
        </Text>
        <Text style={[styles.chapterNumber, { fontFamily: SERIF_REGULAR }]}>{chapter.chapter}</Text>
        <View style={styles.headerDivider} />
      </View>

      {/* ── Verse paragraphs ── */}
      {paragraphs.map((group, gIdx) => (
        <View key={gIdx}>
          {/* Section heading */}
          {group.heading && (
            <Text style={styles.sectionHeading}>{group.heading}</Text>
          )}

          {/* Paragraph: verses flow as continuous text */}
          <Text style={[styles.paragraph, { fontSize, lineHeight, fontFamily: SERIF_REGULAR }]}>
            {group.verses.map((v, vIdx) => {
              const isJesus =
                v.isJesusWords ??
                isRedLetterVerse(chapter.book, chapter.chapter, v.verse);

              // First verse of entire chapter — no number shown (Bible app style)
              const isFirstVerse = gIdx === 0 && vIdx === 0 && v.verse === 1;
              // Add a thin space before verse numbers (except first verse)
              const prefix = isFirstVerse ? "" : `\u2009${toSuperscript(v.verse)}\u2009`;

              return (
                <Text
                  key={v.verse}
                  onLongPress={() => onExplainVerse?.(v.verse)}
                >
                  {/* Superscript verse number using unicode */}
                  {!isFirstVerse && (
                    <Text
                      style={[
                        styles.verseNum,
                        { fontSize: verseNumSize, lineHeight },
                      ]}
                    >
                      {prefix}
                    </Text>
                  )}
                  {/* Verse text */}
                  <Text style={isJesus ? styles.jesusText : undefined}>
                    {v.text}
                  </Text>
                </Text>
              );
            })}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },

  // ── Chapter header ──
  chapterHeader: {
    alignItems: "center",
    marginTop: 24,
    marginBottom: 24,
  },
  bookName: {
    fontSize: 13,
    fontWeight: "700",
    color: "#8B7D6B",
    letterSpacing: 3,
    marginBottom: 6,
  },
  chapterNumber: {
    fontSize: 52,
    fontWeight: "200",
    color: "#E8E0D4",
    lineHeight: 58,
  },
  headerDivider: {
    width: 40,
    height: 1,
    backgroundColor: "#2D2620",
    marginTop: 16,
  },

  // ── Section heading (sans-serif for contrast with verse text) ──
  sectionHeading: {
    fontSize: 17,
    fontWeight: "700",
    color: "#C4A97D",
    marginTop: 28,
    marginBottom: 12,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },

  // ── Paragraph (serif for Bible text — font applied inline) ──
  paragraph: {
    color: "#E8E0D4",
    letterSpacing: 0.2,
    marginBottom: 14,
  },

  // ── Verse number (superscript via unicode) ──
  verseNum: {
    color: "#6B5E50",
    fontWeight: "600",
  },

  // ── Red letter (Jesus's words) ──
  jesusText: {
    color: "#D45B5B",
  },
});
