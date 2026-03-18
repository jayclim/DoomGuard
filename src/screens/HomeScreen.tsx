// src/screens/HomeScreen.tsx
// ---------------------------------------------------------
// Instagram WebView wrapper. The user lands here after
// completing today's reading. The shield button in the
// native nav bar navigates to the DoomGuard hub.
//
// ZERO imports from any concrete service.
// ---------------------------------------------------------

import React, { useState, useCallback } from "react";
import { Appearance, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { InstagramWebView } from "../components/InstagramWebView";
import { STORAGE_KEYS } from "../storage/keys";

export type IgTheme = "dark" | "light" | "system";

type Props = NativeStackScreenProps<RootStackParamList, "Home">;

export function HomeScreen({ navigation }: Props) {
  const [igTheme, setIgTheme] = useState<IgTheme>("system");

  // Re-read theme on every focus (fixes theme not updating after Settings change)
  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem(STORAGE_KEYS.INSTAGRAM_THEME).then((val) => {
        if (val === "dark" || val === "light" || val === "system") {
          setIgTheme(val);
        }
      });
    }, [])
  );

  const resolvedTheme: "dark" | "light" | "system" =
    igTheme === "system"
      ? Appearance.getColorScheme() === "dark"
        ? "dark"
        : "light"
      : igTheme;

  const openDoomGuard = useCallback(() => {
    navigation.navigate("DoomGuard");
  }, [navigation]);

  return (
    <View style={styles.root}>
      <InstagramWebView onOpenDoomGuard={openDoomGuard} igTheme={resolvedTheme} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000",
  },
});
