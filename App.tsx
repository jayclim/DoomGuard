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
import { getCommentaryService, getReadingService, getScriptureProvider } from "./src/services/factory";
import { LocalReadingRepository } from "./src/services/local/LocalReadingRepository";
import { STORAGE_KEYS } from "./src/storage/keys";
import type { AIProviderType } from "./src/storage/keys";

SplashScreen.preventAutoHideAsync();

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

      // Restore AI provider keys.
      const svc = getCommentaryService();
      const anthropicKey = await AsyncStorage.getItem(STORAGE_KEYS.ANTHROPIC_API_KEY);
      if (anthropicKey) svc.setProviderKey("anthropic", anthropicKey);

      const openaiKey = await AsyncStorage.getItem(STORAGE_KEYS.AI_OPENAI_KEY);
      if (openaiKey) svc.setProviderKey("openai", openaiKey);

      const geminiKey = await AsyncStorage.getItem(STORAGE_KEYS.AI_GEMINI_KEY);
      if (geminiKey) svc.setProviderKey("gemini", geminiKey);

      // Restore active provider.
      const activeProvider = await AsyncStorage.getItem(STORAGE_KEYS.AI_PROVIDER);
      if (activeProvider === "anthropic" || activeProvider === "openai" || activeProvider === "gemini") {
        svc.setActiveProvider(activeProvider as AIProviderType);
      }

      // Restore provider models.
      const anthropicModel = await AsyncStorage.getItem(STORAGE_KEYS.AI_ANTHROPIC_MODEL);
      if (anthropicModel) svc.setProviderModel("anthropic", anthropicModel);

      const openaiModel = await AsyncStorage.getItem(STORAGE_KEYS.AI_OPENAI_MODEL);
      if (openaiModel) svc.setProviderModel("openai", openaiModel);

      const geminiModel = await AsyncStorage.getItem(STORAGE_KEYS.AI_GEMINI_MODEL);
      if (geminiModel) svc.setProviderModel("gemini", geminiModel);

      // Restore saved Bible version.
      const version = await AsyncStorage.getItem(STORAGE_KEYS.BIBLE_VERSION);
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
