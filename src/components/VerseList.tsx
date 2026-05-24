// src/components/VerseList.tsx
// ---------------------------------------------------------
// Bible app-style verse rendering:
//   - Per-verse rows with superscript verse numbers
//   - Section headings between verse groups
//   - Red-letter coloring for Jesus's words
//   - Chapter header: book name above large chapter number
//   - Paragraph indentation (first verse of each group)
// ---------------------------------------------------------

import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { Chapter, Verse } from "../domain/models";
import { useFontSize } from "../hooks/useFontSize";
import { isRedLetterVerse } from "../data/red-letter";

// Font family: bundled Noto Serif on Android, Georgia on iOS
const SERIF_REGULAR = Platform.select({ ios: "Georgia", default: "NotoSerif_400Regular" });
// On Android, weight AND style are baked into the font family name.
// Use NotoSerif_700Bold_Italic directly — do NOT combine with fontWeight/fontStyle.
const SERIF_BOLD_ITALIC = Platform.select({ ios: "Georgia", default: "NotoSerif_700Bold_Italic" });

interface VerseListProps {
  chapter: Chapter;
  onExplainVerse?: (verseNumber: number) => void;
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

// ── Split a verse list into consecutive prose/poetry runs ──

interface VerseRun {
  type: "prose" | "poetry";
  verses: Verse[];
}

function splitProseAndPoetry(verses: Verse[]): VerseRun[] {
  const runs: VerseRun[] = [];
  for (const v of verses) {
    const type = v.poetryLines ? "poetry" : "prose";
    const last = runs[runs.length - 1];
    if (last && last.type === type) {
      last.verses.push(v);
    } else {
      runs.push({ type, verses: [v] });
    }
  }
  return runs;
}

function VerseListInner({ chapter, onExplainVerse }: VerseListProps) {
  const { fontSize } = useFontSize();
  const paragraphs = groupIntoParagraphs(chapter.verses);
  const lineHeight = Math.round(fontSize * 1.8);

  // Verse number size — smaller than body text for superscript look
  const verseNumSize = Math.round(fontSize * 0.6);
  // Section heading size — larger than body text
  const headingSize = Math.round(fontSize * 1.2);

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
          {/* Section heading — bold italic serif, larger than body */}
          {group.heading && (
            <Text
              style={[
                styles.sectionHeading,
                {
                  fontFamily: SERIF_BOLD_ITALIC,
                  fontSize: headingSize,
                  // On iOS, we need explicit weight+style since we use "Georgia" for all variants
                  ...(Platform.OS === "ios" ? { fontWeight: "700", fontStyle: "italic" } : {}),
                },
              ]}
            >
              {group.heading}
            </Text>
          )}

          {/* Render runs of prose (inline) and poetry (stacked) */}
          {splitProseAndPoetry(group.verses).map((run, rIdx) =>
            run.type === "poetry" ? (
              <View key={rIdx} style={styles.poetryBlock}>
                {run.verses.map((v) => {
                  const isJesus =
                    v.isJesusWords ??
                    isRedLetterVerse(chapter.book, chapter.chapter, v.verse);
                  const lines = v.poetryLines ?? [v.text];

                  return (
                    <View key={v.verse} style={styles.poetryVerse}>
                      {lines.map((line, li) => (
                        <View
                          key={li}
                          style={[
                            styles.verseRow,
                            li > 0 && styles.poetryContinuation,
                          ]}
                        >
                          {li === 0 ? (
                            <Text
                              style={[
                                styles.verseNum,
                                { fontSize: verseNumSize },
                              ]}
                            >
                              {v.verse}
                            </Text>
                          ) : (
                            <View style={{ width: verseNumSize + 10 }} />
                          )}
                          <Text
                            style={[
                              styles.poetryLine,
                              { fontSize, lineHeight, fontFamily: SERIF_REGULAR },
                              isJesus && styles.jesusText,
                            ]}
                            onLongPress={() => onExplainVerse?.(v.verse)}
                          >
                            {line}
                          </Text>
                        </View>
                      ))}
                    </View>
                  );
                })}
              </View>
            ) : (
              /* Prose: words flow via flexWrap, verse numbers top-aligned */
              <View key={rIdx} style={styles.proseBlock}>
                {run.verses.map((v) => {
                  const isJesus =
                    v.isJesusWords ??
                    isRedLetterVerse(chapter.book, chapter.chapter, v.verse);
                  const textStyle = [
                    styles.word,
                    { fontSize, lineHeight, fontFamily: SERIF_REGULAR },
                    isJesus && styles.jesusText,
                  ];
                  const words = v.text.split(" ").filter(Boolean);

                  return (
                    <React.Fragment key={v.verse}>
                      {/* Verse number — top-aligned via alignSelf */}
                      <Text
                        style={[
                          styles.flowVerseNum,
                          { fontSize: verseNumSize, lineHeight },
                        ]}
                      >
                        {v.verse}
                      </Text>
                      {/* Each word as a separate flex item for natural wrapping */}
                      {words.map((word, wi) => (
                        <Text
                          key={`${v.verse}-${wi}`}
                          style={textStyle}
                          onLongPress={() => onExplainVerse?.(v.verse)}
                        >
                          {word}{" "}
                        </Text>
                      ))}
                    </React.Fragment>
                  );
                })}
              </View>
            )
          )}
        </View>
      ))}
    </View>
  );
}

export const VerseList = React.memo(VerseListInner);

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 24,
    paddingBottom: 32,
  },

  // ── Chapter header ──
  chapterHeader: {
    alignItems: "center",
    marginTop: 28,
    marginBottom: 28,
  },
  bookName: {
    fontSize: 14,
    fontWeight: "700",
    color: "#8B7D6B",
    letterSpacing: 3,
    marginBottom: 8,
  },
  chapterNumber: {
    fontSize: 56,
    fontWeight: "200",
    color: "#E8E0D4",
    lineHeight: 64,
  },
  headerDivider: {
    width: 40,
    height: 1,
    backgroundColor: "#2D2620",
    marginTop: 16,
  },

  // ── Section heading (bold italic serif, larger than body) ──
  // Note: fontWeight and fontStyle are NOT set here — on Android they conflict
  // with the bundled font variant. Applied conditionally inline (iOS only).
  sectionHeading: {
    color: "#C4A97D",
    marginTop: 32,
    marginBottom: 14,
    letterSpacing: 0.3,
  },

  // ── Verse row (flexbox for superscript alignment) ──
  verseRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },

  // ── Prose block (flexWrap for flowing text with superscript verse numbers) ──
  proseBlock: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    marginBottom: 16,
  },

  // ── Verse number (superscript — top-aligned via parent flex) ──
  verseNum: {
    color: "#8B7D6B",
    fontWeight: "700",
    marginRight: 8,
    marginTop: 2,
  },

  // ── Flowing verse number (for prose paragraphs — top-aligned via alignSelf) ──
  flowVerseNum: {
    color: "#8B7D6B",
    fontWeight: "700",
    alignSelf: "flex-start",
    marginHorizontal: 4,
  },

  // ── Word (individual word element in prose flow) ──
  word: {
    color: "#E8E0D4",
    letterSpacing: 0.3,
  },

  // ── Red letter (Jesus's words) ──
  jesusText: {
    color: "#D45B5B",
  },

  // ── Poetry ──
  poetryBlock: {
    marginBottom: 16,
    paddingLeft: 16,
  },
  poetryVerse: {
    marginBottom: 4,
  },
  poetryLine: {
    flex: 1,
    color: "#E8E0D4",
    letterSpacing: 0.3,
  },
  poetryContinuation: {
    paddingLeft: 24,
  },
});
