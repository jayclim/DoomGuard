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
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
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

const _screenMountTime = Date.now();

export function ReadingScreen({ route, navigation }: Props) {
  const _renderStart = Date.now();
  console.log(`[PERF] ReadingScreen render START (${_renderStart - _screenMountTime}ms since module load)`);

  const { dayNumber, book, bookDisplay, chapter: freeChapter, readAhead, initialChapterIdx: paramInitialIdx } = route.params;
  const isFreeRead = dayNumber === -1;
  const isReadAhead = isFreeRead && !!readAhead;
  const { infiniteScroll } = useInfiniteScroll();

  // For free read + infinite scroll, load cross-book window
  const freeReadInfinite = isFreeRead && infiniteScroll && !!book;

  // Build a cross-book chapter window centered on the requested position
  const CHAPTERS_BEHIND = 5;
  const CHAPTERS_AHEAD = 10;

  const { crossBookRefs, initialIdx: crossBookInitialIdx } = useMemo(() => {
    if (!freeReadInfinite || !book || !freeChapter) {
      return { crossBookRefs: [] as ChapterRef[], initialIdx: 0 };
    }
    const bookIdx = BOOKS.findIndex((b) => b.key === book);
    if (bookIdx < 0) return { crossBookRefs: [] as ChapterRef[], initialIdx: 0 };

    const prefix: ChapterRef[] = [];
    // Walk backwards
    let bIdx = bookIdx;
    let ch = freeChapter - 1;
    let count = 0;
    while (count < CHAPTERS_BEHIND && bIdx >= 0) {
      if (ch < 1) {
        bIdx--;
        if (bIdx < 0) break;
        ch = BOOKS[bIdx].chapters;
      }
      prefix.unshift({ book: BOOKS[bIdx].key, bookDisplay: BOOKS[bIdx].name, chapter: ch });
      ch--;
      count++;
    }

    const center: ChapterRef = { book, bookDisplay: BOOKS[bookIdx].name, chapter: freeChapter };
    const suffix: ChapterRef[] = [];
    // Walk forwards
    bIdx = bookIdx;
    ch = freeChapter + 1;
    count = 0;
    while (count < CHAPTERS_AHEAD && bIdx < BOOKS.length) {
      if (ch > BOOKS[bIdx].chapters) {
        bIdx++;
        if (bIdx >= BOOKS.length) break;
        ch = 1;
      }
      suffix.push({ book: BOOKS[bIdx].key, bookDisplay: BOOKS[bIdx].name, chapter: ch });
      ch++;
      count++;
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
  console.log(`[PERF] ReadingScreen chapterRefs: ${chapterRefs.length} refs, dayNumber=${dayNumber}`);
  const { chapters, loading, error, refresh: retryScripture } = useScripture(chapterRefs);
  console.log(`[PERF] ReadingScreen after useScripture: loading=${loading}, chapters=${chapters.length}`);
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
  const [hasScrolledToInitial, setHasScrolledToInitial] = useState(!freeReadInfinite);
  const [extraChaptersRead, setExtraChaptersRead] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const readAheadTracked = useRef<Set<number>>(new Set());

  // Track chapter Y offsets for infinite scroll
  const chapterOffsets = useRef<number[]>([]);
  const layoutCount = useRef(0);

  const activeChapter: Chapter | null = chapters[activeChapterIdx] ?? null;
  const multiChapter = chapterRefs.length > 1;
  const useInfinite = infiniteScroll && multiChapter;
  const allRead = readChapters.size >= chapterRefs.length;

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
            // For infinite scroll, defer scroll until layout settles
            setTimeout(() => {
              const offset = chapterOffsets.current[firstUnread];
              if (offset != null) {
                scrollRef.current?.scrollTo({ y: offset, animated: false });
              }
            }, 400);
          } else {
            setActiveChapterIdx(firstUnread);
          }
        }
      }
      setRestoredPartialProgress(true);
    });
  }, [isFreeRead, dayNumber, restoredPartialProgress, chapterRefs, useInfinite]);

  // ── Persist partial progress when chapters are read ──

  useEffect(() => {
    if (isFreeRead || !restoredPartialProgress) return;
    if (readChapters.size === 0) return;
    const svc = getReadingService() as LocalReadingRepository;
    svc.savePartialProgress(dayNumber, Array.from(readChapters));
  }, [isFreeRead, dayNumber, readChapters, restoredPartialProgress]);

  // ── Scroll to initial chapter after layout (free read infinite) ──

  useEffect(() => {
    if (!freeReadInfinite || hasScrolledToInitial || chapters.length === 0) return;
    // Wait for layouts to settle, then scroll
    const timer = setTimeout(() => {
      const offset = chapterOffsets.current[initialChapterIdx];
      if (offset != null && offset > 0) {
        scrollRef.current?.scrollTo({ y: offset, animated: false });
      }
      setHasScrolledToInitial(true);
    }, 300);
    return () => clearTimeout(timer);
  }, [freeReadInfinite, hasScrolledToInitial, chapters.length, initialChapterIdx]);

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

  const checkScrollCompletion = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const distanceFromBottom =
        contentSize.height - layoutMeasurement.height - contentOffset.y;

      if (useInfinite) {
        // Track which chapter is visible
        const scrollY = contentOffset.y;
        const offsets = chapterOffsets.current;
        if (offsets.length > 0) {
          let visibleIdx = 0;
          for (let i = offsets.length - 1; i >= 0; i--) {
            if (scrollY >= (offsets[i] ?? 0) - 100) {
              visibleIdx = i;
              break;
            }
          }
          if (visibleIdx !== activeChapterIdx) {
            setActiveChapterIdx(visibleIdx);
          }
        }

        // Plan mode + read-ahead: mark each chapter as read once scrolled past it
        if (!isFreeRead || isReadAhead) {
          const offsets = chapterOffsets.current;
          const viewBottom = contentOffset.y + layoutMeasurement.height;
          setReadChapters((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (let i = 0; i < chapterRefs.length; i++) {
              if (next.has(i)) continue;
              // Last chapter: mark read when near the bottom of the scroll
              if (i === chapterRefs.length - 1) {
                if (distanceFromBottom < 150) {
                  next.add(i);
                  changed = true;
                }
              } else {
                // Mark chapter read when the next chapter's top is within view
                const nextOffset = offsets[i + 1];
                if (nextOffset != null && viewBottom >= nextOffset) {
                  next.add(i);
                  changed = true;
                }
              }
            }
            return changed ? next : prev;
          });
        }
      } else {
        // Single chapter mode: mark as read when near bottom
        if ((!isFreeRead || isReadAhead) && distanceFromBottom < 150) {
          setReadChapters((prev) => {
            if (prev.has(activeChapterIdx)) return prev;
            const next = new Set(prev);
            next.add(activeChapterIdx);
            return next;
          });
        }
      }
    },
    [activeChapterIdx, useInfinite, chapterRefs.length, isFreeRead, isReadAhead]
  );

  // ── Track chapter layout positions ──────────────────────

  const handleChapterLayout = useCallback(
    (idx: number, e: LayoutChangeEvent) => {
      chapterOffsets.current[idx] = e.nativeEvent.layout.y;
      layoutCount.current++;
    },
    []
  );

  // ── Switch chapter (tabs or infinite scroll) ────────────

  const handleSelectChapter = useCallback(
    (idx: number) => {
      if (useInfinite) {
        const offset = chapterOffsets.current[idx];
        if (offset != null) {
          scrollRef.current?.scrollTo({ y: offset, animated: true });
        }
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

  // ── Loading / error ─────────────────────────────────────

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#C4A97D" />
        <Text style={styles.loadingText}>Loading scripture...</Text>
      </View>
    );
  }

  if (error || (!useInfinite && !activeChapter) || (useInfinite && chapters.length === 0)) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error ?? "No chapter found."}</Text>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={retryScripture}
          activeOpacity={0.8}
        >
          <Text style={styles.retryBtnText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Plan mode nav label ─────────────────────────────────

  const planNavLabel = !isFreeRead && activeChapter
    ? `${activeChapter.bookDisplay} ${activeChapter.chapter}`
    : "";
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
      <ScrollView
        ref={scrollRef}
        style={styles.scrollArea}
        onScroll={checkScrollCompletion}
        onMomentumScrollEnd={checkScrollCompletion}
        onScrollEndDrag={checkScrollCompletion}
        scrollEventThrottle={100}
        contentContainerStyle={styles.scrollContent}
      >
        {useInfinite ? (
          chapters.map((ch, idx) => {
            const prevCh = idx > 0 ? chapters[idx - 1] : null;
            const isNewBook = prevCh != null && prevCh.book !== ch.book;
            return (
              <View
                key={`${ch.book}-${ch.chapter}`}
                onLayout={(e) => handleChapterLayout(idx, e)}
              >
                {isNewBook && (
                  <View style={styles.bookBoundary}>
                    <View style={styles.bookBoundaryLine} />
                    <Text style={styles.bookBoundaryText}>{ch.bookDisplay}</Text>
                    <View style={styles.bookBoundaryLine} />
                  </View>
                )}
                <VerseList
                  chapter={ch}
                  onExplainVerse={aiAvailable ? handleExplainVerse : undefined}
                />
                {idx < chapters.length - 1 && !isNewBook && (
                  <View style={styles.chapterDivider} />
                )}
              </View>
            );
          })
        ) : (
          activeChapter && (
            <VerseList
              chapter={activeChapter}
              onExplainVerse={aiAvailable ? handleExplainVerse : undefined}
            />
          )
        )}

        {/* Scroll hint (plan mode only) */}
        {!isFreeRead && !allRead && (
          <Text style={styles.scrollHint}>
            {useInfinite ? "Scroll to finish all chapters" : "Scroll to finish this chapter"}
          </Text>
        )}

        {/* Study Notes */}
        {aiAvailable && !useInfinite && (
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
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#121010",
    padding: 24,
  },
  loadingText: { color: "#8B7D6B", fontSize: 16, marginTop: 12 },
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
