// src/screens/ReadingScreen.tsx
// ---------------------------------------------------------
// Bible reader. Standalone navigation screen.
//
// dayNumber > 0   → plan reading (today or catch-up)
// dayNumber === -1 → free read (book + chapter from params)
//
// Free read: bottom nav bar with ← Book Ch →
//   - Infinite scroll loads the whole book
//   - Arrows navigate between books (or chapters when off)
// Plan mode: Mark Complete button + chapter arrows
// ---------------------------------------------------------

import React, { useState, useCallback, useRef, useMemo, useEffect } from "react";
import {
  ActivityIndicator,
  Alert,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewToken,
} from "react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import Svg, { Path } from "react-native-svg";
import * as Haptics from "expo-haptics";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import type { DayEntry, Chapter, ChapterRef } from "../domain/models";
import { getDayEntry, calculatePlanDay, BOOKS } from "../data/reading-plan";
import { getReadingService } from "../services/factory";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";
import { useScripture } from "../hooks/useScripture";
import { useCommentary } from "../hooks/useCommentary";
import { useStreak } from "../hooks/useStreak";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";
import { VerseList } from "../components/VerseList";
import { ChapterNav } from "../components/ChapterNav";
import { CommentaryPanel } from "../components/CommentaryPanel";
import { SkeletonChapter } from "../components/SkeletonChapter";

type Props = NativeStackScreenProps<RootStackParamList, "Reading">;

// ── Bible navigation helpers ──────────────────────────────

interface BiblePosition {
  bookIdx: number;
  chapter: number;
}

function getBiblePosition(bookKey: string, chapter: number): BiblePosition {
  const idx = BOOKS.findIndex((b) => b.key === bookKey);
  return { bookIdx: idx >= 0 ? idx : 0, chapter };
}

function getPrevChapter(pos: BiblePosition): BiblePosition | null {
  if (pos.chapter > 1) {
    return { bookIdx: pos.bookIdx, chapter: pos.chapter - 1 };
  }
  if (pos.bookIdx > 0) {
    const prevBook = BOOKS[pos.bookIdx - 1];
    return { bookIdx: pos.bookIdx - 1, chapter: prevBook.chapters };
  }
  return null;
}

function getNextChapter(pos: BiblePosition): BiblePosition | null {
  const currentBook = BOOKS[pos.bookIdx];
  if (pos.chapter < currentBook.chapters) {
    return { bookIdx: pos.bookIdx, chapter: pos.chapter + 1 };
  }
  if (pos.bookIdx < BOOKS.length - 1) {
    return { bookIdx: pos.bookIdx + 1, chapter: 1 };
  }
  return null;
}

// ── Component ─────────────────────────────────────────────

const VIEWABILITY_CONFIG = { viewAreaCoveragePercentThreshold: 50 };

export function ReadingScreen({ route, navigation }: Props) {
  const { dayNumber, book, bookDisplay, chapter: freeChapter, readAhead, initialChapterIdx: paramInitialIdx, fromCitation } = route.params;
  const isFreeRead = dayNumber === -1;
  const isReadAhead = isFreeRead && !!readAhead;
  const { infiniteScroll } = useInfiniteScroll();

  // For free read + infinite scroll, load cross-book window
  const freeReadInfinite = isFreeRead && infiniteScroll && !!book;

  // Build a cross-book chapter window centered on the requested position

  const { crossBookRefs, initialIdx: crossBookInitialIdx } = useMemo(() => {
    if (!freeReadInfinite || !book || !freeChapter) {
      return { crossBookRefs: [] as ChapterRef[], initialIdx: 0 };
    }
    const bookIdx = BOOKS.findIndex((b) => b.key === book);
    if (bookIdx < 0) return { crossBookRefs: [] as ChapterRef[], initialIdx: 0 };

    // Window spans the entire current book
    const bookName = BOOKS[bookIdx].name;
    const totalChapters = BOOKS[bookIdx].chapters;

    const prefix: ChapterRef[] = [];
    for (let c = 1; c < freeChapter; c++) {
      prefix.push({ book, bookDisplay: bookName, chapter: c });
    }

    const center: ChapterRef = { book, bookDisplay: bookName, chapter: freeChapter };

    const suffix: ChapterRef[] = [];
    for (let c = freeChapter + 1; c <= totalChapters; c++) {
      suffix.push({ book, bookDisplay: bookName, chapter: c });
    }

    return { crossBookRefs: [...prefix, center, ...suffix], initialIdx: prefix.length };
  }, [freeReadInfinite, book, freeChapter]);

  // The chapter index within the window that was requested
  const initialChapterIdx = freeReadInfinite ? crossBookInitialIdx : 0;

  // Build the day entry
  const dayEntry: DayEntry | null = useMemo(() => {
    if (isFreeRead && book) {
      const display = bookDisplay ?? book;
      if (freeReadInfinite) {
        return {
          day: -1,
          label: display,
          chapters: crossBookRefs,
        };
      }
      if (freeChapter) {
        return {
          day: -1,
          label: `${display} ${freeChapter}`,
          chapters: [{ book, bookDisplay: display, chapter: freeChapter }],
        };
      }
    }
    return dayNumber > 0 ? (getDayEntry(dayNumber) ?? null) : null;
  }, [dayNumber, isFreeRead, book, bookDisplay, freeChapter, freeReadInfinite, crossBookRefs]);

  const chapterRefs: ChapterRef[] = dayEntry?.chapters ?? [];
  // Progressive loading: resolve center chapter first, load neighbors in background
  const centerIdx = freeReadInfinite ? initialChapterIdx : (paramInitialIdx ?? 0);
  const scriptureOpts = chapterRefs.length > 1 ? { centerIndex: centerIdx } : undefined;
  const { chapters, loading, error, refresh: retryScripture } = useScripture(chapterRefs, scriptureOpts);
  const {
    commentary,
    loading: commentaryLoading,
    error: commentaryError,
    isAvailable: aiAvailable,
    fetchCommentary,
    explainVerses,
  } = useCommentary();
  const { recordCompletion } = useStreak();

  const [activeChapterIdx, setActiveChapterIdx] = useState(
    freeReadInfinite ? initialChapterIdx : (paramInitialIdx ?? 0)
  );
  const [readChapters, setReadChapters] = useState<Set<number>>(new Set());
  const [restoredPartialProgress, setRestoredPartialProgress] = useState(false);
  const [showCommentary, setShowCommentary] = useState(false);
  const [verseExplanation, setVerseExplanation] = useState<string | null>(null);
  const [extraChaptersRead, setExtraChaptersRead] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const flashListRef = useRef<FlashListRef<number>>(null);
  const readAheadTracked = useRef<Set<number>>(new Set());
  const maxSeenIdxRef = useRef(0);

  const activeChapter: Chapter | null = chapters[activeChapterIdx] ?? null;
  const multiChapter = chapterRefs.length > 1;
  const useInfinite = infiniteScroll && multiChapter;
  const allRead = readChapters.size >= chapterRefs.length;
  const loadedCount = chapters.filter(Boolean).length;

  // ── Restore partial progress on mount (plan mode only) ──

  useEffect(() => {
    if (isFreeRead || restoredPartialProgress) return;
    const svc = getReadingService() as LocalReadingRepository;
    svc.getPartialProgress(dayNumber).then((indices) => {
      if (indices.length > 0) {
        setReadChapters(new Set(indices));
        // Jump to first unread chapter
        const firstUnread = chapterRefs.findIndex((_, i) => !indices.includes(i));
        if (firstUnread > 0) {
          if (useInfinite) {
            setTimeout(() => {
              flashListRef.current?.scrollToIndex({ index: firstUnread, animated: false });
            }, 200);
          } else {
            setActiveChapterIdx(firstUnread);
          }
        }
      }
      setRestoredPartialProgress(true);
    });
  }, [isFreeRead, dayNumber, restoredPartialProgress, chapterRefs, useInfinite]);

  // ── Reset high-water mark when chapter list changes ──
  useEffect(() => { maxSeenIdxRef.current = 0; }, [chapterRefs]);

  // ── Persist partial progress when chapters are read ──

  useEffect(() => {
    if (isFreeRead || !restoredPartialProgress) return;
    if (readChapters.size === 0) return;
    const svc = getReadingService() as LocalReadingRepository;
    svc.savePartialProgress(dayNumber, Array.from(readChapters));
  }, [isFreeRead, dayNumber, readChapters, restoredPartialProgress]);

  // Scroll-to-center is handled in handleChapterLayout when center chapter lays out

  // ── Read-ahead: load existing count + exclude prior chapters ────

  useEffect(() => {
    if (!isReadAhead) return;
    (getReadingService() as LocalReadingRepository)
      .getExtraReadingToday()
      .then(setExtraChaptersRead)
      .catch(() => {});
    // In infinite scroll, chapters before the starting position are
    // already "above" the viewport and must not count as extra reading.
    if (freeReadInfinite && initialChapterIdx > 0) {
      for (let i = 0; i < initialChapterIdx; i++) {
        readAheadTracked.current.add(i);
      }
    }
  }, [isReadAhead, freeReadInfinite, initialChapterIdx]);

  // Persist extra reading when chapters are completed via scrolling
  useEffect(() => {
    if (!isReadAhead) return;
    const newlyRead = Array.from(readChapters).filter(
      (idx) => !readAheadTracked.current.has(idx) && idx >= initialChapterIdx
    );
    if (newlyRead.length === 0) return;
    newlyRead.forEach((idx) => readAheadTracked.current.add(idx));
    const svc = getReadingService() as LocalReadingRepository;
    svc.recordExtraReading(newlyRead.length).then(() => {
      setExtraChaptersRead((prev) => prev + newlyRead.length);
    });
  }, [isReadAhead, readChapters, initialChapterIdx]);

  // ── Bible position for free read nav ────────────────────

  const currentPosition = useMemo(() => {
    if (!isFreeRead || !book) return null;
    if (freeReadInfinite) {
      // In cross-book scroll, read position from the active ref
      const ref = chapterRefs[activeChapterIdx];
      if (ref) return getBiblePosition(ref.book, ref.chapter);
      return getBiblePosition(book, freeChapter ?? 1);
    }
    return freeChapter ? getBiblePosition(book, freeChapter) : null;
  }, [isFreeRead, book, freeChapter, freeReadInfinite, activeChapterIdx, chapterRefs]);

  // For free read non-infinite: prev/next go to prev/next chapter
  // For free read infinite: handled separately below
  const prevPos = useMemo(() => {
    if (!currentPosition || freeReadInfinite) return null;
    return getPrevChapter(currentPosition);
  }, [currentPosition, freeReadInfinite]);

  const nextPos = useMemo(() => {
    if (!currentPosition || freeReadInfinite) return null;
    return getNextChapter(currentPosition);
  }, [currentPosition, freeReadInfinite]);

  // For free read infinite: arrows always work within the loaded window
  const freeInfHasPrev = useMemo(() => {
    if (!freeReadInfinite || !currentPosition) return false;
    return activeChapterIdx > 0 || currentPosition.bookIdx > 0;
  }, [freeReadInfinite, activeChapterIdx, currentPosition]);

  const freeInfHasNext = useMemo(() => {
    if (!freeReadInfinite || !currentPosition) return false;
    return activeChapterIdx < chapterRefs.length - 1 || currentPosition.bookIdx < BOOKS.length - 1;
  }, [freeReadInfinite, activeChapterIdx, currentPosition, chapterRefs.length]);

  // Nav bar label
  const navLabel = useMemo(() => {
    if (!currentPosition) return "";
    const b = BOOKS[currentPosition.bookIdx];
    return `${b.name} ${currentPosition.chapter}`;
  }, [currentPosition]);

  // ── Free read navigation ────────────────────────────────

  const navigateToChapter = useCallback(
    (pos: BiblePosition) => {
      const b = BOOKS[pos.bookIdx];
      navigation.replace("Reading", {
        dayNumber: -1,
        book: b.key,
        bookDisplay: b.name,
        chapter: pos.chapter,
        readAhead: readAhead || undefined,
      });
    },
    [navigation, readAhead]
  );

  // ── Scroll tracking ─────────────────────────────────────

  // Single-chapter (non-infinite) bottom-reach detection
  const checkScrollCompletion = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const distanceFromBottom =
        contentSize.height - layoutMeasurement.height - contentOffset.y;
      if ((!isFreeRead || isReadAhead) && distanceFromBottom < 150) {
        setReadChapters((prev) => {
          if (prev.has(activeChapterIdx)) return prev;
          const next = new Set(prev);
          next.add(activeChapterIdx);
          return next;
        });
      }
    },
    [activeChapterIdx, isFreeRead, isReadAhead]
  );

  // FlashList: visible-chapter detection + mark-as-read
  const viewableHandlerRef = useRef<(info: { viewableItems: ViewToken[] }) => void>(() => {});
  viewableHandlerRef.current = ({ viewableItems }) => {
    if (viewableItems.length === 0) return;
    const indices = viewableItems
      .map((v) => v.index)
      .filter((i): i is number => i != null);
    if (indices.length === 0) return;
    const firstIdx = Math.min(...indices);
    const lastIdx = Math.max(...indices);
    if (firstIdx !== activeChapterIdx) setActiveChapterIdx(firstIdx);
    if (lastIdx > maxSeenIdxRef.current) maxSeenIdxRef.current = lastIdx;
    if (!isFreeRead || isReadAhead) {
      setReadChapters((prev) => {
        let changed = false;
        const next = new Set(prev);
        // Mark all chapters before the highest-seen index as read (scrolled past)
        for (let i = 0; i < maxSeenIdxRef.current; i++) {
          if (!next.has(i)) { next.add(i); changed = true; }
        }
        return changed ? next : prev;
      });
    }
  };
  const stableViewableHandler = useCallback(
    (info: { viewableItems: ViewToken[]; changed: ViewToken[] }) => {
      viewableHandlerRef.current(info);
    },
    []
  );

  // FlashList: bottom-reach detection (marks final chapter as read)
  const handleListScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const distanceFromBottom =
        contentSize.height - layoutMeasurement.height - contentOffset.y;
      if ((!isFreeRead || isReadAhead) && distanceFromBottom < 150) {
        setReadChapters((prev) => {
          const lastIdx = chapterRefs.length - 1;
          if (prev.has(lastIdx)) return prev;
          const next = new Set(prev);
          next.add(lastIdx);
          return next;
        });
      }
    },
    [chapterRefs.length, isFreeRead, isReadAhead]
  );

  // ── Switch chapter (tabs or infinite scroll) ────────────

  const handleSelectChapter = useCallback(
    (idx: number) => {
      if (useInfinite) {
        flashListRef.current?.scrollToIndex({ index: idx, animated: true, viewOffset: 60 });
      } else {
        setActiveChapterIdx(idx);
        setShowCommentary(false);
        setVerseExplanation(null);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
    },
    [useInfinite]
  );

  // ── Plan mode: chapter arrows ───────────────────────────

  const handlePlanPrev = useCallback(() => {
    if (activeChapterIdx > 0) {
      const newIdx = activeChapterIdx - 1;
      if (useInfinite) {
        handleSelectChapter(newIdx);
      } else {
        setActiveChapterIdx(newIdx);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
    }
  }, [activeChapterIdx, handleSelectChapter, useInfinite]);

  const handlePlanNext = useCallback(() => {
    if (activeChapterIdx < chapterRefs.length - 1) {
      const newIdx = activeChapterIdx + 1;
      if (useInfinite) {
        handleSelectChapter(newIdx);
      } else {
        setActiveChapterIdx(newIdx);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
    }
  }, [activeChapterIdx, chapterRefs.length, handleSelectChapter, useInfinite]);

  // ── Free read infinite: chapter arrows ─────────────────

  const handleFreeInfPrev = useCallback(() => {
    if (activeChapterIdx > 0) {
      handleSelectChapter(activeChapterIdx - 1);
    } else if (currentPosition && currentPosition.bookIdx > 0) {
      // At start of window — navigate to previous chapter
      const prevBook = BOOKS[currentPosition.bookIdx - 1];
      navigateToChapter({ bookIdx: currentPosition.bookIdx - 1, chapter: prevBook.chapters });
    }
  }, [activeChapterIdx, currentPosition, handleSelectChapter, navigateToChapter]);

  const handleFreeInfNext = useCallback(() => {
    if (activeChapterIdx < chapterRefs.length - 1) {
      handleSelectChapter(activeChapterIdx + 1);
    } else if (currentPosition && currentPosition.bookIdx < BOOKS.length - 1) {
      // At end of window — navigate to next chapter
      const nextBookIdx = currentPosition.bookIdx + 1;
      navigateToChapter({ bookIdx: nextBookIdx, chapter: 1 });
    }
  }, [activeChapterIdx, chapterRefs.length, currentPosition, handleSelectChapter, navigateToChapter]);

  // ── AI handlers ─────────────────────────────────────────

  const handleStudyNotes = useCallback(() => {
    if (!activeChapter) return;
    setVerseExplanation(null);
    setShowCommentary(true);
    fetchCommentary(activeChapter);
  }, [activeChapter, fetchCommentary]);

  const handleExplainVerse = useCallback(
    async (verseNum: number) => {
      if (!activeChapter || !aiAvailable) return;
      setShowCommentary(true);
      setVerseExplanation("Loading...");
      const explanation = await explainVerses(activeChapter, verseNum, verseNum);
      setVerseExplanation(explanation ?? "Could not generate explanation.");
    },
    [activeChapter, aiAvailable, explainVerses]
  );

  // ── Mark day complete (plan mode only) ──────────────────

  const handleComplete = useCallback(async () => {
    if (!allRead) {
      Alert.alert(
        "Keep reading",
        "Scroll through all chapters before marking complete."
      );
      return;
    }

    await getReadingService().markDayComplete(dayNumber);
    await recordCompletion();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    navigation.goBack();
  }, [allRead, dayNumber, navigation, recordCompletion]);

  // ── FlashList data + renderItem ─────────────────────────

  const listData = useMemo(() => chapterRefs.map((_, i) => i), [chapterRefs.length]);

  const renderItem = useCallback(
    ({ item: idx }: { item: number }) => {
      const ref = chapterRefs[idx];
      if (!ref) return null;
      const ch = chapters[idx];
      const prevRef = idx > 0 ? chapterRefs[idx - 1] : null;
      const isNewBook = prevRef != null && prevRef.book !== ref.book;
      return (
        <View>
          {isNewBook && (
            <View style={styles.bookBoundary}>
              <View style={styles.bookBoundaryLine} />
              <Text style={styles.bookBoundaryText}>{ref.bookDisplay ?? ref.book}</Text>
              <View style={styles.bookBoundaryLine} />
            </View>
          )}
          {ch ? (
            <VerseList
              chapter={ch}
              onExplainVerse={aiAvailable ? handleExplainVerse : undefined}
            />
          ) : (
            <SkeletonChapter bookDisplay={ref.bookDisplay} chapter={ref.chapter} />
          )}
          {idx < chapterRefs.length - 1 && !isNewBook && (
            <View style={styles.chapterDivider} />
          )}
        </View>
      );
    },
    [chapterRefs, chapters, aiAvailable, handleExplainVerse]
  );

  const listFooter = useMemo(
    () => (
      <View>
        {!isFreeRead && !allRead && (
          <Text style={styles.scrollHint}>Scroll to finish all chapters</Text>
        )}
        <View style={{ height: showCommentary ? 300 : 100 }} />
      </View>
    ),
    [isFreeRead, allRead, showCommentary]
  );

  // ── Content state flags ─────────────────────────────────

  const hasError = !loading && (error || (!useInfinite && !activeChapter) || (useInfinite && loadedCount === 0));

  // ── Plan mode nav label ─────────────────────────────────

  const planNavLabel = (() => {
    if (isFreeRead) return "";
    if (activeChapter) return `${activeChapter.bookDisplay} ${activeChapter.chapter}`;
    const ref = chapterRefs[activeChapterIdx];
    return ref ? `${ref.bookDisplay ?? ref.book} ${ref.chapter}` : "";
  })();
  const planHasPrev = !isFreeRead && activeChapterIdx > 0;
  const planHasNext = !isFreeRead && activeChapterIdx < chapterRefs.length - 1;

  let completeBtnText = "Keep Reading...";
  if (allRead) completeBtnText = "Mark Complete";

  return (
    <View style={styles.root}>
      {/* Day label (plan mode only) */}
      {!isFreeRead && (
        <View style={styles.dayHeader}>
          <Text style={styles.dayLabel}>{dayEntry?.label ?? ""}</Text>
          <Text style={styles.progress}>
            {readChapters.size}/{chapterRefs.length} read
          </Text>
        </View>
      )}

      {isReadAhead && (
        <View style={styles.dayHeader}>
          <Text style={styles.dayLabel}>Read Ahead</Text>
          <Text style={styles.progress}>
            {extraChaptersRead} extra {extraChaptersRead === 1 ? "chapter" : "chapters"}
          </Text>
        </View>
      )}

      {/* Chapter tabs (plan mode, non-infinite, multiple) */}
      {!isFreeRead && !useInfinite && multiChapter && (
        <ChapterNav
          chapters={chapterRefs}
          activeIndex={activeChapterIdx}
          completedIndices={readChapters}
          onSelect={handleSelectChapter}
        />
      )}

      {/* Scripture body */}
      {loading ? (
        <View style={styles.contentLoading}>
          <ActivityIndicator size="small" color="#C4A97D" />
        </View>
      ) : hasError ? (
        <View style={styles.contentLoading}>
          <Text style={styles.errorText}>{error ?? "No chapter found."}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={retryScripture}
            activeOpacity={0.8}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        useInfinite ? (
          <FlashList
            ref={flashListRef}
            data={listData}
            renderItem={renderItem}
            keyExtractor={(idx) => `${chapterRefs[idx].book}-${chapterRefs[idx].chapter}`}
            initialScrollIndex={centerIdx > 0 ? centerIdx : undefined}
            onViewableItemsChanged={stableViewableHandler}
            viewabilityConfig={VIEWABILITY_CONFIG}
            onScroll={handleListScroll}
            scrollEventThrottle={100}
            ListFooterComponent={listFooter}
            extraData={chapters}
          />
        ) : (
          <ScrollView
            ref={scrollRef}
            style={styles.scrollArea}
            onScroll={checkScrollCompletion}
            onMomentumScrollEnd={checkScrollCompletion}
            onScrollEndDrag={checkScrollCompletion}
            scrollEventThrottle={100}
            contentContainerStyle={styles.scrollContent}
          >
            {activeChapter && (
              <VerseList
                chapter={activeChapter}
                onExplainVerse={aiAvailable ? handleExplainVerse : undefined}
              />
            )}

            {!isFreeRead && !allRead && (
              <Text style={styles.scrollHint}>Scroll to finish this chapter</Text>
            )}

            {aiAvailable && (
              <TouchableOpacity
                style={styles.studyNotesBtn}
                onPress={handleStudyNotes}
                activeOpacity={0.8}
              >
                <Text style={styles.studyNotesBtnText}>Study Notes</Text>
              </TouchableOpacity>
            )}

            <View style={{ height: showCommentary ? 300 : 100 }} />
          </ScrollView>
        )
      )}

      {/* ── Bottom bar ── */}

      {/* Free read: Bible nav bar */}
      {isFreeRead && (() => {
        const hasPrev = freeReadInfinite ? freeInfHasPrev : !!prevPos;
        const hasNext = freeReadInfinite ? freeInfHasNext : !!nextPos;
        const onPrev = freeReadInfinite
          ? handleFreeInfPrev
          : () => prevPos && navigateToChapter(prevPos);
        const onNext = freeReadInfinite
          ? handleFreeInfNext
          : () => nextPos && navigateToChapter(nextPos);

        return (
          <View style={styles.bibleNavBar}>
            <TouchableOpacity
              style={[styles.navArrow, !hasPrev && styles.navArrowHidden]}
              onPress={onPrev}
              activeOpacity={0.7}
              disabled={!hasPrev}
            >
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M15 18l-6-6 6-6"
                  stroke={hasPrev ? "#C4A97D" : "transparent"}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navCenter}
              onPress={() => navigation.goBack()}
              activeOpacity={0.7}
            >
              <Text style={styles.navLabel}>{navLabel}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.navArrow, !hasNext && styles.navArrowHidden]}
              onPress={onNext}
              activeOpacity={0.7}
              disabled={!hasNext}
            >
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M9 18l6-6-6-6"
                  stroke={hasNext ? "#C4A97D" : "transparent"}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>
          </View>
        );
      })()}

      {/* Plan mode: nav + complete */}
      {!isFreeRead && (
        <View style={styles.bottomBar}>
          {multiChapter && (
            <View style={styles.bibleNavRow}>
              <TouchableOpacity
                style={[styles.navArrow, !planHasPrev && styles.navArrowHidden]}
                onPress={handlePlanPrev}
                activeOpacity={0.7}
                disabled={!planHasPrev}
              >
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M15 18l-6-6 6-6"
                    stroke={planHasPrev ? "#C4A97D" : "transparent"}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </TouchableOpacity>
              <Text style={styles.navLabel}>{planNavLabel}</Text>
              <TouchableOpacity
                style={[styles.navArrow, !planHasNext && styles.navArrowHidden]}
                onPress={handlePlanNext}
                activeOpacity={0.7}
                disabled={!planHasNext}
              >
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M9 18l6-6-6-6"
                    stroke={planHasNext ? "#C4A97D" : "transparent"}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={[styles.completeBtn, allRead && styles.completeBtnReady]}
            onPress={handleComplete}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.completeBtnText,
                allRead && styles.completeBtnTextReady,
              ]}
            >
              {completeBtnText}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* AI Commentary drawer */}
      <CommentaryPanel
        commentary={commentary}
        loading={commentaryLoading}
        error={commentaryError}
        visible={showCommentary}
        onClose={() => setShowCommentary(false)}
        verseExplanation={verseExplanation}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#121010" },
  contentLoading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  errorText: { color: "#CF6679", fontSize: 18, textAlign: "center" },
  retryBtn: {
    marginTop: 20,
    backgroundColor: "#2D2620",
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 10,
  },
  retryBtnText: { color: "#C4A97D", fontSize: 16, fontWeight: "600" },

  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 10,
    backgroundColor: "#151210",
  },
  dayLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#C4A97D",
    letterSpacing: 0.5,
    flex: 1,
  },
  progress: { fontSize: 14, color: "#6B8F63", fontWeight: "500" },

  scrollArea: { flex: 1 },
  scrollContent: { paddingTop: 16 },
  scrollHint: {
    textAlign: "center",
    color: "#4A3F34",
    fontSize: 14,
    marginVertical: 16,
  },

  chapterDivider: {
    height: 1,
    backgroundColor: "#2D2620",
    marginHorizontal: 40,
    marginVertical: 8,
  },
  bookBoundary: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 24,
    marginTop: 12,
  },
  bookBoundaryLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#C4A97D",
    opacity: 0.4,
  },
  bookBoundaryText: {
    color: "#C4A97D",
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    letterSpacing: 0.5,
    paddingHorizontal: 16,
  },

  studyNotesBtn: {
    alignSelf: "center",
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#C4A97D",
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 28,
    marginVertical: 16,
  },
  studyNotesBtnText: {
    color: "#C4A97D",
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: 0.3,
  },

  // ── Bible nav bar (free read) ──
  bibleNavBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 14,
    paddingBottom: 36,
    backgroundColor: "#151210",
    borderTopWidth: 1,
    borderTopColor: "#2D2620",
  },
  navArrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#1C1814",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  navArrowHidden: {
    opacity: 0,
  },
  navCenter: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
  },
  navLabel: {
    color: "#C4A97D",
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: 0.3,
  },

  // ── Plan mode bottom bar ──
  bottomBar: {
    padding: 16,
    paddingBottom: 36,
    backgroundColor: "#151210",
    borderTopWidth: 1,
    borderTopColor: "#2D2620",
  },
  bibleNavRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  completeBtn: {
    backgroundColor: "#2D2620",
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: "center",
  },
  completeBtnReady: { backgroundColor: "#C4A97D" },
  completeBtnText: { color: "#6B5E50", fontSize: 18, fontWeight: "600" },
  completeBtnTextReady: { color: "#151210", fontSize: 18, fontWeight: "700" },
});
