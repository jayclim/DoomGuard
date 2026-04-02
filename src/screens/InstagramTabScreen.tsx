// src/screens/InstagramTabScreen.tsx
// ---------------------------------------------------------
// Instagram tab: always shows the Instagram WebView.
//   - Reading incomplete → "dm-only" mode (locked to /direct/)
//   - Reading complete   → "full" mode (feed + DMs, no reels)
// Reports unlock state to the igNavBridge so the unified
// tab bar can swap to Instagram navigation icons.
// ---------------------------------------------------------

import React, { useState, useCallback, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { RootStackParamList, DoomGuardTabParamList } from "../navigation/AppNavigator";
import { InstagramWebView } from "../components/InstagramWebView";
import { getReadingService } from "../services/factory";
import { STORAGE_KEYS } from "../storage/keys";
import { updateIgBridge } from "../navigation/igNavBridge";

type IgTheme = "dark" | "light" | "system";

type NavProp = CompositeNavigationProp<
  BottomTabNavigationProp<DoomGuardTabParamList, "Instagram">,
  NativeStackNavigationProp<RootStackParamList>
>;

export function InstagramTabScreen() {
  const navigation = useNavigation<NavProp>();
  const [isComplete, setIsComplete] = useState(false);
  const [igTheme, setIgTheme] = useState<IgTheme>("system");
  const [checking, setChecking] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        setChecking(true);
        const complete = await getReadingService().isReadingCompleteToday();
        const theme = await AsyncStorage.getItem(STORAGE_KEYS.INSTAGRAM_THEME);
        if (!cancelled) {
          setIsComplete(complete);
          if (theme === "dark" || theme === "light" || theme === "system") {
            setIgTheme(theme);
          }
          setChecking(false);
        }
      })();
      return () => { cancelled = true; };
    }, [])
  );

  // Report unlock state to bridge so the unified tab bar can swap icons.
  // Only "full" mode counts as unlocked (IG nav icons swap).
  useEffect(() => {
    updateIgBridge({ unlocked: isComplete && !checking, igTheme });
  }, [isComplete, checking, igTheme]);

  // Reset bridge when leaving Instagram tab
  useEffect(() => {
    return () => {
      updateIgBridge({ unlocked: false, dialogOpen: false });
    };
  }, []);

  const openDoomGuard = useCallback(() => {
    navigation.navigate("Today");
  }, [navigation]);

  if (checking) {
    return <View style={styles.root} />;
  }

  return (
    <View style={styles.root}>
      <InstagramWebView
        onOpenDoomGuard={openDoomGuard}
        igTheme={igTheme}
        mode={isComplete ? "full" : "dm-only"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
});
