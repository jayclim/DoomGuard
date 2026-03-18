// src/components/CommentaryPanel.tsx
// ─────────────────────────────────────────────────────────
// Expandable panel that shows AI-generated study notes.
// Appears at the bottom of the reading screen when the
// user taps "Study Notes" or long-presses a verse.
// ─────────────────────────────────────────────────────────

import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { Commentary } from "../domain/models";

interface CommentaryPanelProps {
  commentary: Commentary | null;
  loading: boolean;
  error: string | null;
  visible: boolean;
  onClose: () => void;
  /** Inline explanation for a specific verse (from long-press). */
  verseExplanation?: string | null;
}

export function CommentaryPanel({
  commentary,
  loading,
  error,
  visible,
  onClose,
  verseExplanation,
}: CommentaryPanelProps) {
  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <View style={styles.panel}>
        {/* Handle bar */}
        <View style={styles.handleBar} />

        {/* Close button */}
        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
          <Text style={styles.closeBtnText}>✕</Text>
        </TouchableOpacity>

        <ScrollView
          style={styles.scrollArea}
          showsVerticalScrollIndicator={false}
        >
          {/* Verse-level explanation (from long-press) */}
          {verseExplanation && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>VERSE EXPLANATION</Text>
              <Text style={styles.bodyText}>{verseExplanation}</Text>
            </View>
          )}

          {loading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#C4A97D" />
              <Text style={styles.loadingText}>
                Generating study notes…
              </Text>
            </View>
          )}

          {error && (
            <Text style={styles.errorText}>{error}</Text>
          )}

          {commentary && (
            <>
              {/* Summary */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>OVERVIEW</Text>
                <Text style={styles.bodyText}>{commentary.summary}</Text>
              </View>

              {/* Historical Context */}
              {commentary.context.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    HISTORICAL CONTEXT
                  </Text>
                  <Text style={styles.bodyText}>{commentary.context}</Text>
                </View>
              )}

              {/* Themes */}
              {commentary.themes.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>KEY THEMES</Text>
                  {commentary.themes.map((theme, i) => (
                    <View key={i} style={styles.themeRow}>
                      <Text style={styles.themeBullet}>◆</Text>
                      <Text style={styles.bodyText}>{theme}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Application */}
              {commentary.application.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    REFLECT & APPLY
                  </Text>
                  <Text style={[styles.bodyText, styles.applicationText]}>
                    {commentary.application}
                  </Text>
                </View>
              )}

              {/* Cross References */}
              {commentary.crossReferences.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    FURTHER READING
                  </Text>
                  <View style={styles.refsRow}>
                    {commentary.crossReferences.map((ref, i) => (
                      <View key={i} style={styles.refChip}>
                        <Text style={styles.refChipText}>{ref}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: "70%",
  },
  panel: {
    backgroundColor: "#1C1814",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: "#2D2620",
  },
  handleBar: {
    width: 36,
    height: 4,
    backgroundColor: "#4A3F34",
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 16,
  },
  closeBtn: {
    position: "absolute",
    top: 12,
    right: 16,
    zIndex: 10,
    padding: 8,
  },
  closeBtnText: {
    color: "#8B7D6B",
    fontSize: 18,
  },
  scrollArea: {
    maxHeight: 400,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 24,
    color: "#BFB5A3",
    flex: 1,
  },
  applicationText: {
    fontStyle: "italic",
  },
  themeRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 6,
    gap: 8,
  },
  themeBullet: {
    color: "#C4A97D",
    fontSize: 10,
    marginTop: 6,
  },
  refsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  refChip: {
    backgroundColor: "#2D2620",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  refChipText: {
    color: "#C4A97D",
    fontSize: 13,
    fontWeight: "500",
  },
  loadingContainer: {
    alignItems: "center",
    paddingVertical: 24,
    gap: 12,
  },
  loadingText: {
    color: "#8B7D6B",
    fontSize: 13,
  },
  errorText: {
    color: "#CF6679",
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 16,
  },
});
