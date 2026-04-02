// src/screens/BibleBrowserScreen.tsx
// ---------------------------------------------------------
// Free Bible reading — expandable book list with chapter
// grid. Doesn't affect plan progress or streak.
// ---------------------------------------------------------

import React, { useState, useCallback } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import type { RootStackParamList } from "../navigation/AppNavigator";

interface BookInfo {
  key: string;
  name: string;
  chapters: number;
  testament: "OT" | "NT";
}

const BIBLE_BOOKS: BookInfo[] = [
  // Old Testament
  { key: "genesis", name: "Genesis", chapters: 50, testament: "OT" },
  { key: "exodus", name: "Exodus", chapters: 40, testament: "OT" },
  { key: "leviticus", name: "Leviticus", chapters: 27, testament: "OT" },
  { key: "numbers", name: "Numbers", chapters: 36, testament: "OT" },
  { key: "deuteronomy", name: "Deuteronomy", chapters: 34, testament: "OT" },
  { key: "joshua", name: "Joshua", chapters: 24, testament: "OT" },
  { key: "judges", name: "Judges", chapters: 21, testament: "OT" },
  { key: "ruth", name: "Ruth", chapters: 4, testament: "OT" },
  { key: "1samuel", name: "1 Samuel", chapters: 31, testament: "OT" },
  { key: "2samuel", name: "2 Samuel", chapters: 24, testament: "OT" },
  { key: "1kings", name: "1 Kings", chapters: 22, testament: "OT" },
  { key: "2kings", name: "2 Kings", chapters: 25, testament: "OT" },
  { key: "1chronicles", name: "1 Chronicles", chapters: 29, testament: "OT" },
  { key: "2chronicles", name: "2 Chronicles", chapters: 36, testament: "OT" },
  { key: "ezra", name: "Ezra", chapters: 10, testament: "OT" },
  { key: "nehemiah", name: "Nehemiah", chapters: 13, testament: "OT" },
  { key: "esther", name: "Esther", chapters: 10, testament: "OT" },
  { key: "job", name: "Job", chapters: 42, testament: "OT" },
  { key: "psalms", name: "Psalms", chapters: 150, testament: "OT" },
  { key: "proverbs", name: "Proverbs", chapters: 31, testament: "OT" },
  { key: "ecclesiastes", name: "Ecclesiastes", chapters: 12, testament: "OT" },
  { key: "songofsolomon", name: "Song of Solomon", chapters: 8, testament: "OT" },
  { key: "isaiah", name: "Isaiah", chapters: 66, testament: "OT" },
  { key: "jeremiah", name: "Jeremiah", chapters: 52, testament: "OT" },
  { key: "lamentations", name: "Lamentations", chapters: 5, testament: "OT" },
  { key: "ezekiel", name: "Ezekiel", chapters: 48, testament: "OT" },
  { key: "daniel", name: "Daniel", chapters: 12, testament: "OT" },
  { key: "hosea", name: "Hosea", chapters: 14, testament: "OT" },
  { key: "joel", name: "Joel", chapters: 3, testament: "OT" },
  { key: "amos", name: "Amos", chapters: 9, testament: "OT" },
  { key: "obadiah", name: "Obadiah", chapters: 1, testament: "OT" },
  { key: "jonah", name: "Jonah", chapters: 4, testament: "OT" },
  { key: "micah", name: "Micah", chapters: 7, testament: "OT" },
  { key: "nahum", name: "Nahum", chapters: 3, testament: "OT" },
  { key: "habakkuk", name: "Habakkuk", chapters: 3, testament: "OT" },
  { key: "zephaniah", name: "Zephaniah", chapters: 3, testament: "OT" },
  { key: "haggai", name: "Haggai", chapters: 2, testament: "OT" },
  { key: "zechariah", name: "Zechariah", chapters: 14, testament: "OT" },
  { key: "malachi", name: "Malachi", chapters: 4, testament: "OT" },
  // New Testament
  { key: "matthew", name: "Matthew", chapters: 28, testament: "NT" },
  { key: "mark", name: "Mark", chapters: 16, testament: "NT" },
  { key: "luke", name: "Luke", chapters: 24, testament: "NT" },
  { key: "john", name: "John", chapters: 21, testament: "NT" },
  { key: "acts", name: "Acts", chapters: 28, testament: "NT" },
  { key: "romans", name: "Romans", chapters: 16, testament: "NT" },
  { key: "1corinthians", name: "1 Corinthians", chapters: 16, testament: "NT" },
  { key: "2corinthians", name: "2 Corinthians", chapters: 13, testament: "NT" },
  { key: "galatians", name: "Galatians", chapters: 6, testament: "NT" },
  { key: "ephesians", name: "Ephesians", chapters: 6, testament: "NT" },
  { key: "philippians", name: "Philippians", chapters: 4, testament: "NT" },
  { key: "colossians", name: "Colossians", chapters: 4, testament: "NT" },
  { key: "1thessalonians", name: "1 Thessalonians", chapters: 5, testament: "NT" },
  { key: "2thessalonians", name: "2 Thessalonians", chapters: 3, testament: "NT" },
  { key: "1timothy", name: "1 Timothy", chapters: 6, testament: "NT" },
  { key: "2timothy", name: "2 Timothy", chapters: 4, testament: "NT" },
  { key: "titus", name: "Titus", chapters: 3, testament: "NT" },
  { key: "philemon", name: "Philemon", chapters: 1, testament: "NT" },
  { key: "hebrews", name: "Hebrews", chapters: 13, testament: "NT" },
  { key: "james", name: "James", chapters: 5, testament: "NT" },
  { key: "1peter", name: "1 Peter", chapters: 5, testament: "NT" },
  { key: "2peter", name: "2 Peter", chapters: 3, testament: "NT" },
  { key: "1john", name: "1 John", chapters: 5, testament: "NT" },
  { key: "2john", name: "2 John", chapters: 1, testament: "NT" },
  { key: "3john", name: "3 John", chapters: 1, testament: "NT" },
  { key: "jude", name: "Jude", chapters: 1, testament: "NT" },
  { key: "revelation", name: "Revelation", chapters: 22, testament: "NT" },
];

const OT_BOOKS = BIBLE_BOOKS.filter((b) => b.testament === "OT");
const NT_BOOKS = BIBLE_BOOKS.filter((b) => b.testament === "NT");

export function BibleBrowserScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [expandedBook, setExpandedBook] = useState<string | null>(null);

  const toggleBook = useCallback((key: string) => {
    setExpandedBook((prev) => (prev === key ? null : key));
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

  const renderBook = (book: BookInfo) => {
    const isExpanded = expandedBook === book.key;
    return (
      <View key={book.key}>
        <TouchableOpacity
          style={styles.bookRow}
          onPress={() => toggleBook(book.key)}
          activeOpacity={0.7}
        >
          <View style={styles.bookArrow}>
            <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
              <Path
                d={isExpanded ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"}
                stroke="#8B7D6B"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
          <Text style={styles.bookName}>{book.name}</Text>
          <Text style={styles.bookChapters}>{book.chapters} ch</Text>
        </TouchableOpacity>
        {isExpanded && (
          <View style={styles.chapterGrid}>
            {Array.from({ length: book.chapters }, (_, i) => i + 1).map((ch) => (
              <TouchableOpacity
                key={ch}
                style={styles.chapterCell}
                onPress={() => openChapter(book.key, book.name, ch)}
                activeOpacity={0.7}
              >
                <Text style={styles.chapterCellText}>{ch}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.sectionLabel}>OLD TESTAMENT</Text>
      {OT_BOOKS.map(renderBook)}

      <Text style={[styles.sectionLabel, { marginTop: 24 }]}>NEW TESTAMENT</Text>
      {NT_BOOKS.map(renderBook)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121010" },
  content: { paddingBottom: 40 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 10,
  },
  bookRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#1C1814",
  },
  bookArrow: { width: 24, alignItems: "center" as const, justifyContent: "center" as const },
  bookName: { color: "#D4C8B8", fontSize: 17, flex: 1 },
  bookChapters: { color: "#8B7D6B", fontSize: 14 },
  chapterGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    paddingLeft: 48,
    backgroundColor: "#1C1814",
  },
  chapterCell: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#2D2620",
    alignItems: "center",
    justifyContent: "center",
  },
  chapterCellText: { color: "#D4C8B8", fontSize: 15, fontWeight: "500" },
});
