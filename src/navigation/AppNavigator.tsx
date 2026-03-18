// src/navigation/AppNavigator.tsx
// ---------------------------------------------------------
// Navigation structure:
//   Root Stack
//     ├── Welcome
//     ├── Home (Instagram WebView, no tabs)
//     ├── DoomGuardTabs (bottom tab navigator)
//     │   ├── Today (hub: progress, streak, today's reading)
//     │   ├── Bible (free book/chapter browser)
//     │   ├── Plan (365-day plan viewer)
//     │   └── Settings
//     └── Reading (pushed on top, full screen)
// ---------------------------------------------------------

import React from "react";
import { StyleSheet, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import Svg, { Path, Circle, Rect } from "react-native-svg";
import { WelcomeScreen } from "../screens/WelcomeScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { DoomGuardScreen } from "../screens/DoomGuardScreen";
import { BibleBrowserScreen } from "../screens/BibleBrowserScreen";
import { ReadingScreen } from "../screens/ReadingScreen";
import { PlanViewerScreen } from "../screens/PlanViewerScreen";
import { SettingsScreen } from "../screens/SettingsScreen";

export type RootStackParamList = {
  Welcome: undefined;
  Home: undefined;
  DoomGuard: undefined;
  Reading: {
    dayNumber: number;
    book?: string;
    bookDisplay?: string;
    chapter?: number;
  };
};

export type DoomGuardTabParamList = {
  Today: undefined;
  Bible: undefined;
  Plan: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<DoomGuardTabParamList>();

// ── Tab icon component (minimalist SVG icons) ──────────

function TabIcon({ label, focused }: { label: string; focused: boolean }) {
  const color = focused ? "#C4A97D" : "#6B5E50";
  const size = 22;

  switch (label) {
    case "Today":
      // Home/sun icon
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={12} r={4} stroke={color} strokeWidth={2} />
          <Path
            d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      );
    case "Bible":
      // Book icon
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "Plan":
      // Calendar/checklist icon
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect
            x={3}
            y={4}
            width={18}
            height={18}
            rx={2}
            stroke={color}
            strokeWidth={2}
          />
          <Path
            d="M16 2v4M8 2v4M3 10h18"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <Path
            d="M8 14l2 2 4-4"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case "Settings":
      // Gear icon
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={2} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    default:
      return null;
  }
}

// ── DoomGuard Tabs ─────────────────────────────────────

function DoomGuardTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: route.name === "Plan" || route.name === "Settings",
        headerStyle: { backgroundColor: "#151210" },
        headerTintColor: "#C4A97D",
        headerTitleStyle: { color: "#E8E0D4", fontWeight: "700" as const },
        tabBarStyle: {
          backgroundColor: "#151210",
          borderTopColor: "#2D2620",
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 56,
          paddingBottom: 4,
        },
        tabBarActiveTintColor: "#C4A97D",
        tabBarInactiveTintColor: "#6B5E50",
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "600" as const,
        },
        tabBarIcon: ({ focused }) => (
          <TabIcon label={route.name} focused={focused} />
        ),
      })}
    >
      <Tab.Screen
        name="Today"
        component={DoomGuardScreen as any}
        options={{ headerShown: false }}
      />
      <Tab.Screen
        name="Bible"
        component={BibleBrowserScreen as any}
        options={{ headerTitle: "Bible" }}
      />
      <Tab.Screen
        name="Plan"
        component={PlanViewerScreen as any}
        options={{ headerTitle: "Reading Plan" }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen as any}
        options={{ headerTitle: "Settings" }}
      />
    </Tab.Navigator>
  );
}

// ── Root Stack ─────────────────────────────────────────

interface AppNavigatorProps {
  initialRoute: keyof RootStackParamList;
}

export function AppNavigator({ initialRoute }: AppNavigatorProps) {
  return (
    <Stack.Navigator
      initialRouteName={initialRoute}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: "#121010" },
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="DoomGuard" component={DoomGuardTabs} />
      <Stack.Screen
        name="Reading"
        component={ReadingScreen}
        options={{
          headerShown: true,
          headerStyle: { backgroundColor: "#151210" },
          headerTintColor: "#C4A97D",
          headerTitleStyle: { color: "#E8E0D4", fontWeight: "700" as const },
          headerTitle: "Reading",
        }}
      />
    </Stack.Navigator>
  );
}
