// App.tsx
// ---------------------------------------------------------
// DoomGuard — Entry point.
//
// Bootstraps the app: restores API keys, checks plan state,
// determines initial route (Welcome / DoomGuard / Home).
// ---------------------------------------------------------

import React, { useState, useEffect, useRef } from "react";
import { AppState, StatusBar } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SplashScreen from "expo-splash-screen";
import * as NavigationBar from "expo-navigation-bar";
import { useFonts,
  NotoSerif_400Regular,
  NotoSerif_700Bold,
  NotoSerif_700Bold_Italic,
} from "@expo-google-fonts/noto-serif";
import { AppNavigator } from "./src/navigation/AppNavigator";
import type { RootStackParamList } from "./src/navigation/AppNavigator";
import { getCommentaryService, getChatService, getReadingService, getScriptureProvider } from "./src/services/factory";
import { LocalReadingRepository } from "./src/services/local/LocalReadingRepository";
import { STORAGE_KEYS } from "./src/storage/keys";
import type { AIProviderType } from "./src/storage/keys";
import { preloadSettings } from "./src/storage/preload";
import { setResetHour } from "./src/data/reading-plan";

SplashScreen.preventAutoHideAsync();

// Kick off preload immediately (before component mounts)
preloadSettings();

export default function App() {
  const [fontsLoaded] = useFonts({
    NotoSerif_400Regular,
    NotoSerif_700Bold,
    NotoSerif_700Bold_Italic,
  });
  const [ready, setReady] = useState(false);
  const [initialRoute, setInitialRoute] = useState<keyof RootStackParamList>("Welcome");

  useEffect(() => {
    (async () => {
      // Hide Android navigation bar (immersive mode).
      NavigationBar.setVisibilityAsync("hidden");
      NavigationBar.setBehaviorAsync("overlay-swipe");
      NavigationBar.setBackgroundColorAsync("#121010");

      // Batch-read all AI keys, models, and settings in one call
      const allKeys = [
        STORAGE_KEYS.ANTHROPIC_API_KEY,
        STORAGE_KEYS.AI_OPENAI_KEY,
        STORAGE_KEYS.AI_GEMINI_KEY,
        STORAGE_KEYS.AI_PROVIDER,
        STORAGE_KEYS.AI_ANTHROPIC_MODEL,
        STORAGE_KEYS.AI_OPENAI_MODEL,
        STORAGE_KEYS.AI_GEMINI_MODEL,
        STORAGE_KEYS.BIBLE_VERSION,
        STORAGE_KEYS.RESET_HOUR,
      ];
      const results = await AsyncStorage.multiGet(allKeys);
      const map = new Map(results);

      // Restore day reset hour (must happen before getTodayEntry).
      const resetHourStr = map.get(STORAGE_KEYS.RESET_HOUR);
      if (resetHourStr) {
        setResetHour(parseInt(resetHourStr, 10));
      }

      // Restore AI provider keys.
      const svc = getCommentaryService();
      const anthropicKey = map.get(STORAGE_KEYS.ANTHROPIC_API_KEY);
      if (anthropicKey) svc.setProviderKey("anthropic", anthropicKey);
      const openaiKey = map.get(STORAGE_KEYS.AI_OPENAI_KEY);
      if (openaiKey) svc.setProviderKey("openai", openaiKey);
      const geminiKey = map.get(STORAGE_KEYS.AI_GEMINI_KEY);
      if (geminiKey) svc.setProviderKey("gemini", geminiKey);

      // Restore active provider.
      const activeProvider = map.get(STORAGE_KEYS.AI_PROVIDER);
      if (activeProvider === "anthropic" || activeProvider === "openai" || activeProvider === "gemini") {
        svc.setActiveProvider(activeProvider as AIProviderType);
      }

      // Restore provider models.
      const anthropicModel = map.get(STORAGE_KEYS.AI_ANTHROPIC_MODEL);
      if (anthropicModel) svc.setProviderModel("anthropic", anthropicModel);
      const openaiModel = map.get(STORAGE_KEYS.AI_OPENAI_MODEL);
      if (openaiModel) svc.setProviderModel("openai", openaiModel);
      const geminiModel = map.get(STORAGE_KEYS.AI_GEMINI_MODEL);
      if (geminiModel) svc.setProviderModel("gemini", geminiModel);

      // Initialize chat service singleton (reads config from commentary service).
      getChatService();

      // Restore saved Bible version.
      const version = map.get(STORAGE_KEYS.BIBLE_VERSION);
      if (version) {
        getScriptureProvider().setVersion(version);
      }

      // Determine initial route based on plan state.
      const readingSvc = getReadingService() as LocalReadingRepository;
      const started = await readingSvc.hasPlanStarted();

      if (!started) {
        setInitialRoute("Welcome");
      } else {
        setInitialRoute("DoomGuard");

        // Preload today's reading chapters into memory while splash is still showing.
        // This warms the bundled book cache + in-memory chapter cache so ReadingScreen
        // renders instantly when the user taps "Continue Reading".
        const todayEntry = await readingSvc.getTodayEntry();
        console.log(`[PERF] App.tsx todayEntry: ${todayEntry ? todayEntry.chapters.length + ' chapters' : 'null'}`);
        if (todayEntry) {
          const provider = getScriptureProvider();
          const preloadStart = Date.now();
          // Fire all fetches in parallel — don't await, let them resolve in background
          todayEntry.chapters.forEach((ref) => {
            provider.fetchChapter(ref.book, ref.chapter)
              .then(() => console.log(`[PERF] App.tsx preloaded ${ref.book} ${ref.chapter} (${Date.now() - preloadStart}ms)`))
              .catch(() => {});
          });
        }
      }

      setReady(true);
      await SplashScreen.hideAsync();
    })();
  }, []);

  // Re-hide Android navigation bar when returning from another app.
  useEffect(() => {
    const appStateRef = { current: AppState.currentState };
    const sub = AppState.addEventListener("change", (nextState) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === "active"
      ) {
        NavigationBar.setVisibilityAsync("hidden");
        NavigationBar.setBehaviorAsync("overlay-swipe");
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, []);

  if (!ready || !fontsLoaded) return null;

  return (
    <NavigationContainer
      theme={{
        dark: true,
        colors: {
          primary: "#C4A97D",
          background: "#121010",
          card: "#151210",
          text: "#E8E0D4",
          border: "#2D2620",
          notification: "#C4A97D",
        },
        fonts: {
          regular: { fontFamily: "System", fontWeight: "400" },
          medium: { fontFamily: "System", fontWeight: "500" },
          bold: { fontFamily: "System", fontWeight: "700" },
          heavy: { fontFamily: "System", fontWeight: "900" },
        },
      }}
    >
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      <AppNavigator initialRoute={initialRoute} />
    </NavigationContainer>
  );
}
