// src/screens/SettingsScreen.tsx
// ---------------------------------------------------------
// Settings: Multi-provider AI, Bible version, font size,
// Instagram theme, reset plan.
// ---------------------------------------------------------

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Alert,
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import type { InstalledApp } from "../../modules/usage-monitor/src";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { getCommentaryService, getScriptureProvider, getReadingService } from "../services/factory";
import { STORAGE_KEYS } from "../storage/keys";
import type { AIProviderType } from "../storage/keys";
import { getCached, isPreloaded, preloadSettings } from "../storage/preload";
import { useFontSize } from "../hooks/useFontSize";
import { usePrefetch } from "../hooks/usePrefetch";
import type { FontSizeOption } from "../hooks/useFontSize";
import { useReadingMode } from "../hooks/useReadingMode";
import type { ReadingMode } from "../domain/models";
import { useAppBlocker } from "../hooks/useAppBlocker";
import { useAIEnabled } from "../hooks/useAIEnabled";
import { setResetHour as setResetHourGlobal } from "../data/reading-plan";

const RESET_HOUR_OPTIONS = [
  { value: 0, label: "12 AM" },
  { value: 2, label: "2 AM" },
  { value: 3, label: "3 AM" },
  { value: 4, label: "4 AM" },
  { value: 5, label: "5 AM" },
  { value: 6, label: "6 AM" },
];

// ── App blocker groups ──────────────────────────────────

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

// ── Provider presets ────────────────────────────────────

interface ProviderPreset {
  label: string;
  placeholder: string;
  models: { id: string; label: string }[];
}

const PROVIDER_PRESETS: Record<AIProviderType, ProviderPreset> = {
  anthropic: {
    label: "Anthropic",
    placeholder: "sk-ant-...",
    models: [
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4" },
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
    ],
  },
  openai: {
    label: "OpenAI",
    placeholder: "sk-...",
    models: [
      { id: "gpt-4o", label: "GPT-4o" },
      { id: "gpt-4o-mini", label: "GPT-4o Mini" },
    ],
  },
  gemini: {
    label: "Gemini",
    placeholder: "AIza...",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
    ],
  },
};

const PROVIDERS: AIProviderType[] = ["anthropic", "openai", "gemini"];

// ── Version display names ───────────────────────────────

const VERSION_LABELS: Record<string, string> = {
  "NIV":    "New International Version (NIV)",
  "ESV":    "English Standard Version (ESV)",
  "NKJV":   "New King James Version (NKJV)",
  // TODO: Re-enable additional versions when ready
  // "en-kjv": "King James Version (KJV)",
  // "en-bsb": "Berean Standard Bible (BSB)",
  // "en-web": "World English Bible (WEB)",
  // "en-asv": "American Standard Version (ASV)",
  // "en-bbe": "Bible in Basic English (BBE)",
  // "en-ylt": "Young's Literal Translation (YLT)",
};

const VERSIONS = Object.keys(VERSION_LABELS);

const FONT_SIZE_OPTIONS: { key: FontSizeOption; label: string }[] = [
  { key: "small", label: "Small" },
  { key: "medium", label: "Medium" },
  { key: "large", label: "Large" },
];

type IgThemeOption = "system" | "dark" | "light";
const IG_THEME_OPTIONS: { key: IgThemeOption; label: string }[] = [
  { key: "system", label: "System" },
  { key: "dark", label: "Dark" },
  { key: "light", label: "Light" },
];

const READING_MODE_OPTIONS: { key: ReadingMode; label: string; desc: string }[] = [
  { key: "on-track", label: "On Track", desc: "Follow the daily plan" },
  { key: "catching-up", label: "Catch Up", desc: "Focus on missed days" },
  { key: "just-read", label: "Daily Reading", desc: "Read at your own pace" },
];

// ── Storage key map per provider ────────────────────────

const KEY_STORAGE: Record<AIProviderType, string> = {
  anthropic: STORAGE_KEYS.ANTHROPIC_API_KEY,
  openai: STORAGE_KEYS.AI_OPENAI_KEY,
  gemini: STORAGE_KEYS.AI_GEMINI_KEY,
};

const MODEL_STORAGE: Record<AIProviderType, string> = {
  anthropic: STORAGE_KEYS.AI_ANTHROPIC_MODEL,
  openai: STORAGE_KEYS.AI_OPENAI_MODEL,
  gemini: STORAGE_KEYS.AI_GEMINI_MODEL,
};

export function SettingsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { aiEnabled, setAIEnabled } = useAIEnabled();

  // Fade-in animation
  const fadeAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, []);

  // AI provider state
  const [activeProvider, setActiveProvider] = useState<AIProviderType>("anthropic");
  const [keys, setKeys] = useState<Record<AIProviderType, string>>({
    anthropic: "",
    openai: "",
    gemini: "",
  });
  const [models, setModels] = useState<Record<AIProviderType, string>>({
    anthropic: "claude-sonnet-4-20250514",
    openai: "gpt-4o",
    gemini: "gemini-2.5-flash",
  });
  const [customModels, setCustomModels] = useState<Record<AIProviderType, boolean>>({
    anthropic: false,
    openai: false,
    gemini: false,
  });
  const [aiSaved, setAiSaved] = useState(false);

  // Other settings
  const [selectedVersion, setSelectedVersion] = useState("NIV");
  const { fontSizeOption, setFontSize } = useFontSize();
  const { mode: readingMode, setMode: setReadingMode } = useReadingMode();
  const [igTheme, setIgTheme] = useState<IgThemeOption>("system");
  const [infiniteScroll, setInfiniteScroll] = useState(true);
  const appBlocker = useAppBlocker();
  const prefetch = usePrefetch();

  // Day reset hour
  const [resetHour, setResetHourState] = useState(3);

  // Blocked apps picker
  const [appDropdownOpen, setAppDropdownOpen] = useState(false);
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);

  // ── Load saved state ──────────────────────────────────

  useEffect(() => {
    const svc = getCommentaryService();

    // Load keys + models (synchronous from in-memory service state)
    const loadedKeys = { ...keys };
    const loadedModels = { ...models };
    const loadedCustom = { ...customModels };
    for (const p of PROVIDERS) {
      const key = svc.getProviderKey(p);
      if (key) loadedKeys[p] = key;
      const model = svc.getProviderModel(p);
      if (model) {
        loadedModels[p] = model;
        const isPreset = PROVIDER_PRESETS[p].models.some((m) => m.id === model);
        if (!isPreset) loadedCustom[p] = true;
      }
    }
    setKeys(loadedKeys);
    setModels(loadedModels);
    setCustomModels(loadedCustom);

    // Read from preloaded cache (already batched via multiGet at app start)
    const applyCache = () => {
      const provider = getCached(STORAGE_KEYS.AI_PROVIDER);
      if (provider === "anthropic" || provider === "openai" || provider === "gemini") {
        setActiveProvider(provider);
      }
      const version = getCached(STORAGE_KEYS.BIBLE_VERSION);
      if (version) setSelectedVersion(version);
      const theme = getCached(STORAGE_KEYS.INSTAGRAM_THEME);
      if (theme === "dark" || theme === "light" || theme === "system") setIgTheme(theme);
      const scroll = getCached(STORAGE_KEYS.INFINITE_SCROLL);
      if (scroll === "true") setInfiniteScroll(true);
      const rh = getCached(STORAGE_KEYS.RESET_HOUR);
      if (rh != null) setResetHourState(parseInt(rh, 10));
    };

    if (isPreloaded()) {
      applyCache();
    } else {
      preloadSettings().then(applyCache);
    }

    // Load installed apps for blocker groups
    if (appBlocker.available) {
      try {
        const apps = appBlocker.getInstalledApps();
        setInstalledApps(apps);
      } catch {}
    }

  }, []);

  // ── AI provider actions ───────────────────────────────

  const selectProvider = useCallback(async (p: AIProviderType) => {
    setActiveProvider(p);
    await AsyncStorage.setItem(STORAGE_KEYS.AI_PROVIDER, p);
    getCommentaryService().setActiveProvider(p);
  }, []);

  const updateKey = useCallback((p: AIProviderType, value: string) => {
    setKeys((prev) => ({ ...prev, [p]: value }));
  }, []);

  const selectPresetModel = useCallback((p: AIProviderType, modelId: string) => {
    setModels((prev) => ({ ...prev, [p]: modelId }));
    setCustomModels((prev) => ({ ...prev, [p]: false }));
  }, []);

  const enableCustomModel = useCallback((p: AIProviderType) => {
    setCustomModels((prev) => ({ ...prev, [p]: true }));
  }, []);

  const updateCustomModel = useCallback((p: AIProviderType, value: string) => {
    setModels((prev) => ({ ...prev, [p]: value }));
  }, []);

  const saveAllAI = useCallback(async () => {
    const svc = getCommentaryService();

    for (const p of PROVIDERS) {
      const key = keys[p].trim();
      if (key) {
        await AsyncStorage.setItem(KEY_STORAGE[p], key);
        svc.setProviderKey(p, key);
      } else {
        await AsyncStorage.removeItem(KEY_STORAGE[p]);
      }

      const model = models[p].trim();
      if (model) {
        await AsyncStorage.setItem(MODEL_STORAGE[p], model);
        svc.setProviderModel(p, model);
      }
    }

    setAiSaved(true);
    setTimeout(() => setAiSaved(false), 2000);
  }, [keys, models]);

  // ── Other settings ────────────────────────────────────

  const selectIgTheme = useCallback(async (theme: IgThemeOption) => {
    setIgTheme(theme);
    await AsyncStorage.setItem(STORAGE_KEYS.INSTAGRAM_THEME, theme);
  }, []);

  const handleResetHourChange = useCallback(async (hour: number) => {
    setResetHourState(hour);
    await AsyncStorage.setItem(STORAGE_KEYS.RESET_HOUR, String(hour));
    setResetHourGlobal(hour);
    // Sync to native SharedPreferences
    if (Platform.OS === "android") {
      try {
        const { getUsageMonitor } = require("../../modules/usage-monitor/src");
        const mod = getUsageMonitor();
        if (mod) mod.setResetHour(hour);
      } catch {}
    }
  }, []);

  const toggleInfiniteScroll = useCallback(async () => {
    const next = !infiniteScroll;
    setInfiniteScroll(next);
    await AsyncStorage.setItem(STORAGE_KEYS.INFINITE_SCROLL, next ? "true" : "false");
  }, [infiniteScroll]);

  const selectVersion = useCallback(async (v: string) => {
    setSelectedVersion(v);
    await AsyncStorage.setItem(STORAGE_KEYS.BIBLE_VERSION, v);
    getScriptureProvider().setVersion(v);
  }, []);

  const resetProgress = useCallback(() => {
    Alert.alert(
      "Reset All Progress",
      "This will erase your reading history. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            await getReadingService().resetProgress();
            Alert.alert("Done", "Progress has been reset.");
          },
        },
      ]
    );
  }, []);

  // ── Render ────────────────────────────────────────────


  return (
    <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* App Blocker (Android only) */}
      {appBlocker.available && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>APP BLOCKER</Text>
          <Text style={styles.description}>
            When enabled, DoomGuard monitors which apps you open. If you launch
            a blocked app before completing your reading, DoomGuard pulls you back.
          </Text>

          {!appBlocker.hasPermission || !appBlocker.hasOverlayPermission ? (
            <View>
              {!appBlocker.hasPermission && (
                <>
                  <Text style={[styles.description, { color: "#CF6679" }]}>
                    Usage access permission is required for this feature.
                  </Text>
                  <TouchableOpacity
                    style={styles.saveBtn}
                    onPress={() => {
                      appBlocker.openPermissionSettings();
                      setTimeout(() => appBlocker.checkPermission(), 1000);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.saveBtnText}>Grant Usage Access</Text>
                  </TouchableOpacity>
                </>
              )}
              {appBlocker.hasPermission && !appBlocker.hasOverlayPermission && (
                <>
                  <Text style={[styles.description, { color: "#CF6679" }]}>
                    "Display over other apps" permission is required to block apps.
                  </Text>
                  <TouchableOpacity
                    style={styles.saveBtn}
                    onPress={() => {
                      appBlocker.openOverlaySettings();
                      setTimeout(() => appBlocker.checkPermission(), 1000);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.saveBtnText}>Grant Overlay Permission</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          ) : (
            <>
              <TouchableOpacity
                style={[styles.toggleSingle, appBlocker.enabled && styles.toggleSingleActive]}
                onPress={() => appBlocker.setEnabled(!appBlocker.enabled)}
                activeOpacity={0.7}
              >
                <Text style={[styles.toggleSingleText, appBlocker.enabled && styles.toggleSingleTextActive]}>
                  {appBlocker.enabled ? "Enabled" : "Disabled"}
                </Text>
              </TouchableOpacity>

              {/* Blocked apps list */}
              <Text style={[styles.modelLabel, { marginTop: 18, marginBottom: 10 }]}>
                Blocked Apps
              </Text>

              {/* Quick-add groups */}
              <View style={styles.groupRow}>
                {APP_GROUPS.map((group) => {
                  const installedInGroup = group.packages.filter((pkg) =>
                    installedApps.some((a) => a.packageName === pkg)
                  );
                  const allAdded = installedInGroup.length > 0 &&
                    installedInGroup.every((pkg) => appBlocker.blockedPackages.includes(pkg));
                  return (
                    <TouchableOpacity
                      key={group.label}
                      style={[styles.groupChip, allAdded && styles.groupChipActive]}
                      onPress={() => {
                        if (allAdded) {
                          appBlocker.updateBlockedPackages(
                            appBlocker.blockedPackages.filter(
                              (pkg) => pkg === "com.instagram.android" || !group.packages.includes(pkg)
                            )
                          );
                        } else {
                          const toAdd = installedInGroup.filter(
                            (pkg) => !appBlocker.blockedPackages.includes(pkg)
                          );
                          appBlocker.updateBlockedPackages([
                            ...appBlocker.blockedPackages,
                            ...toAdd,
                          ]);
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

              {appBlocker.blockedPackages.map((pkg) => {
                const isInstagram = pkg === "com.instagram.android";
                const label = isInstagram
                  ? "Instagram"
                  : installedApps.find((a) => a.packageName === pkg)?.label
                    ?? pkg.split(".").pop();
                return (
                  <View key={pkg} style={styles.blockedAppRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.blockedAppName}>{label}</Text>
                      <Text style={styles.blockedAppPkg}>{pkg}</Text>
                    </View>
                    {isInstagram ? (
                      <Text style={styles.blockedAppLocked}>Always</Text>
                    ) : (
                      <TouchableOpacity
                        onPress={() => {
                          appBlocker.updateBlockedPackages(
                            appBlocker.blockedPackages.filter((p) => p !== pkg)
                          );
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.blockedAppRemove}>Remove</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}

              {/* Dropdown toggle */}
              <TouchableOpacity
                style={styles.addAppBtn}
                onPress={() => {
                  if (!appDropdownOpen) {
                    const apps = appBlocker.getInstalledApps();
                    setInstalledApps(apps);
                  }
                  setAppDropdownOpen(!appDropdownOpen);
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.addAppBtnText}>
                  {appDropdownOpen ? "Hide app list  ▴" : "+ Add App  ▾"}
                </Text>
              </TouchableOpacity>

              {/* Inline dropdown list */}
              {appDropdownOpen && (
                <View style={styles.dropdownList}>
                  {installedApps.filter((app) => !appBlocker.blockedPackages.includes(app.packageName)).length === 0 ? (
                    <Text style={styles.dropdownEmpty}>All installed apps are already selected.</Text>
                  ) : (
                    <ScrollView style={styles.dropdownScroll} nestedScrollEnabled>
                      {installedApps
                        .filter((app) => !appBlocker.blockedPackages.includes(app.packageName))
                        .map((app) => (
                          <TouchableOpacity
                            key={app.packageName}
                            style={styles.dropdownItem}
                            onPress={() => {
                              appBlocker.updateBlockedPackages([
                                ...appBlocker.blockedPackages,
                                app.packageName,
                              ]);
                            }}
                            activeOpacity={0.7}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.dropdownItemName}>{app.label}</Text>
                              <Text style={styles.dropdownItemPkg}>{app.packageName}</Text>
                            </View>
                            <Text style={styles.dropdownItemAdd}>+</Text>
                          </TouchableOpacity>
                        ))}
                    </ScrollView>
                  )}
                </View>
              )}
            </>
          )}
        </View>
      )}

      {/* Day Reset Hour */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>DAY RESET HOUR</Text>
        <Text style={styles.description}>
          When does your "reading day" roll over? Before this hour, it still
          counts as the previous day.
        </Text>
        <View style={[styles.toggleRow, { flexWrap: "wrap", gap: 8 }]}>
          {RESET_HOUR_OPTIONS.map(({ value, label }) => {
            const isActive = value === resetHour;
            return (
              <TouchableOpacity
                key={value}
                style={[styles.toggleBtn, { flex: 0, paddingHorizontal: 16 }, isActive && styles.toggleBtnActive]}
                onPress={() => handleResetHourChange(value)}
                activeOpacity={0.7}
              >
                <Text style={[styles.toggleBtnText, isActive && styles.toggleBtnTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* AI Study Notes — Multi-provider */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>AI FEATURES</Text>
        <Text style={styles.description}>
          Enable AI-powered Bible chat, study notes, and verse explanations.
        </Text>

        <TouchableOpacity
          style={[styles.toggleSingle, aiEnabled && styles.toggleSingleActive]}
          onPress={() => setAIEnabled(!aiEnabled)}
          activeOpacity={0.7}
        >
          <Text style={[styles.toggleSingleText, aiEnabled && styles.toggleSingleTextActive]}>
            {aiEnabled ? "Enabled" : "Disabled"}
          </Text>
        </TouchableOpacity>

        {aiEnabled && (
          <Text style={[styles.description, { marginTop: 12 }]}>
            Configure your AI provider below. All keys are saved — tap the radio to switch the active provider.
          </Text>
        )}

        {aiEnabled && (
          <>
            {PROVIDERS.map((p) => {
              const preset = PROVIDER_PRESETS[p];
              const isActive = p === activeProvider;
              const isCustom = customModels[p];
              const hasKey = keys[p].trim().length > 0;

              return (
                <View
                  key={p}
                  style={[styles.providerCard, isActive && styles.providerCardActive]}
                >
                  {/* Provider header: radio + name + key status */}
                  <TouchableOpacity
                    style={styles.providerHeader}
                    onPress={() => selectProvider(p)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.radio, isActive && styles.radioActive]}>
                      {isActive && <View style={styles.radioDot} />}
                    </View>
                    <Text style={[styles.providerName, isActive && styles.providerNameActive]}>
                      {preset.label}
                    </Text>
                    {hasKey && !isActive && (
                      <Text style={styles.keyConfigured}>Key saved</Text>
                    )}
                  </TouchableOpacity>

                  {/* Expanded content — only shown for the active provider */}
                  {isActive && (
                    <View style={styles.providerDetails}>
                      {/* API Key input */}
                      <Text style={styles.modelLabel}>API Key</Text>
                      <TextInput
                        style={styles.input}
                        placeholder={preset.placeholder}
                        placeholderTextColor="#4A3F34"
                        value={keys[p]}
                        onChangeText={(v) => updateKey(p, v)}
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry
                      />

                      {/* Model selection */}
                      <Text style={styles.modelLabel}>Model</Text>
                      <View style={styles.modelRow}>
                        {preset.models.map((m) => {
                          const selected = !isCustom && models[p] === m.id;
                          return (
                            <TouchableOpacity
                              key={m.id}
                              style={[styles.modelBtn, selected && styles.modelBtnActive]}
                              onPress={() => selectPresetModel(p, m.id)}
                              activeOpacity={0.7}
                            >
                              <Text style={[styles.modelBtnText, selected && styles.modelBtnTextActive]}>
                                {m.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                        <TouchableOpacity
                          style={[styles.modelBtn, isCustom && styles.modelBtnActive]}
                          onPress={() => enableCustomModel(p)}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.modelBtnText, isCustom && styles.modelBtnTextActive]}>
                            Custom
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {/* Custom model input */}
                      {isCustom && (
                        <TextInput
                          style={[styles.input, { marginTop: 8 }]}
                          placeholder="Enter model ID..."
                          placeholderTextColor="#4A3F34"
                          value={models[p]}
                          onChangeText={(v) => updateCustomModel(p, v)}
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      )}
                    </View>
                  )}
                </View>
              );
            })}

            <TouchableOpacity style={styles.saveBtn} onPress={saveAllAI} activeOpacity={0.8}>
              <Text style={styles.saveBtnText}>
                {aiSaved ? "Saved!" : "Save All"}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* Bible Version */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>BIBLE VERSION</Text>
        {VERSIONS.map((v) => {
          const isActive = v === selectedVersion;
          return (
            <TouchableOpacity
              key={v}
              style={[styles.versionRow, isActive && styles.versionRowActive]}
              onPress={() => selectVersion(v)}
              activeOpacity={0.7}
            >
              <Text style={[styles.versionText, isActive && styles.versionTextActive]}>
                {VERSION_LABELS[v]}
              </Text>
              {isActive && <Text style={styles.checkmark}>✓</Text>}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Scripture Download */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>OFFLINE SCRIPTURE</Text>
        <Text style={styles.description}>
          Download NIV, ESV, and NKJV for instant offline reading.
          {prefetch.percent === 100
            ? " All chapters downloaded."
            : " Downloads continue in the background."}
        </Text>

        {/* Progress bar */}
        <View style={styles.prefetchBarOuter}>
          <View
            style={[
              styles.prefetchBarInner,
              { width: `${Math.max(prefetch.percent, 1)}%` },
            ]}
          />
        </View>
        <View style={styles.prefetchInfo}>
          <Text style={styles.prefetchPercent}>{prefetch.percent}%</Text>
          {prefetch.progress.running && prefetch.percent < 100 && (
            <Text style={styles.prefetchDetail}>
              {prefetch.progress.currentVersion} — {prefetch.progress.currentBook}
            </Text>
          )}
          {prefetch.progress.error && (
            <Text style={[styles.prefetchDetail, { color: "#CF6679" }]}>
              {prefetch.progress.error}
            </Text>
          )}
        </View>

        {prefetch.percent < 100 && (
          <TouchableOpacity
            style={[
              styles.toggleSingle,
              prefetch.progress.running && styles.toggleSingleActive,
            ]}
            onPress={() => {
              if (prefetch.progress.running) {
                prefetch.stop();
              } else {
                prefetch.start();
              }
            }}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.toggleSingleText,
                prefetch.progress.running && styles.toggleSingleTextActive,
              ]}
            >
              {prefetch.progress.running ? "Downloading..." : "Start Download"}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Font Size */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>TEXT SIZE</Text>
        <View style={styles.toggleRow}>
          {FONT_SIZE_OPTIONS.map(({ key, label }) => {
            const isActive = key === fontSizeOption;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.toggleBtn, isActive && styles.toggleBtnActive]}
                onPress={() => setFontSize(key)}
                activeOpacity={0.7}
              >
                <Text style={[styles.toggleBtnText, isActive && styles.toggleBtnTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Reading Mode */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>READING MODE</Text>
        <Text style={styles.description}>
          Switch modes to reconfigure your reading plan. This will reset your current progress.
        </Text>
        {READING_MODE_OPTIONS.map(({ key, label, desc }) => {
          const isActive = key === readingMode;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.modeRow, isActive && styles.modeRowActive]}
              onPress={() => {
                if (isActive) return;
                Alert.alert(
                  "Switch Reading Mode?",
                  "This will reset your current reading progress and take you through setup for the new mode.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Switch",
                      onPress: () => {
                        navigation.navigate("Welcome", { switchMode: key });
                      },
                    },
                  ]
                );
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.radio, isActive && styles.radioActive]}>
                {isActive && <View style={styles.radioDot} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modeLabel, isActive && styles.modeLabelActive]}>{label}</Text>
                <Text style={styles.modeDesc}>{desc}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Infinite Scroll */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>INFINITE SCROLL</Text>
        <Text style={styles.description}>
          When enabled, all chapters in a reading are displayed as one continuous scroll instead of separate tabs.
        </Text>
        <TouchableOpacity
          style={[styles.toggleSingle, infiniteScroll && styles.toggleSingleActive]}
          onPress={toggleInfiniteScroll}
          activeOpacity={0.7}
        >
          <Text style={[styles.toggleSingleText, infiniteScroll && styles.toggleSingleTextActive]}>
            {infiniteScroll ? "Enabled" : "Disabled"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Instagram Theme */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>INSTAGRAM APPEARANCE</Text>
        <Text style={styles.description}>
          Controls Instagram's color theme. "System" follows your phone's setting.
        </Text>
        <View style={styles.toggleRow}>
          {IG_THEME_OPTIONS.map(({ key, label }) => {
            const isActive = key === igTheme;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.toggleBtn, isActive && styles.toggleBtnActive]}
                onPress={() => selectIgTheme(key)}
                activeOpacity={0.7}
              >
                <Text style={[styles.toggleBtnText, isActive && styles.toggleBtnTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Debug / Testing */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>DEBUG</Text>
        <Text style={styles.description}>
          Developer tools for testing. Use with caution.
        </Text>

        <TouchableOpacity
          style={styles.debugBtn}
          onPress={() => {
            Alert.alert(
              "Wipe All Data",
              "This will erase ALL app data — progress, settings, cached scripture, API keys, streaks — and restart fresh. This cannot be undone.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Wipe Everything",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      const allKeys = await AsyncStorage.getAllKeys();
                      await AsyncStorage.multiRemove(
                        allKeys.filter((k) => k.startsWith("@"))
                      );
                      navigation.reset({
                        index: 0,
                        routes: [{ name: "Welcome" }],
                      });
                    } catch (e) {
                      Alert.alert("Error", String(e));
                    }
                  },
                },
              ]
            );
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.resetBtnText}>Wipe All Data</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.debugBtn, { marginTop: 8 }]}
          onPress={resetProgress}
          activeOpacity={0.8}
        >
          <Text style={styles.resetBtnText}>Reset Reading Progress</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.debugBtn, { marginTop: 8 }]}
          onPress={() => {
            Alert.alert(
              "Clear Scripture Cache",
              "Cached chapters will be re-downloaded next time you read.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Clear",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      const allKeys = await AsyncStorage.getAllKeys();
                      const cacheKeys = allKeys.filter((k) =>
                        k.startsWith(STORAGE_KEYS.SCRIPTURE_CACHE_PREFIX) ||
                        k.startsWith(STORAGE_KEYS.COMMENTARY_CACHE_PREFIX)
                      );
                      if (cacheKeys.length > 0) {
                        await AsyncStorage.multiRemove(cacheKeys);
                      }
                      Alert.alert("Done", `Cleared ${cacheKeys.length} cached items.`);
                    } catch (e) {
                      Alert.alert("Error", String(e));
                    }
                  },
                },
              ]
            );
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.debugBtnText}>Clear Scripture Cache</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.debugBtn, { marginTop: 8 }]}
          onPress={async () => {
            try {
              const allKeys = await AsyncStorage.getAllKeys();
              const pairs = await AsyncStorage.multiGet(allKeys);
              const summary = pairs.map(([k, v]) => {
                const val = v ? (v.length > 60 ? v.slice(0, 60) + "..." : v) : "(null)";
                return `${k}\n  ${val}`;
              });
              Alert.alert(
                `AsyncStorage (${allKeys.length} keys)`,
                summary.join("\n\n") || "Empty"
              );
            } catch (e) {
              Alert.alert("Error", String(e));
            }
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.debugBtnText}>Dump AsyncStorage</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.debugBtn, { marginTop: 8 }]}
          onPress={async () => {
            try {
              const svc = getReadingService();
              const plan = await svc.getReadingPlan();
              const today = await svc.getTodayEntry();
              const complete = await svc.isReadingCompleteToday();
              const completed = await svc.getAllCompletedDayNumbers();
              Alert.alert(
                "Reading Service State",
                [
                  `Plan: ${plan.name}`,
                  `Completed: ${plan.completedDays}/${plan.totalDays}`,
                  `Today: Day ${today?.day ?? "?"} — ${today?.label ?? "none"}`,
                  `Today complete: ${complete}`,
                  `Completed days: [${completed.slice(0, 20).join(", ")}${completed.length > 20 ? "..." : ""}]`,
                ].join("\n")
              );
            } catch (e) {
              Alert.alert("Error", String(e));
            }
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.debugBtnText}>Reading Service State</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.debugBtn, { marginTop: 8 }]}
          onPress={() => {
            Alert.alert(
              "Simulate Day Passing",
              "This advances the plan forward by 1 day (by shifting the start date earlier). Your completed days stay the same.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Advance 1 Day",
                  onPress: async () => {
                    try {
                      const dateStr = await AsyncStorage.getItem(STORAGE_KEYS.START_DATE);
                      if (!dateStr) {
                        Alert.alert("Error", "No plan start date found. Start a plan first.");
                        return;
                      }
                      const startDate = new Date(dateStr);
                      startDate.setDate(startDate.getDate() - 1);
                      await AsyncStorage.setItem(STORAGE_KEYS.START_DATE, startDate.toISOString());
                      // Clear extra reading counter so it resets for the "new day"
                      await AsyncStorage.removeItem(STORAGE_KEYS.EXTRA_READING);
                      // Force the service to reload
                      const svc = getReadingService() as any;
                      svc.loaded = false;
                      svc.startDate = null;
                      const entry = await svc.getTodayEntry();
                      Alert.alert(
                        "Done",
                        `Advanced to Day ${entry?.day ?? "?"}.\nNavigate away and back for full effect.`
                      );
                    } catch (e) {
                      Alert.alert("Error", String(e));
                    }
                  },
                },
              ]
            );
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.debugBtnText}>Simulate Day Passing</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.debugBtn, { marginTop: 8 }]}
          onPress={async () => {
            // Mark today as complete for quick testing
            try {
              const svc = getReadingService();
              const entry = await svc.getTodayEntry();
              if (entry) {
                await svc.markDayComplete(entry.day);
                Alert.alert("Done", `Day ${entry.day} marked complete.`);
              }
            } catch (e) {
              Alert.alert("Error", String(e));
            }
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.debugBtnText}>Force Complete Today</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#121010",
  },
  content: {
    padding: 24,
    paddingBottom: 60,
  },
  section: {
    marginBottom: 36,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    marginBottom: 12,
  },
  description: {
    fontSize: 15,
    lineHeight: 24,
    color: "#8B7D6B",
    marginBottom: 14,
  },

  // Provider cards
  providerCard: {
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  providerCardActive: {
    borderColor: "#C4A97D",
  },
  providerHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#4A3F34",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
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
  providerName: {
    fontSize: 18,
    fontWeight: "600",
    color: "#8B7D6B",
    flex: 1,
  },
  providerNameActive: {
    color: "#C4A97D",
  },
  keyConfigured: {
    fontSize: 13,
    color: "#6B8F63",
    fontWeight: "500",
  },
  providerDetails: {
    marginTop: 4,
  },

  input: {
    backgroundColor: "#151210",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderRadius: 10,
    padding: 14,
    color: "#E8E0D4",
    fontSize: 16,
  },

  modelLabel: {
    fontSize: 14,
    color: "#8B7D6B",
    fontWeight: "500",
    marginTop: 12,
    marginBottom: 8,
  },
  modelRow: {
    flexDirection: "row",
    gap: 8,
  },
  modelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    backgroundColor: "#151210",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  modelBtnActive: {
    borderColor: "#C4A97D",
    backgroundColor: "#2D2620",
  },
  modelBtnText: {
    color: "#8B7D6B",
    fontSize: 14,
    fontWeight: "500",
  },
  modelBtnTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },

  saveBtn: {
    backgroundColor: "#C4A97D",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 4,
  },
  saveBtnText: {
    color: "#151210",
    fontSize: 17,
    fontWeight: "700",
  },

  // Version picker
  versionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 18,
    backgroundColor: "#1C1814",
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  versionRowActive: {
    borderColor: "#C4A97D",
  },
  versionText: {
    color: "#D4C8B8",
    fontSize: 16,
    fontWeight: "500",
    flex: 1,
  },
  versionTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },
  checkmark: {
    color: "#C4A97D",
    fontSize: 18,
    fontWeight: "700",
    marginLeft: 8,
  },

  // Toggle buttons (font size, IG theme)
  toggleRow: {
    flexDirection: "row",
    gap: 10,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  toggleBtnActive: {
    borderColor: "#C4A97D",
    backgroundColor: "#2D2620",
  },
  toggleBtnText: {
    color: "#8B7D6B",
    fontSize: 16,
    fontWeight: "500",
  },
  toggleBtnTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },

  // Reading mode rows
  modeRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: "#1C1814",
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  modeRowActive: {
    borderColor: "#C4A97D",
  },
  modeLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#D4C8B8",
  },
  modeLabelActive: {
    color: "#C4A97D",
  },
  modeDesc: {
    fontSize: 13,
    color: "#8B7D6B",
    marginTop: 2,
  },

  // Infinite scroll toggle
  toggleSingle: {
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  toggleSingleActive: {
    borderColor: "#C4A97D",
    backgroundColor: "#2D2620",
  },
  toggleSingleText: {
    color: "#8B7D6B",
    fontSize: 16,
    fontWeight: "500",
  },
  toggleSingleTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },

  // Prefetch progress
  prefetchBarOuter: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "#2D2620",
    overflow: "hidden" as const,
    marginBottom: 8,
  },
  prefetchBarInner: {
    height: "100%" as const,
    borderRadius: 3,
    backgroundColor: "#C4A97D",
  },
  prefetchInfo: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 12,
  },
  prefetchPercent: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: "#C4A97D",
  },
  prefetchDetail: {
    fontSize: 13,
    color: "#8B7D6B",
    flex: 1,
  },

  // Debug buttons
  debugBtn: {
    backgroundColor: "#2A1A1A",
    borderWidth: 1,
    borderColor: "#5C2A2A",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  resetBtnText: {
    color: "#CF6679",
    fontSize: 16,
    fontWeight: "600",
  },
  debugBtnText: {
    color: "#D4C8B8",
    fontSize: 15,
    fontWeight: "500",
  },

  // Quick-add groups
  groupRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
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

  // Blocked apps
  blockedAppRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  blockedAppName: {
    color: "#E8E0D4",
    fontSize: 16,
    fontWeight: "500",
  },
  blockedAppPkg: {
    color: "#8B7D6B",
    fontSize: 12,
    marginTop: 2,
  },
  blockedAppLocked: {
    color: "#6B8F63",
    fontSize: 13,
    fontWeight: "600",
  },
  blockedAppRemove: {
    color: "#CF6679",
    fontSize: 14,
    fontWeight: "600",
  },
  addAppBtn: {
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderStyle: "dashed",
    marginTop: 4,
  },
  addAppBtnText: {
    color: "#C4A97D",
    fontSize: 16,
    fontWeight: "600",
  },

  // Inline dropdown for adding apps
  dropdownList: {
    backgroundColor: "#1C1814",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2D2620",
    overflow: "hidden",
    marginTop: 10,
  },
  dropdownScroll: {
    maxHeight: 300,
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2D2620",
  },
  dropdownItemName: {
    color: "#D4C8B8",
    fontSize: 16,
    fontWeight: "500",
  },
  dropdownItemPkg: {
    color: "#8B7D6B",
    fontSize: 12,
    marginTop: 2,
  },
  dropdownItemAdd: {
    color: "#C4A97D",
    fontSize: 22,
    fontWeight: "600",
    marginLeft: 12,
  },
  dropdownEmpty: {
    color: "#8B7D6B",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
  },
});
