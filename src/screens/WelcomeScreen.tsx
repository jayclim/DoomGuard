// src/screens/WelcomeScreen.tsx
// ─────────────────────────────────────────────────────────
// Multi-step onboarding. Also used when switching reading
// mode from Settings (skips intro, goes straight to config).
// ─────────────────────────────────────────────────────────

import React, { useState, useCallback, useMemo } from "react";
import {
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import type { ReadingMode, PlanConfig, DailyReadingType } from "../domain/models";
import { getReadingService, getCommentaryService, getScriptureProvider } from "../services/factory";
import { LocalReadingRepository } from "../services/local/LocalReadingRepository";
import { STORAGE_KEYS, type AIProviderType } from "../storage/keys";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useReadingMode } from "../hooks/useReadingMode";
import {
  BOOKS,
  TOTAL_CHAPTERS,
  findChapterIndex,
  getChaptersFromIndex,
} from "../data/reading-plan";
import { useAppBlocker } from "../hooks/useAppBlocker";
import { useAIEnabled } from "../hooks/useAIEnabled";
import type { InstalledApp } from "../../modules/usage-monitor/src";

type Props = NativeStackScreenProps<RootStackParamList, "Welcome">;

// ── Step definitions ──────────────────────────────────────

type Step = "intro" | "mode" | "on-track" | "catching-up" | "just-read" | "app-blocker" | "bible-version" | "ai-setup" | "permissions";

const DURATION_OPTIONS = [
  { label: "6 Months", days: 182, desc: "~6 chapters/day" },
  { label: "1 Year", days: 365, desc: "~3 chapters/day" },
  { label: "2 Years", days: 730, desc: "~1–2 chapters/day" },
  { label: "Custom", days: 0, desc: "Set your own pace" },
];

const APP_GROUPS: { label: string; packages: string[] }[] = [
  {
    label: "Social Media",
    packages: [
      "com.instagram.android",
      "com.twitter.android",
      "com.zhiliaoapp.musically",   // TikTok
      "com.google.android.youtube",
      "com.reddit.frontpage",
      "com.snapchat.android",
      "com.facebook.katana",
      "com.facebook.orca",          // Messenger
      "com.pinterest",
      "com.linkedin.android",
    ],
  },
  {
    label: "Games",
    packages: [
      "com.supercell.brawlstars",
      "com.supercell.clashroyale",
      "com.supercell.clashofclans",
      "com.supercell.squad",        // Squad Busters
      "com.activision.callofduty.shooter",
      "com.mojang.minecraftpe",
      "com.innersloth.spacemafia",  // Among Us
      "com.kiloo.subwaysurf",
      "com.dts.freefireth",         // Free Fire
      "com.mobile.legends",
    ],
  },
];

const AI_PROVIDERS: { key: AIProviderType; label: string; placeholder: string }[] = [
  { key: "anthropic", label: "Anthropic", placeholder: "sk-ant-..." },
  { key: "openai", label: "OpenAI", placeholder: "sk-..." },
  { key: "gemini", label: "Gemini", placeholder: "AIza..." },
];

const AI_KEY_STORAGE: Record<AIProviderType, string> = {
  anthropic: STORAGE_KEYS.ANTHROPIC_API_KEY,
  openai: STORAGE_KEYS.AI_OPENAI_KEY,
  gemini: STORAGE_KEYS.AI_GEMINI_KEY,
};

// Add more versions here as needed — they'll appear in onboarding automatically
const BIBLE_VERSIONS: { key: string; label: string; desc: string }[] = [
  { key: "NIV", label: "NIV", desc: "New International Version" },
  { key: "ESV", label: "ESV", desc: "English Standard Version" },
  { key: "NKJV", label: "NKJV", desc: "New King James Version" },
];

// ── Component ─────────────────────────────────────────────

export function WelcomeScreen({ navigation, route }: Props) {
  const switchMode = route.params?.switchMode;
  const { setMode: setReadingMode } = useReadingMode();

  // Navigation state
  const [step, setStep] = useState<Step>(
    switchMode ? switchMode === "on-track" ? "on-track"
      : switchMode === "catching-up" ? "catching-up"
      : "just-read"
    : "intro"
  );

  // Mode selection
  const [selectedMode, setSelectedMode] = useState<ReadingMode>(switchMode ?? "on-track");

  // On Track config
  const [selectedDuration, setSelectedDuration] = useState(365);
  const [customDays, setCustomDays] = useState("");

  // Catch Up config
  const [selectedBook, setSelectedBook] = useState<string | null>(null);
  const [selectedChapter, setSelectedChapter] = useState(1);
  const [catchUpStartDate, setCatchUpStartDate] = useState<Date>(new Date());
  const [catchUpEndDate, setCatchUpEndDate] = useState<Date | null>(null);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [expandedBook, setExpandedBook] = useState<string | null>(null);
  const [hasntReadAny, setHasntReadAny] = useState(false);
  // Daily Reading config
  const [dailyType, setDailyType] = useState<DailyReadingType>("chapter");

  // Bible version
  const [bibleVersion, setBibleVersion] = useState("NIV");

  // AI enabled state
  const { setAIEnabled } = useAIEnabled();
  const [aiChoice, setAiChoice] = useState(false);
  const [aiProvider, setAiProvider] = useState<AIProviderType>("anthropic");
  const [aiKey, setAiKey] = useState("");

  // App blocker state
  const appBlocker = useAppBlocker();
  const [blockedApps, setBlockedApps] = useState<string[]>(["com.instagram.android"]);
  const [allApps, setAllApps] = useState<InstalledApp[]>([]);
  const [appDropdownOpen, setAppDropdownOpen] = useState(false);

  // Loading state
  const [starting, setStarting] = useState(false);

  // ── Derived values ──────────────────────────────────────

  const effectiveDays = selectedDuration > 0 ? selectedDuration : (parseInt(customDays, 10) || 0);

  const chaptersPerDay = effectiveDays > 0 ? (TOTAL_CHAPTERS / effectiveDays).toFixed(1) : "0";

  const catchUpBookMeta = useMemo(
    () => selectedBook ? BOOKS.find((b) => b.key === selectedBook) : null,
    [selectedBook]
  );

  const catchUpChapterIndex = useMemo(() => {
    if (hasntReadAny) return 0;
    if (!selectedBook) return -1;
    const idx = findChapterIndex(selectedBook, selectedChapter);
    return idx >= 0 ? idx + 1 : -1;
  }, [selectedBook, selectedChapter, hasntReadAny]);

  const catchUpRemaining = useMemo(
    () => catchUpChapterIndex >= 0 ? getChaptersFromIndex(catchUpChapterIndex) : TOTAL_CHAPTERS,
    [catchUpChapterIndex]
  );

  const formatDate = (d: Date): string => {
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${mm}/${dd}/${d.getFullYear()}`;
  };

  // Days from today to end date (for plan generation & display)
  const catchUpDaysNum = useMemo(() => {
    if (!catchUpEndDate) return 0;
    const msPerDay = 86_400_000;
    const today = new Date();
    const startNorm = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endNorm = new Date(catchUpEndDate.getFullYear(), catchUpEndDate.getMonth(), catchUpEndDate.getDate());
    const diff = Math.round((endNorm.getTime() - startNorm.getTime()) / msPerDay) + 1; // inclusive
    return Math.max(0, diff);
  }, [catchUpEndDate]);

  // Full span from start date to end date (for progress bar total)
  const catchUpFullSpan = useMemo(() => {
    if (!catchUpEndDate) return 0;
    const msPerDay = 86_400_000;
    const startNorm = new Date(catchUpStartDate.getFullYear(), catchUpStartDate.getMonth(), catchUpStartDate.getDate());
    const endNorm = new Date(catchUpEndDate.getFullYear(), catchUpEndDate.getMonth(), catchUpEndDate.getDate());
    return Math.max(0, Math.round((endNorm.getTime() - startNorm.getTime()) / msPerDay) + 1);
  }, [catchUpStartDate, catchUpEndDate]);

  // Days already past (start date to yesterday)
  const catchUpDayOffset = useMemo(() => {
    return Math.max(0, catchUpFullSpan - catchUpDaysNum);
  }, [catchUpFullSpan, catchUpDaysNum]);

  const catchUpChaptersPerDay = catchUpDaysNum > 0 ? (catchUpRemaining / catchUpDaysNum).toFixed(1) : "0";

  const hasCatchUpSelection = hasntReadAny || (selectedBook !== null && selectedChapter > 0);

  // Display label for catch-up selection
  const catchUpSelectionLabel = useMemo(() => {
    if (hasntReadAny) return "Starting from the beginning";
    if (catchUpBookMeta) return `Last read: ${catchUpBookMeta.name} ${selectedChapter}`;
    return "";
  }, [hasntReadAny, catchUpBookMeta, selectedChapter]);

  // ── Begin plan ──────────────────────────────────────────

  /** Navigate to the bible-version step, or skip ahead if switching mode */
  const proceedToBlockerOrBegin = useCallback(() => {
    if (switchMode) {
      handleBegin();
    } else {
      setStep("bible-version");
    }
  }, [switchMode]);

  const handleBegin = useCallback(async () => {
    if (starting) return;
    setStarting(true);

    try {
      let config: PlanConfig;

      if (selectedMode === "on-track") {
        config = {
          mode: "on-track",
          totalDays: effectiveDays,
          startChapterIndex: 0,
        };
      } else if (selectedMode === "catching-up") {
        config = {
          mode: "catching-up",
          totalDays: catchUpFullSpan,
          startChapterIndex: catchUpChapterIndex >= 0 ? catchUpChapterIndex : 0,
          originalTotalDays: catchUpFullSpan,
          catchUpDays: catchUpDaysNum,
        };
      } else {
        // just-read
        config = {
          mode: "just-read",
          totalDays: dailyType === "chapter" ? TOTAL_CHAPTERS : 0,
          startChapterIndex: 0,
          dailyType,
        };
      }

      // Save blocked packages and enable blocker if on Android with permissions
      if (appBlocker.available) {
        appBlocker.updateBlockedPackages(blockedApps);
        if (appBlocker.hasPermission) {
          await appBlocker.setEnabled(true);
        }
      }

      const svc = getReadingService() as LocalReadingRepository;
      await svc.startPlan(config);
      await setReadingMode(selectedMode);

      if (switchMode) {
        navigation.reset({ index: 0, routes: [{ name: "DoomGuard" }] });
      } else {
        navigation.replace("DoomGuard");
      }
    } catch {
      setStarting(false);
    }
  }, [
    starting, selectedMode, effectiveDays, catchUpFullSpan, catchUpDaysNum,
    catchUpChapterIndex, dailyType, switchMode, navigation, setReadingMode,
    appBlocker, blockedApps,
  ]);

  // ── Validation ──────────────────────────────────────────

  const canBegin = useMemo(() => {
    if (selectedMode === "on-track") return effectiveDays >= 30;
    if (selectedMode === "catching-up") {
      return hasCatchUpSelection && catchUpDaysNum >= 1 && catchUpEndDate !== null && catchUpChapterIndex >= 0;
    }
    return true; // just-read always valid
  }, [selectedMode, effectiveDays, hasCatchUpSelection, catchUpDaysNum, catchUpEndDate, catchUpChapterIndex]);

  // ── Render helpers ──────────────────────────────────────

  const renderIntro = () => (
    <View style={styles.stepContainer}>
      <View style={styles.centerContent}>
        <Text style={styles.title}>DoomGuard</Text>
        <Text style={styles.tagline}>Read the Bible. Unlock Instagram.</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>How it works</Text>
          <View style={styles.stepRow}>
            <Text style={styles.stepNumber}>1</Text>
            <Text style={styles.stepText}>
              Each day, read your assigned Bible chapters inside the app.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <Text style={styles.stepNumber}>2</Text>
            <Text style={styles.stepText}>
              Scroll through each chapter and tap "Mark Complete" when you're done.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <Text style={styles.stepNumber}>3</Text>
            <Text style={styles.stepText}>
              Instagram unlocks for the rest of the day — with Reels and Explore removed.
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.bottomSection}>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => setStep("mode")}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryBtnText}>Get Started</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderModeSelection = () => (
    <View style={styles.stepContainer}>
      <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
        <Text style={styles.heading}>Choose Your Mode</Text>
        <Text style={styles.subtitle}>How would you like to read the Bible?</Text>

        {/* On Track */}
        <TouchableOpacity
          style={[styles.modeCard, selectedMode === "on-track" && styles.modeCardActive]}
          onPress={() => setSelectedMode("on-track")}
          activeOpacity={0.7}
        >
          <View style={[styles.radio, selectedMode === "on-track" && styles.radioActive]}>
            {selectedMode === "on-track" && <View style={styles.radioDot} />}
          </View>
          <View style={styles.modeTextCol}>
            <Text style={[styles.modeTitle, selectedMode === "on-track" && styles.modeTitleActive]}>
              On Track
            </Text>
            <Text style={styles.modeDesc}>
              Read the entire Bible from Genesis to Revelation in a set timeframe.
            </Text>
          </View>
        </TouchableOpacity>

        {/* Catch Up */}
        <TouchableOpacity
          style={[styles.modeCard, selectedMode === "catching-up" && styles.modeCardActive]}
          onPress={() => setSelectedMode("catching-up")}
          activeOpacity={0.7}
        >
          <View style={[styles.radio, selectedMode === "catching-up" && styles.radioActive]}>
            {selectedMode === "catching-up" && <View style={styles.radioDot} />}
          </View>
          <View style={styles.modeTextCol}>
            <Text style={[styles.modeTitle, selectedMode === "catching-up" && styles.modeTitleActive]}>
              Catch Up
            </Text>
            <Text style={styles.modeDesc}>
              Pick up where you left off and set a goal to finish the remaining chapters.
            </Text>
          </View>
        </TouchableOpacity>

        {/* Daily Reading */}
        <TouchableOpacity
          style={[styles.modeCard, selectedMode === "just-read" && styles.modeCardActive]}
          onPress={() => setSelectedMode("just-read")}
          activeOpacity={0.7}
        >
          <View style={[styles.radio, selectedMode === "just-read" && styles.radioActive]}>
            {selectedMode === "just-read" && <View style={styles.radioDot} />}
          </View>
          <View style={styles.modeTextCol}>
            <Text style={[styles.modeTitle, selectedMode === "just-read" && styles.modeTitleActive]}>
              Daily Reading
            </Text>
            <Text style={styles.modeDesc}>
              Read a verse or chapter each day at a relaxed pace.
            </Text>
          </View>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.bottomSection}>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => setStep(selectedMode)}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryBtnText}>Next</Text>
        </TouchableOpacity>
        {!switchMode && (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => setStep("intro")}
            activeOpacity={0.7}
          >
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const renderOnTrack = () => (
    <View style={styles.stepContainer}>
      <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
        <Text style={styles.heading}>Set Your Pace</Text>
        <Text style={styles.subtitle}>
          How quickly do you want to read through the entire Bible?
        </Text>

        {DURATION_OPTIONS.map((opt) => {
          const isActive = opt.days > 0
            ? selectedDuration === opt.days
            : selectedDuration === 0;
          return (
            <TouchableOpacity
              key={opt.label}
              style={[styles.optionRow, isActive && styles.optionRowActive]}
              onPress={() => setSelectedDuration(opt.days)}
              activeOpacity={0.7}
            >
              <View style={[styles.radio, isActive && styles.radioActive]}>
                {isActive && <View style={styles.radioDot} />}
              </View>
              <View style={styles.optionTextCol}>
                <Text style={[styles.optionLabel, isActive && styles.optionLabelActive]}>
                  {opt.label}
                </Text>
                <Text style={styles.optionDesc}>{opt.desc}</Text>
              </View>
            </TouchableOpacity>
          );
        })}

        {selectedDuration === 0 && (
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Number of days</Text>
            <TextInput
              style={styles.input}
              keyboardType="number-pad"
              placeholder="e.g. 500"
              placeholderTextColor="#4A3F34"
              value={customDays}
              onChangeText={setCustomDays}
              maxLength={5}
            />
            {parseInt(customDays, 10) > 0 && (
              <Text style={styles.calcText}>
                ~{(TOTAL_CHAPTERS / parseInt(customDays, 10)).toFixed(1)} chapters/day
              </Text>
            )}
          </View>
        )}

        {selectedDuration > 0 && (
          <View style={styles.summaryCard}>
            <Text style={styles.summaryText}>
              {TOTAL_CHAPTERS} chapters over {effectiveDays} days
            </Text>
            <Text style={styles.summaryDetail}>~{chaptersPerDay} chapters per day</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.bottomSection}>
        <TouchableOpacity
          style={[styles.primaryBtn, !canBegin && styles.primaryBtnDisabled]}
          onPress={proceedToBlockerOrBegin}
          activeOpacity={0.8}
          disabled={!canBegin || starting}
        >
          <Text style={styles.primaryBtnText}>
            {starting ? "Starting…" : "Begin My Journey"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => switchMode ? navigation.goBack() : setStep("mode")}
          activeOpacity={0.7}
        >
          <Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const otBooks = useMemo(() => BOOKS.filter((b) => {
    const otKeys = new Set(["genesis","exodus","leviticus","numbers","deuteronomy","joshua","judges","ruth","1samuel","2samuel","1kings","2kings","1chronicles","2chronicles","ezra","nehemiah","esther","job","psalms","proverbs","ecclesiastes","songofsolomon","isaiah","jeremiah","lamentations","ezekiel","daniel","hosea","joel","amos","obadiah","jonah","micah","nahum","habakkuk","zephaniah","haggai","zechariah","malachi"]);
    return otKeys.has(b.key);
  }), []);
  const ntBooks = useMemo(() => BOOKS.filter((b) => !otBooks.includes(b)), [otBooks]);

  const selectCatchUpChapter = useCallback((bookKey: string, bookName: string, chapter: number) => {
    setSelectedBook(bookKey);
    setSelectedChapter(chapter);
    setHasntReadAny(false);
    setExpandedBook(null);
  }, []);

  const clearCatchUpSelection = useCallback(() => {
    setSelectedBook(null);
    setSelectedChapter(1);
    setHasntReadAny(false);
    setExpandedBook(null);
  }, []);

  const renderBrowserBook = (book: typeof BOOKS[0]) => {
    const isExpanded = expandedBook === book.key;
    return (
      <View key={book.key}>
        <TouchableOpacity
          style={styles.browserBookRow}
          onPress={() => setExpandedBook(isExpanded ? null : book.key)}
          activeOpacity={0.7}
        >
          <Text style={styles.browserArrow}>{isExpanded ? "▾" : "▸"}</Text>
          <Text style={styles.browserBookName}>{book.name}</Text>
          <Text style={styles.browserBookChapters}>{book.chapters} ch</Text>
        </TouchableOpacity>
        {isExpanded && (
          <View style={styles.browserChapterGrid}>
            {Array.from({ length: book.chapters }, (_, i) => i + 1).map((ch) => (
              <TouchableOpacity
                key={ch}
                style={styles.browserChapterCell}
                onPress={() => selectCatchUpChapter(book.key, book.name, ch)}
                activeOpacity={0.7}
              >
                <Text style={styles.browserChapterCellText}>{ch}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderCatchUp = () => (
    <View style={styles.stepContainer}>
      <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
        <Text style={styles.heading}>Catch Up</Text>
        <Text style={styles.subtitle}>
          Where have you read up to? We'll build a plan from there.
        </Text>

        {/* "Haven't read any" button */}
        {!hasCatchUpSelection && (
          <TouchableOpacity
            style={[styles.hasntReadBtn, hasntReadAny && styles.hasntReadBtnActive]}
            onPress={() => {
              setHasntReadAny(true);
              setSelectedBook(null);
              setExpandedBook(null);
            }}
            activeOpacity={0.7}
          >
            <Text style={[styles.hasntReadText, hasntReadAny && styles.hasntReadTextActive]}>
              I haven't read any
            </Text>
          </TouchableOpacity>
        )}

        {/* Collapsed selection summary */}
        {hasCatchUpSelection && (
          <TouchableOpacity
            style={styles.selectionSummary}
            onPress={clearCatchUpSelection}
            activeOpacity={0.7}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.selectionSummaryLabel}>
                {catchUpSelectionLabel}
              </Text>
              <Text style={styles.selectionSummaryHint}>
                {catchUpRemaining} chapters remaining · Tap to change
              </Text>
            </View>
            <Text style={styles.selectionSummaryEdit}>Edit</Text>
          </TouchableOpacity>
        )}

        {/* Bible browser book/chapter picker — only when no selection yet */}
        {!hasCatchUpSelection && !hasntReadAny && (
          <>
            <Text style={styles.sectionLabel}>OLD TESTAMENT</Text>
            {otBooks.map(renderBrowserBook)}

            <Text style={[styles.sectionLabel, { marginTop: 20 }]}>NEW TESTAMENT</Text>
            {ntBooks.map(renderBrowserBook)}
          </>
        )}

        {/* Date inputs — shown after selection */}
        {hasCatchUpSelection && (
          <>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                Start date (defaults to today)
              </Text>
              <TouchableOpacity
                style={styles.datePickerBtn}
                onPress={() => setShowStartPicker(true)}
                activeOpacity={0.7}
              >
                <Text style={styles.datePickerBtnText}>
                  {formatDate(catchUpStartDate)}
                </Text>
              </TouchableOpacity>
              {showStartPicker && (
                <DateTimePicker
                  value={catchUpStartDate}
                  mode="date"
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  themeVariant="dark"
                  onChange={(_, date) => {
                    setShowStartPicker(Platform.OS === "ios");
                    if (date) setCatchUpStartDate(date);
                  }}
                />
              )}
              <TouchableOpacity
                style={styles.autofillBtn}
                onPress={() => {
                  const now = new Date();
                  setCatchUpStartDate(new Date(now.getFullYear(), 0, 1));
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.autofillBtnText}>Start of Year</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                End date ({catchUpRemaining} chapters remaining)
              </Text>
              <TouchableOpacity
                style={styles.datePickerBtn}
                onPress={() => setShowEndPicker(true)}
                activeOpacity={0.7}
              >
                <Text style={[
                  styles.datePickerBtnText,
                  !catchUpEndDate && styles.datePickerPlaceholder,
                ]}>
                  {catchUpEndDate ? formatDate(catchUpEndDate) : "Select end date"}
                </Text>
              </TouchableOpacity>
              {showEndPicker && (
                <DateTimePicker
                  value={catchUpEndDate ?? new Date()}
                  mode="date"
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  minimumDate={catchUpStartDate}
                  themeVariant="dark"
                  onChange={(_, date) => {
                    setShowEndPicker(Platform.OS === "ios");
                    if (date) setCatchUpEndDate(date);
                  }}
                />
              )}
              <TouchableOpacity
                style={styles.autofillBtn}
                onPress={() => {
                  const now = new Date();
                  setCatchUpEndDate(new Date(now.getFullYear(), 11, 31));
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.autofillBtnText}>By Dec 31st</Text>
              </TouchableOpacity>
            </View>

            {catchUpDaysNum > 0 && (
              <View style={styles.summaryCard}>
                <Text style={styles.summaryText}>
                  {catchUpRemaining} chapters over {catchUpDaysNum} days
                </Text>
                <Text style={styles.summaryDetail}>
                  ~{catchUpChaptersPerDay} chapters/day
                  {catchUpDayOffset > 0 ? ` · ${catchUpFullSpan}-day plan` : ""}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>

      <View style={styles.bottomSection}>
        <TouchableOpacity
          style={[styles.primaryBtn, !canBegin && styles.primaryBtnDisabled]}
          onPress={proceedToBlockerOrBegin}
          activeOpacity={0.8}
          disabled={!canBegin || starting}
        >
          <Text style={styles.primaryBtnText}>
            {starting ? "Starting…" : "Begin Catching Up"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => switchMode ? navigation.goBack() : setStep("mode")}
          activeOpacity={0.7}
        >
          <Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderDailyReading = () => (
    <View style={styles.stepContainer}>
      <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
        <Text style={styles.heading}>Daily Reading</Text>
        <Text style={styles.subtitle}>
          Choose what you'd like to read each day.
        </Text>

        <TouchableOpacity
          style={[styles.modeCard, dailyType === "chapter" && styles.modeCardActive]}
          onPress={() => setDailyType("chapter")}
          activeOpacity={0.7}
        >
          <View style={[styles.radio, dailyType === "chapter" && styles.radioActive]}>
            {dailyType === "chapter" && <View style={styles.radioDot} />}
          </View>
          <View style={styles.modeTextCol}>
            <Text style={[styles.modeTitle, dailyType === "chapter" && styles.modeTitleActive]}>
              Chapter of the Day
            </Text>
            <Text style={styles.modeDesc}>
              One chapter per day, sequentially from Genesis to Revelation. No rush — {TOTAL_CHAPTERS} days to complete.
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.modeCard, dailyType === "votd" && styles.modeCardActive]}
          onPress={() => setDailyType("votd")}
          activeOpacity={0.7}
        >
          <View style={[styles.radio, dailyType === "votd" && styles.radioActive]}>
            {dailyType === "votd" && <View style={styles.radioDot} />}
          </View>
          <View style={styles.modeTextCol}>
            <Text style={[styles.modeTitle, dailyType === "votd" && styles.modeTitleActive]}>
              Verse of the Day
            </Text>
            <Text style={styles.modeDesc}>
              A curated verse each day. Read and reflect to unlock Instagram.
            </Text>
          </View>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.bottomSection}>
        <TouchableOpacity
          style={[styles.primaryBtn, starting && styles.primaryBtnDisabled]}
          onPress={proceedToBlockerOrBegin}
          activeOpacity={0.8}
          disabled={starting}
        >
          <Text style={styles.primaryBtnText}>
            {starting ? "Starting…" : "Begin Daily Reading"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => switchMode ? navigation.goBack() : setStep("mode")}
          activeOpacity={0.7}
        >
          <Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderAppBlocker = () => {
    const toggleApp = (pkg: string) => {
      if (pkg === "com.instagram.android") return;
      setBlockedApps((prev) =>
        prev.includes(pkg) ? prev.filter((p) => p !== pkg) : [...prev, pkg]
      );
    };

    // Apps not yet blocked, shown in the dropdown
    const availableApps = allApps.filter(
      (app) => !blockedApps.includes(app.packageName)
    );

    // Resolve labels for selected apps
    const selectedAppLabels = (pkg: string): string => {
      if (pkg === "com.instagram.android") return "Instagram";
      const found = allApps.find((a) => a.packageName === pkg);
      return found?.label ?? pkg.split(".").pop() ?? pkg;
    };

    return (
      <View style={styles.stepContainer}>
        <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
          <Text style={styles.heading}>Block Distracting Apps</Text>
          <Text style={styles.subtitle}>
            Choose which apps to block until you finish your daily reading.
            Instagram is always included.
          </Text>

          {/* Quick-add groups */}
          <View style={styles.groupRow}>
            {APP_GROUPS.map((group) => {
              const installedInGroup = group.packages.filter((pkg) =>
                allApps.some((a) => a.packageName === pkg)
              );
              const allAdded = installedInGroup.length > 0 &&
                installedInGroup.every((pkg) => blockedApps.includes(pkg));
              return (
                <TouchableOpacity
                  key={group.label}
                  style={[styles.groupChip, allAdded && styles.groupChipActive]}
                  onPress={() => {
                    if (allAdded) {
                      // Remove all group apps except Instagram
                      setBlockedApps((prev) =>
                        prev.filter((pkg) => pkg === "com.instagram.android" || !group.packages.includes(pkg))
                      );
                    } else {
                      // Add all installed group apps
                      setBlockedApps((prev) => {
                        const toAdd = installedInGroup.filter((pkg) => !prev.includes(pkg));
                        return [...prev, ...toAdd];
                      });
                    }
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.groupChipText, allAdded && styles.groupChipTextActive]}>
                    {group.label}
                  </Text>
                  {allAdded && <Text style={styles.groupChipCheck}> ✓</Text>}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Selected apps */}
          <ScrollView style={styles.blockerSelectedScroll} nestedScrollEnabled>
            {blockedApps.map((pkg) => {
              const isInstagram = pkg === "com.instagram.android";
              return (
                <View key={pkg} style={styles.blockerSelectedRow}>
                  <Text style={styles.blockerSelectedName}>{selectedAppLabels(pkg)}</Text>
                  {isInstagram ? (
                    <Text style={styles.blockerSelectedLocked}>Always</Text>
                  ) : (
                    <TouchableOpacity
                      onPress={() => toggleApp(pkg)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={styles.blockerSelectedRemove}>Remove</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </ScrollView>

          {/* Dropdown toggle */}
          <TouchableOpacity
            style={styles.blockerDropdownToggle}
            onPress={() => setAppDropdownOpen(!appDropdownOpen)}
            activeOpacity={0.7}
          >
            <Text style={styles.blockerDropdownToggleText}>
              {appDropdownOpen ? "Hide app list" : "+ Add more apps"}
            </Text>
            <Text style={styles.blockerDropdownArrow}>
              {appDropdownOpen ? "▴" : "▾"}
            </Text>
          </TouchableOpacity>

          {/* Dropdown list */}
          {appDropdownOpen && (
            <View style={styles.blockerDropdownList}>
              {availableApps.length === 0 ? (
                <Text style={styles.blockerDropdownEmpty}>
                  All installed apps are already selected.
                </Text>
              ) : (
                <ScrollView style={styles.blockerDropdownScroll} nestedScrollEnabled>
                  {availableApps.map((app) => (
                    <TouchableOpacity
                      key={app.packageName}
                      style={styles.blockerDropdownItem}
                      onPress={() => toggleApp(app.packageName)}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.blockerDropdownItemName}>{app.label}</Text>
                        <Text style={styles.blockerDropdownItemPkg}>{app.packageName}</Text>
                      </View>
                      <Text style={styles.blockerDropdownAdd}>+</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          )}
        </ScrollView>

        <View style={styles.bottomSection}>
          <Text style={styles.blockerCount}>
            {blockedApps.length} app{blockedApps.length !== 1 ? "s" : ""} selected
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => setStep("ai-setup")}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryBtnText}>Next</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => setStep("bible-version")}
            activeOpacity={0.7}
          >
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderBibleVersion = () => (
    <View style={styles.stepContainer}>
      <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
        <Text style={styles.heading}>Bible Version</Text>
        <Text style={styles.subtitle}>
          Choose your preferred translation for daily reading.
        </Text>

        {BIBLE_VERSIONS.map((v) => {
          const isActive = v.key === bibleVersion;
          return (
            <TouchableOpacity
              key={v.key}
              style={[styles.modeCard, isActive && styles.modeCardActive]}
              onPress={() => setBibleVersion(v.key)}
              activeOpacity={0.7}
            >
              <View style={[styles.radio, isActive && styles.radioActive]}>
                {isActive && <View style={styles.radioDot} />}
              </View>
              <View style={styles.modeTextCol}>
                <Text style={[styles.modeTitle, isActive && styles.modeTitleActive]}>
                  {v.label}
                </Text>
                <Text style={styles.modeDesc}>{v.desc}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.bottomSection}>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={async () => {
            await AsyncStorage.setItem(STORAGE_KEYS.BIBLE_VERSION, bibleVersion);
            getScriptureProvider().setVersion(bibleVersion);
            if (appBlocker.available) {
              const apps = appBlocker.getInstalledApps();
              setAllApps(apps);
              setAppDropdownOpen(false);
              setStep("app-blocker");
            } else {
              setStep("ai-setup");
            }
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryBtnText}>Next</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => setStep(selectedMode)}
          activeOpacity={0.7}
        >
          <Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderAISetup = () => {
    const selectedProvider = AI_PROVIDERS.find((p) => p.key === aiProvider)!;

    const handleAIProceed = async () => {
      await setAIEnabled(aiChoice);
      if (aiChoice && aiKey.trim()) {
        await AsyncStorage.setItem(AI_KEY_STORAGE[aiProvider], aiKey.trim());
        await AsyncStorage.setItem(STORAGE_KEYS.AI_PROVIDER, aiProvider);
        const svc = getCommentaryService();
        svc.setProviderKey(aiProvider, aiKey.trim());
      }
      if (appBlocker.available) {
        setStep("permissions");
      } else {
        handleBegin();
      }
    };

    return (
      <View style={styles.stepContainer}>
        <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
          <Text style={styles.heading}>AI Bible Companion</Text>
          <Text style={styles.subtitle}>
            Get an AI-powered study companion that can discuss scripture, explain passages, and help you explore the Bible deeper.
          </Text>

          <TouchableOpacity
            style={[styles.modeCard, aiChoice && styles.modeCardActive]}
            onPress={() => setAiChoice(true)}
            activeOpacity={0.7}
          >
            <View style={[styles.radio, aiChoice && styles.radioActive]}>
              {aiChoice && <View style={styles.radioDot} />}
            </View>
            <View style={styles.modeTextCol}>
              <Text style={[styles.modeTitle, aiChoice && styles.modeTitleActive]}>
                Enable AI Features
              </Text>
              <Text style={styles.modeDesc}>
                Chat with an AI about the Bible, get study notes, and verse explanations.
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modeCard, !aiChoice && styles.modeCardActive]}
            onPress={() => setAiChoice(false)}
            activeOpacity={0.7}
          >
            <View style={[styles.radio, !aiChoice && styles.radioActive]}>
              {!aiChoice && <View style={styles.radioDot} />}
            </View>
            <View style={styles.modeTextCol}>
              <Text style={[styles.modeTitle, !aiChoice && styles.modeTitleActive]}>
                No thanks
              </Text>
              <Text style={styles.modeDesc}>
                You can always enable this later in Settings.
              </Text>
            </View>
          </TouchableOpacity>

          {aiChoice && (
            <View style={styles.aiSetupSection}>
              <Text style={styles.aiSetupLabel}>Choose Provider</Text>
              <View style={styles.providerRow}>
                {AI_PROVIDERS.map((p) => {
                  const isActive = p.key === aiProvider;
                  return (
                    <TouchableOpacity
                      key={p.key}
                      style={[styles.providerPill, isActive && styles.providerPillActive]}
                      onPress={() => { setAiProvider(p.key); setAiKey(""); }}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.providerPillText, isActive && styles.providerPillTextActive]}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.aiSetupLabel}>API Key</Text>
              <TextInput
                style={styles.aiKeyInput}
                placeholder={selectedProvider.placeholder}
                placeholderTextColor="#4A3F34"
                value={aiKey}
                onChangeText={setAiKey}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              <Text style={styles.setupLaterText}>
                You can also set this up later in Settings.
              </Text>
            </View>
          )}
        </ScrollView>

        <View style={styles.bottomSection}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleAIProceed}
            activeOpacity={0.8}
            disabled={starting}
          >
            <Text style={styles.primaryBtnText}>
              {appBlocker.available ? "Next" : starting ? "Starting…" : "Start Reading"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => setStep(appBlocker.available ? "app-blocker" : "bible-version")}
            activeOpacity={0.7}
          >
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderPermissions = () => {
    const usageGranted = appBlocker.hasPermission;
    const overlayGranted = appBlocker.hasOverlayPermission;
    const bothGranted = usageGranted && overlayGranted;

    return (
      <View style={styles.stepContainer}>
        <ScrollView style={styles.scrollContent} contentContainerStyle={styles.scrollInner}>
          <Text style={styles.heading}>Grant Permissions</Text>
          <Text style={styles.subtitle}>
            DoomGuard needs two permissions to block apps until you finish reading.
          </Text>

          {/* Usage Access */}
          <TouchableOpacity
            style={[styles.permissionCard, usageGranted && styles.permissionCardGranted]}
            onPress={() => {
              if (!usageGranted) appBlocker.openPermissionSettings();
            }}
            activeOpacity={usageGranted ? 1 : 0.7}
          >
            <View style={styles.permissionInfo}>
              <Text style={[styles.permissionTitle, usageGranted && styles.permissionTitleGranted]}>
                Usage Access
              </Text>
              <Text style={styles.permissionDesc}>
                Lets DoomGuard detect when you open a blocked app.
              </Text>
            </View>
            <Text style={[styles.permissionStatus, usageGranted && styles.permissionStatusGranted]}>
              {usageGranted ? "Granted" : "Grant"}
            </Text>
          </TouchableOpacity>

          {/* Overlay Permission */}
          <TouchableOpacity
            style={[styles.permissionCard, overlayGranted && styles.permissionCardGranted]}
            onPress={() => {
              if (!overlayGranted) appBlocker.openOverlaySettings();
            }}
            activeOpacity={overlayGranted ? 1 : 0.7}
          >
            <View style={styles.permissionInfo}>
              <Text style={[styles.permissionTitle, overlayGranted && styles.permissionTitleGranted]}>
                Display Over Other Apps
              </Text>
              <Text style={styles.permissionDesc}>
                Lets DoomGuard appear on top when a blocked app is opened.
              </Text>
            </View>
            <Text style={[styles.permissionStatus, overlayGranted && styles.permissionStatusGranted]}>
              {overlayGranted ? "Granted" : "Grant"}
            </Text>
          </TouchableOpacity>

          {!bothGranted && (
            <Text style={styles.permissionHint}>
              Tap each permission to open Settings, then come back here.
            </Text>
          )}
        </ScrollView>

        <View style={styles.bottomSection}>
          <TouchableOpacity
            style={[styles.primaryBtn, !bothGranted && styles.primaryBtnDisabled]}
            onPress={handleBegin}
            activeOpacity={0.8}
            disabled={starting || !bothGranted}
          >
            <Text style={styles.primaryBtnText}>
              {starting ? "Starting…" : "Start Reading"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => setStep("ai-setup")}
            activeOpacity={0.7}
          >
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // ── Main render ─────────────────────────────────────────

  switch (step) {
    case "intro":
      return renderIntro();
    case "mode":
      return renderModeSelection();
    case "on-track":
      return renderOnTrack();
    case "catching-up":
      return renderCatchUp();
    case "just-read":
      return renderDailyReading();
    case "app-blocker":
      return renderAppBlocker();
    case "bible-version":
      return renderBibleVersion();
    case "ai-setup":
      return renderAISetup();
    case "permissions":
      return renderPermissions();
  }
}

// ── Styles ──────────────────────────────────────────────

const styles = StyleSheet.create({
  stepContainer: {
    flex: 1,
    backgroundColor: "#121010",
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  scrollContent: {
    flex: 1,
  },
  scrollInner: {
    padding: 24,
    paddingBottom: 40,
  },

  // Intro
  title: {
    fontSize: 42,
    fontWeight: "800",
    color: "#C4A97D",
    fontFamily: "serif",
    letterSpacing: 1,
    marginBottom: 8,
  },
  tagline: {
    fontSize: 18,
    color: "#8B7D6B",
    fontWeight: "500",
    marginBottom: 40,
    letterSpacing: 0.3,
  },

  // How it works card
  card: {
    backgroundColor: "#1C1814",
    borderRadius: 16,
    padding: 24,
    width: "100%",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    marginBottom: 20,
    textTransform: "uppercase",
  },
  stepRow: {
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
    fontSize: 16,
    lineHeight: 24,
    color: "#D4C8B8",
  },

  // Headings
  heading: {
    fontSize: 28,
    fontWeight: "700",
    color: "#E8E0D4",
    marginBottom: 8,
    marginTop: 16,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
    color: "#8B7D6B",
    marginBottom: 28,
  },

  // Mode cards
  modeCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#1C1814",
    borderRadius: 14,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  modeCardActive: {
    borderColor: "#C4A97D",
  },
  modeTextCol: {
    flex: 1,
  },
  modeTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#D4C8B8",
    marginBottom: 4,
  },
  modeTitleActive: {
    color: "#C4A97D",
  },
  modeDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: "#8B7D6B",
  },

  // Radio
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#4A3F34",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
    marginTop: 2,
  },
  radioActive: {
    borderColor: "#C4A97D",
  },
  radioDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#C4A97D",
  },

  // AI setup
  aiSetupSection: {
    marginTop: 8,
  },
  aiSetupLabel: {
    fontSize: 14,
    color: "#8B7D6B",
    fontWeight: "500",
    marginBottom: 8,
  },
  providerRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  providerPill: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    backgroundColor: "#151210",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  providerPillActive: {
    borderColor: "#C4A97D",
    backgroundColor: "#2D2620",
  },
  providerPillText: {
    color: "#8B7D6B",
    fontSize: 14,
    fontWeight: "500",
  },
  providerPillTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },
  aiKeyInput: {
    backgroundColor: "#151210",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderRadius: 10,
    padding: 14,
    color: "#E8E0D4",
    fontSize: 16,
  },
  setupLaterText: {
    fontSize: 13,
    color: "#8B7D6B",
    marginTop: 10,
  },

  // Option rows (duration picker)
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  optionRowActive: {
    borderColor: "#C4A97D",
  },
  optionTextCol: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 17,
    fontWeight: "600",
    color: "#D4C8B8",
  },
  optionLabelActive: {
    color: "#C4A97D",
  },
  optionDesc: {
    fontSize: 13,
    color: "#8B7D6B",
    marginTop: 2,
  },

  // Input groups
  inputGroup: {
    marginTop: 16,
    marginBottom: 8,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: "#8B7D6B",
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#151210",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderRadius: 10,
    padding: 14,
    color: "#E8E0D4",
    fontSize: 18,
  },
  calcText: {
    fontSize: 14,
    color: "#C4A97D",
    marginTop: 8,
    fontWeight: "500",
  },
  datePickerBtn: {
    backgroundColor: "#151210",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderRadius: 10,
    padding: 14,
  },
  datePickerBtnText: {
    color: "#E8E0D4",
    fontSize: 18,
  },
  datePickerPlaceholder: {
    color: "#4A3F34",
  },
  autofillBtn: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: "#1C1814",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2D2620",
    alignItems: "center",
  },
  autofillBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#C4A97D",
  },

  // Section label
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    marginBottom: 12,
    marginTop: 4,
  },

  // "Haven't read any" button
  hasntReadBtn: {
    backgroundColor: "#1C1814",
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#2D2620",
    alignItems: "center",
  },
  hasntReadBtnActive: {
    borderColor: "#C4A97D",
    backgroundColor: "#2D2620",
  },
  hasntReadText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#8B7D6B",
  },
  hasntReadTextActive: {
    color: "#C4A97D",
  },

  // Selection summary (collapsed state)
  selectionSummary: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#C4A97D",
  },
  selectionSummaryLabel: {
    fontSize: 17,
    fontWeight: "600",
    color: "#C4A97D",
  },
  selectionSummaryHint: {
    fontSize: 13,
    color: "#8B7D6B",
    marginTop: 4,
  },
  selectionSummaryEdit: {
    fontSize: 15,
    fontWeight: "600",
    color: "#8B7D6B",
    marginLeft: 12,
  },

  // Bible browser style book/chapter picker
  browserBookRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#1C1814",
  },
  browserArrow: {
    width: 24,
    fontSize: 14,
    color: "#8B7D6B",
    textAlign: "center",
  },
  browserBookName: {
    color: "#D4C8B8",
    fontSize: 17,
    flex: 1,
  },
  browserBookChapters: {
    color: "#8B7D6B",
    fontSize: 14,
  },
  browserChapterGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingVertical: 12,
    paddingLeft: 28,
    backgroundColor: "#1C1814",
    borderRadius: 8,
    marginBottom: 4,
    paddingRight: 12,
  },
  browserChapterCell: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#2D2620",
    alignItems: "center",
    justifyContent: "center",
  },
  browserChapterCellText: {
    color: "#D4C8B8",
    fontSize: 15,
    fontWeight: "500",
  },

  // Summary
  summaryCard: {
    backgroundColor: "#1C1814",
    borderRadius: 12,
    padding: 18,
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#2D2620",
    alignItems: "center",
  },
  summaryText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#E8E0D4",
  },
  summaryDetail: {
    fontSize: 14,
    color: "#C4A97D",
    marginTop: 4,
  },

  // Bottom buttons
  bottomSection: {
    padding: 24,
    paddingBottom: 48,
  },
  primaryBtn: {
    backgroundColor: "#C4A97D",
    paddingVertical: 20,
    borderRadius: 14,
    alignItems: "center",
  },
  primaryBtnDisabled: {
    opacity: 0.4,
  },
  primaryBtnText: {
    color: "#121010",
    fontSize: 19,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  backBtn: {
    alignItems: "center",
    paddingVertical: 14,
    marginTop: 4,
  },
  backBtnText: {
    color: "#8B7D6B",
    fontSize: 16,
    fontWeight: "500",
  },

  // App blocker step — quick-add groups
  groupRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
    marginTop: 4,
  },
  groupChip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  groupChipActive: {
    backgroundColor: "#1A2418",
    borderColor: "#4A6741",
  },
  groupChipText: {
    color: "#D4C8B8",
    fontSize: 14,
    fontWeight: "600",
  },
  groupChipTextActive: {
    color: "#6B8F63",
  },
  groupChipCheck: {
    color: "#6B8F63",
    fontSize: 14,
    fontWeight: "700",
  },

  // App blocker step — selected apps
  blockerSelectedScroll: {
    maxHeight: 200,
    marginBottom: 4,
  },
  blockerSelectedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#1C1814",
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  blockerSelectedName: {
    color: "#E8E0D4",
    fontSize: 16,
    fontWeight: "500",
    flex: 1,
  },
  blockerSelectedLocked: {
    color: "#6B8F63",
    fontSize: 13,
    fontWeight: "600",
  },
  blockerSelectedRemove: {
    color: "#CF6679",
    fontSize: 14,
    fontWeight: "600",
  },

  // App blocker step — dropdown
  blockerDropdownToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderStyle: "dashed",
    marginTop: 4,
    marginBottom: 8,
    gap: 8,
  },
  blockerDropdownToggleText: {
    color: "#C4A97D",
    fontSize: 16,
    fontWeight: "600",
  },
  blockerDropdownArrow: {
    color: "#C4A97D",
    fontSize: 16,
  },
  blockerDropdownList: {
    backgroundColor: "#1C1814",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2D2620",
    overflow: "hidden",
    marginBottom: 8,
  },
  blockerDropdownScroll: {
    maxHeight: 300,
  },
  blockerDropdownEmpty: {
    color: "#8B7D6B",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
  },
  blockerDropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2D2620",
  },
  blockerDropdownItemName: {
    color: "#D4C8B8",
    fontSize: 16,
    fontWeight: "500",
  },
  blockerDropdownItemPkg: {
    color: "#8B7D6B",
    fontSize: 12,
    marginTop: 2,
  },
  blockerDropdownAdd: {
    color: "#C4A97D",
    fontSize: 22,
    fontWeight: "600",
    marginLeft: 12,
  },
  blockerCount: {
    color: "#8B7D6B",
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
    marginBottom: 12,
  },

  // Permissions step
  permissionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderRadius: 14,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  permissionCardGranted: {
    borderColor: "#4A6741",
    backgroundColor: "#1A2418",
  },
  permissionInfo: {
    flex: 1,
  },
  permissionTitle: {
    fontSize: 17,
    fontWeight: "600",
    color: "#D4C8B8",
    marginBottom: 4,
  },
  permissionTitleGranted: {
    color: "#6B8F63",
  },
  permissionDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: "#8B7D6B",
  },
  permissionStatus: {
    fontSize: 15,
    fontWeight: "700",
    color: "#C4A97D",
    marginLeft: 12,
  },
  permissionStatusGranted: {
    color: "#6B8F63",
  },
  permissionHint: {
    fontSize: 14,
    color: "#8B7D6B",
    textAlign: "center",
    marginTop: 16,
    lineHeight: 20,
  },
});
