// src/screens/SettingsScreen.tsx
// ---------------------------------------------------------
// Settings: Multi-provider AI, Bible version, font size,
// Instagram theme, reset plan.
// ---------------------------------------------------------

import React, { useState, useEffect, useCallback } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCommentaryService, getScriptureProvider, getReadingService } from "../services/factory";
import { STORAGE_KEYS } from "../storage/keys";
import type { AIProviderType } from "../storage/keys";
import { useFontSize } from "../hooks/useFontSize";
import type { FontSizeOption } from "../hooks/useFontSize";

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
  "en-kjv": "King James Version (KJV)",
  "en-bsb": "Berean Standard Bible (BSB)",
  "en-web": "World English Bible (WEB)",
  "en-asv": "American Standard Version (ASV)",
  "en-bbe": "Bible in Basic English (BBE)",
  "en-ylt": "Young's Literal Translation (YLT)",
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
  const [igTheme, setIgTheme] = useState<IgThemeOption>("system");

  // ── Load saved state ──────────────────────────────────

  useEffect(() => {
    const svc = getCommentaryService();

    // Load active provider
    AsyncStorage.getItem(STORAGE_KEYS.AI_PROVIDER).then((v) => {
      if (v === "anthropic" || v === "openai" || v === "gemini") {
        setActiveProvider(v);
      }
    });

    // Load keys
    for (const p of PROVIDERS) {
      const key = svc.getProviderKey(p);
      if (key) {
        setKeys((prev) => ({ ...prev, [p]: key }));
      }
    }

    // Load models
    for (const p of PROVIDERS) {
      const model = svc.getProviderModel(p);
      if (model) {
        setModels((prev) => ({ ...prev, [p]: model }));
        // Check if it's a custom model (not in presets)
        const isPreset = PROVIDER_PRESETS[p].models.some((m) => m.id === model);
        if (!isPreset) {
          setCustomModels((prev) => ({ ...prev, [p]: true }));
        }
      }
    }

    // Load Bible version
    AsyncStorage.getItem(STORAGE_KEYS.BIBLE_VERSION).then((v) => {
      if (v) setSelectedVersion(v);
    });

    // Load IG theme
    AsyncStorage.getItem(STORAGE_KEYS.INSTAGRAM_THEME).then((v) => {
      if (v === "dark" || v === "light" || v === "system") setIgTheme(v);
    });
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* AI Study Notes — Multi-provider */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>AI STUDY NOTES</Text>
        <Text style={styles.description}>
          Configure your AI provider for study notes and verse explanations.
          All keys are saved — tap the radio to switch the active provider.
        </Text>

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
                      Alert.alert("Done", "All data wiped. Restart the app.");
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
                  `Completed: ${plan.completedDays}/365`,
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
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#121010",
  },
  content: {
    padding: 20,
    paddingBottom: 60,
  },
  section: {
    marginBottom: 36,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C4A97D",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  description: {
    fontSize: 14,
    lineHeight: 22,
    color: "#8B7D6B",
    marginBottom: 12,
  },

  // Provider cards
  providerCard: {
    backgroundColor: "#1C1814",
    borderWidth: 1,
    borderColor: "#2D2620",
    borderRadius: 12,
    padding: 14,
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
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#4A3F34",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  radioActive: {
    borderColor: "#C4A97D",
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#C4A97D",
  },
  providerName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#8B7D6B",
    flex: 1,
  },
  providerNameActive: {
    color: "#C4A97D",
  },
  keyConfigured: {
    fontSize: 11,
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
    borderRadius: 8,
    padding: 12,
    color: "#E8E0D4",
    fontSize: 14,
  },

  modelLabel: {
    fontSize: 12,
    color: "#8B7D6B",
    fontWeight: "500",
    marginTop: 10,
    marginBottom: 6,
  },
  modelRow: {
    flexDirection: "row",
    gap: 6,
  },
  modelBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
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
    fontSize: 12,
    fontWeight: "500",
  },
  modelBtnTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },

  saveBtn: {
    backgroundColor: "#C4A97D",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 4,
  },
  saveBtnText: {
    color: "#151210",
    fontSize: 15,
    fontWeight: "600",
  },

  // Version picker
  versionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: "#1C1814",
    borderRadius: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "#2D2620",
  },
  versionRowActive: {
    borderColor: "#C4A97D",
  },
  versionText: {
    color: "#D4C8B8",
    fontSize: 14,
    fontWeight: "500",
    flex: 1,
  },
  versionTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },
  checkmark: {
    color: "#C4A97D",
    fontSize: 16,
    fontWeight: "700",
    marginLeft: 8,
  },

  // Toggle buttons (font size, IG theme)
  toggleRow: {
    flexDirection: "row",
    gap: 8,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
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
    fontSize: 14,
    fontWeight: "500",
  },
  toggleBtnTextActive: {
    color: "#C4A97D",
    fontWeight: "600",
  },

  // Debug buttons
  debugBtn: {
    backgroundColor: "#2A1A1A",
    borderWidth: 1,
    borderColor: "#5C2A2A",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  resetBtnText: {
    color: "#CF6679",
    fontSize: 15,
    fontWeight: "600",
  },
  debugBtnText: {
    color: "#D4C8B8",
    fontSize: 14,
    fontWeight: "500",
  },
});
